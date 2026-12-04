import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  Agent,
  AgentTeam,
  Conversation,
  Message,
  Skill,
  SkillFileAttachment,
  TeamAiPrinciples,
  TeamDomain,
  TeamMember,
  TeamMemberRole,
  TeamOnlineResource,
  TeamRun,
  TeamRunEntry,
} from "@opencrew/contracts";
import { defaultSpecializedTasksForRole } from "@opencrew/contracts";
import { ACCOUNTING_ROLE_SKILLS } from "./accounting-roles";
import { DATA_ROLE_SKILLS } from "./data-roles";
import { DESIGN_ROLE_SKILLS } from "./design-roles";
import { ENGINEERING_ROLE_SKILLS } from "./engineering-roles";
import { SOCIAL_MARKETING_ROLE_SKILLS } from "./social-marketing-roles";
import { importSkillsFromUrl } from "./online-skills";
import { dataPaths } from "./paths";
import { fetchAndAttachRoleKnowledge } from "./role-knowledge";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import {
  ONLINE_SKILL_CATALOG,
  PREBUILT_TEAM_BLUEPRINTS,
  TEAM_DOMAIN_SKILLS,
  TEAM_PRINCIPLE_SKILLS,
} from "./team-catalog";
import { agentAvatar, id, now, slugify, truncate } from "./util";

export interface VerdictResult {
  verdict: "pass" | "needs-fix";
  score: number;
  issues: string[];
  fixes: string[];
  summary: string;
}

export function parseQualityVerdict(text: string, failedTask = false): VerdictResult {
  const clean = (text ?? "").trim();
  if (failedTask || !clean || /^Error:/i.test(clean) || /is not installed\./i.test(clean)) {
    const issue = clean.split("\n")[0]?.slice(0, 160) || "Execution step failed or provider unavailable";
    return {
      verdict: "needs-fix",
      score: 25,
      issues: [issue],
      fixes: ["Inspect error details or configure an active provider / tool and retry the trial round."],
      summary: issue,
    };
  }

  const verdictMatch = /\bVERDICT\s*:\s*(PASS|NEEDS[_\s-]?FIX|FAIL|REJECT)\b/i.exec(clean);
  const scoreMatch = /\bSCORE\s*:\s*(\d{1,3})(?:\s*\/\s*100)?/i.exec(clean);

  const extractSection = (label: string): string[] => {
    const re = new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?${label}\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*(?:VERDICT|SCORE|ISSUES|FIXES|SUMMARY)\\s*:|$)`, "i");
    const m = re.exec(clean);
    if (!m?.[1]) return [];
    return m[1]
      .split("\n")
      .map((l) => l.replace(/^\s*[-*\d.)]+\s*/, "").trim())
      .filter((l) => l.length > 0 && !/^none$/i.test(l) && !/^n\/a$/i.test(l));
  };

  const issues = extractSection("ISSUES");
  const fixes = extractSection("FIXES");

  let verdict: "pass" | "needs-fix";
  if (verdictMatch) {
    verdict = /^pass$/i.test(verdictMatch[1]!) ? "pass" : "needs-fix";
  } else {
    const hasExplicitFailSignal =
      issues.length > 0 ||
      /\b(needs[_\s-]?fix|validation failed|tests? failed|unbalanced|reconciliation mismatch|critical bug|p0 issue)\b/i.test(clean);
    verdict = hasExplicitFailSignal ? "needs-fix" : "pass";
  }

  let score = scoreMatch ? Math.min(100, Math.max(0, Number(scoreMatch[1]))) : verdict === "pass" ? 90 : 52;
  if (verdict === "needs-fix" && score >= 85 && issues.length > 0) {
    score = 68;
  }

  const summaryLine =
    clean
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !/^(VERDICT|SCORE|ISSUES|FIXES)\s*:/i.test(l)) ??
    (verdict === "pass" ? `Passed quality check (${score}/100)` : `Needs fix (${score}/100)`);

  return {
    verdict,
    score,
    issues,
    fixes,
    summary: truncate(summaryLine, 220),
  };
}

function defaultPrinciplesForDomain(domain: TeamDomain): TeamAiPrinciples {
  return {
    contextStrategy:
      "Write shared `.team-runs/<runId>/CONTEXT.md` with goal, constraints, active skills, and workspace state; keep evaluator context clean.",
    loopMode: "create-trial-validate-recheck",
    harnessRules: [
      "Verify claims with objective workspace tools before emitting PASS",
      "Emit structured VERDICT, SCORE, ISSUES, and FIXES on validation rounds",
      "Avoid repeating unchanged failing actions across consecutive rounds",
    ],
    orchestratorPolicy:
      "Orchestrator decomposes goals, Builders execute Create/Trial rounds, Validators verify independently, Reviewers gate final quality.",
    maxRounds: 3,
    qualityThreshold: 85,
  };
}

function defaultCategoryForDomain(domain: TeamDomain): string {
  switch (domain) {
    case "software-engineering":
      return "Software Engineering";
    case "data-analysis":
      return "Data Analysis";
    case "accounting":
      return "Accounting & Finance";
    case "graphic-design":
      return "Graphic Design & Brand";
    case "social-media-marketing":
      return "Social Media Marketing & Managing";
    default:
      return "Custom Teams";
  }
}

export class TeamOrchestrator {
  #cancelledRuns = new Set<string>();

  constructor(
    private readonly store: Store,
    private readonly runtime: AgentRuntime,
  ) {}

  async ensureBuiltinSkillFiles(): Promise<void> {
    const dir = join(dataPaths().root, "skill-files");
    await mkdir(dir, { recursive: true });
    for (const template of [...TEAM_PRINCIPLE_SKILLS, ...TEAM_DOMAIN_SKILLS, ...ENGINEERING_ROLE_SKILLS, ...DATA_ROLE_SKILLS, ...ACCOUNTING_ROLE_SKILLS, ...DESIGN_ROLE_SKILLS, ...SOCIAL_MARKETING_ROLE_SKILLS]) {
      const existing = this.store.skill(template.id);
      if (!existing) continue;
      const primaryExists =
        existing.files &&
        existing.files.some((f) => f.name === "SKILL.md" && f.path && existsSync(f.path));
      if (primaryExists && !template.roleSlug) {
        continue;
      }
      const slug = existing.roleSlug || slugify(existing.name) || existing.id;
      const fileName = `${slug}-SKILL.md`;
      const storedName = `${existing.id}-${fileName}`;
      const storedPath = join(dir, storedName);
      const frontmatter = [
        "---",
        `name: ${existing.name}`,
        `description: ${existing.description}`,
        ...(existing.roleSlug ? [`role: ${existing.roleSlug}`] : []),
        `category: ${existing.category ?? "workflow"}`,
        `tags: [${(existing.tags ?? []).join(", ")}]`,
        ...(existing.knowledgeSites?.length
          ? [`knowledge_sites: [${existing.knowledgeSites.map((s) => s.url).join(", ")}]`]
          : []),
        "---",
        "",
        existing.instructions,
      ].join("\n");
      await writeFile(storedPath, frontmatter, "utf8");
      const attachment: SkillFileAttachment = {
        id: `sfile_${existing.id}`,
        name: "SKILL.md",
        format: "md",
        mime: "text/markdown",
        size: Buffer.byteLength(frontmatter, "utf8"),
        url: `/api/skills/files/${encodeURIComponent(storedName)}`,
        path: storedPath,
        addedAt: now(),
      };
      const otherFiles = (existing.files ?? []).filter((f) => f.id !== attachment.id && f.name !== "SKILL.md");
      this.store.upsertSkill({
        ...existing,
        sourceFormat: "md",
        files: [attachment, ...otherFiles],
      });
    }
  }

  async ensurePrebuiltTeams(options: { resetExisting?: boolean } = {}): Promise<AgentTeam[]> {
    await this.ensureBuiltinSkillFiles();
    const touchedAgents: Agent[] = [];
    const createdOrUpdated: AgentTeam[] = [];

    for (const bp of PREBUILT_TEAM_BLUEPRINTS) {
      const existingTeam = this.store.team(bp.id);
      const missingMembers = existingTeam
        ? bp.members.filter((m) => !existingTeam.members.some((em) => em.agentId === m.agentId))
        : bp.members;
      const missingMemberSkills = existingTeam
        ? bp.members.some((m) => {
            const em = existingTeam.members.find((row) => row.agentId === m.agentId);
            return em ? !m.skills.every((sid) => em.focusSkillIds.includes(sid)) : false;
          })
        : false;
      if (existingTeam && !options.resetExisting && missingMembers.length === 0 && !missingMemberSkills) {
        if (!existingTeam.category) {
          existingTeam.category = bp.category;
          this.store.upsertTeam(existingTeam);
        }
        createdOrUpdated.push(existingTeam);
        continue;
      }

      const memberRows: TeamMember[] = existingTeam && !options.resetExisting ? [...existingTeam.members] : [];
      const channelAgentIds: string[] = existingTeam && !options.resetExisting
        ? existingTeam.members.map((m) => m.agentId)
        : [];

      for (const m of bp.members) {
        let agent = this.store.agent(m.agentId);
        if (!agent) {
          agent = await this.runtime.createAgent({
            id: m.agentId,
            name: m.name,
            role: m.role,
            avatar: m.avatar || agentAvatar(m.name),
            color: m.color,
            provider: this.store.settings.defaultProvider,
            model: this.store.settings.defaultModel,
            providerMode: "any",
            teamOnly: true,
            instructions: m.instructions,
            skills: Array.from(new Set(m.skills)),
            mcpServers: Array.from(
              new Set([
                "mcp_browser",
                ...(this.store.mcpServer("mcp_composio")?.enabled ? ["mcp_composio"] : []),
                ...m.mcpServers.filter((mcpId) => Boolean(this.store.mcpServer(mcpId))),
              ]),
            ),
            specializedTasks: defaultSpecializedTasksForRole(m.role, m.skills),
          });
          touchedAgents.push(agent);
        } else if (options.resetExisting || missingMembers.length > 0 || missingMemberSkills || !agent.teamOnly) {
          agent.skills = Array.from(new Set([...agent.skills, ...m.skills]));
          agent.role = m.role;
          if (options.resetExisting || missingMembers.length > 0 || missingMemberSkills) {
            agent.instructions = m.instructions;
          }
          agent.teamOnly = true;
          agent.specializedTasks = defaultSpecializedTasksForRole(m.role, agent.skills);
          agent.updatedAt = now();
          this.store.upsertAgent(agent);
          touchedAgents.push(agent);
        }

        if (!channelAgentIds.includes(agent.id)) {
          channelAgentIds.push(agent.id);
        }

        const existingMemberIdx = memberRows.findIndex((row) => row.agentId === agent.id);
        if (existingMemberIdx === -1) {
          memberRows.push({
            agentId: agent.id,
            teamRole: m.teamRole,
            responsibility: m.responsibility,
            connectors: [...m.connectors],
            focusSkillIds: [...m.skills],
          });
        } else if (options.resetExisting || missingMembers.length > 0 || missingMemberSkills) {
          const curRow = memberRows[existingMemberIdx]!;
          memberRows[existingMemberIdx] = {
            ...curRow,
            responsibility: m.responsibility,
            focusSkillIds: Array.from(new Set([...curRow.focusSkillIds, ...m.skills])),
            connectors: Array.from(new Set([...curRow.connectors, ...m.connectors])),
          };
        }
      }

      let conv: Conversation | undefined = this.store.conversation(bp.conversationId);
      if (!conv) {
        conv = this.store.upsertConversation({
          id: bp.conversationId,
          kind: "channel",
          title: bp.name,
          agentIds: channelAgentIds,
          memberIds: ["me"],
          teamId: bp.id,
          pinned: true,
          archived: false,
          unread: 0,
          createdAt: now(),
          sortIndex: this.store.conversations.length,
        });
      } else {
        conv.teamId = bp.id;
        conv.agentIds = Array.from(new Set([...conv.agentIds, ...channelAgentIds]));
        this.store.upsertConversation(conv);
      }

      const resources: TeamOnlineResource[] = bp.resourceIds
        .map((rid) => ONLINE_SKILL_CATALOG.find((r) => r.id === rid))
        .filter((r): r is TeamOnlineResource => Boolean(r));

      const team: AgentTeam = {
        id: bp.id,
        name: bp.name,
        slug: bp.slug,
        domain: bp.domain,
        category: bp.category,
        description: bp.description,
        icon: bp.icon,
        color: bp.color,
        builtin: true,
        conversationId: conv.id,
        members: memberRows,
        principles: existingTeam && !options.resetExisting ? existingTeam.principles : structuredClone(bp.principles),
        resources:
          existingTeam && !options.resetExisting
            ? [
                ...existingTeam.resources,
                ...resources.filter((r) => !existingTeam.resources.some((er) => er.id === r.id)),
              ]
            : resources,
        qualityChecklist:
          existingTeam && !options.resetExisting ? existingTeam.qualityChecklist : [...bp.qualityChecklist],
        createdAt: existingTeam?.createdAt ?? now(),
        updatedAt: now(),
      };
      this.store.upsertTeam(team);
      createdOrUpdated.push(team);
    }

    // Re-sync workspaces now that teams exist in store so AGENTS.md / CLAUDE.md / GEMINI.md include Team context
    for (const agent of touchedAgents) {
      await this.runtime.ensureWorkspace(agent).catch(() => undefined);
    }
    this.store.markTeamsProvisioned(true);
    return createdOrUpdated;
  }

  async createTeam(input: {
    name: string;
    domain?: TeamDomain;
    description?: string;
    icon?: string;
    color?: string;
    agentIds?: string[];
    principles?: Partial<TeamAiPrinciples>;
    qualityChecklist?: string[];
  }): Promise<AgentTeam> {
    const cleanName = input.name.trim();
    if (!cleanName) throw new Error("Team name is required");
    const teamId = id("team");
    const domain = input.domain ?? "custom";
    const slug = slugify(cleanName) || teamId;
    const uniqueAgentIds = Array.from(new Set((input.agentIds ?? []).filter((aid) => Boolean(this.store.agent(aid)))));

    const roleOrder: TeamMemberRole[] = ["orchestrator", "builder", "validator", "reviewer"];
    const members: TeamMember[] = uniqueAgentIds.map((agentId, index) => {
      const agent = this.store.agent(agentId)!;
      const teamRole = roleOrder[index] ?? "specialist";
      return {
        agentId,
        teamRole,
        responsibility: agent.role || `Assigned ${teamRole} in ${cleanName}`,
        connectors: [],
        focusSkillIds: [...agent.skills],
      };
    });

    const conv = this.store.upsertConversation({
      id: id("conv"),
      kind: "channel",
      title: cleanName,
      agentIds: uniqueAgentIds,
      memberIds: ["me"],
      teamId,
      pinned: false,
      archived: false,
      unread: 0,
      createdAt: now(),
      sortIndex: this.store.conversations.length,
    });

    const defaults = defaultPrinciplesForDomain(domain);
    const team: AgentTeam = {
      id: teamId,
      name: cleanName,
      slug,
      domain,
      category: defaultCategoryForDomain(domain),
      description:
        input.description?.trim() ||
        `Collaborative AI team running ${defaults.loopMode} quality verification loops.`,
      icon: input.icon?.trim() || "🤖",
      color: input.color?.trim() || "#6366f1",
      builtin: false,
      conversationId: conv.id,
      members,
      principles: { ...defaults, ...(input.principles ?? {}) },
      resources: [],
      qualityChecklist:
        input.qualityChecklist && input.qualityChecklist.length > 0
          ? input.qualityChecklist
          : [
              "Requirements fully decomposed and assigned",
              "Independent trial & validation checks passed",
              "Final quality gate signed off cleanly",
            ],
      createdAt: now(),
      updatedAt: now(),
    };
    this.store.upsertTeam(team);
    for (const m of members) {
      const ag = this.store.agent(m.agentId);
      if (ag) await this.runtime.ensureWorkspace(ag).catch(() => undefined);
    }
    this.store.logActivity({ kind: "team.created", summary: `Team "${team.name}" created with ${members.length} member(s)` });
    return team;
  }

  async updateTeam(teamId: string, patch: Partial<AgentTeam>): Promise<AgentTeam> {
    const team = this.store.team(teamId);
    if (!team) throw new Error("Team not found");
    const updated: AgentTeam = {
      ...team,
      ...patch,
      id: team.id,
      conversationId: team.conversationId,
      principles: patch.principles ? { ...team.principles, ...patch.principles } : team.principles,
      updatedAt: now(),
    };
    this.store.upsertTeam(updated);
    const conv = this.store.conversation(updated.conversationId);
    if (conv) {
      conv.title = updated.name;
      conv.agentIds = updated.members.map((m) => m.agentId);
      this.store.upsertConversation(conv);
    }
    for (const m of updated.members) {
      const ag = this.store.agent(m.agentId);
      if (ag) await this.runtime.ensureWorkspace(ag).catch(() => undefined);
    }
    return updated;
  }

  deleteTeam(teamId: string): void {
    const team = this.store.team(teamId);
    if (!team) return;
    this.store.removeTeam(teamId);
  }

  async addMember(input: {
    teamId: string;
    agentId: string;
    teamRole?: TeamMemberRole;
    responsibility?: string;
    connectors?: string[];
    focusSkillIds?: string[];
  }): Promise<AgentTeam> {
    const team = this.store.team(input.teamId);
    if (!team) throw new Error("Team not found");
    const agent = this.store.agent(input.agentId);
    if (!agent) throw new Error("Agent not found");

    const existing = team.members.find((m) => m.agentId === agent.id);
    const nextMember: TeamMember = {
      agentId: agent.id,
      teamRole: input.teamRole ?? existing?.teamRole ?? "specialist",
      responsibility: input.responsibility?.trim() || existing?.responsibility || agent.role || "Team specialist",
      connectors: input.connectors ?? existing?.connectors ?? [],
      focusSkillIds: input.focusSkillIds ?? existing?.focusSkillIds ?? [...agent.skills],
    };
    const nextMembers = existing
      ? team.members.map((m) => (m.agentId === agent.id ? nextMember : m))
      : [...team.members, nextMember];

    // Ensure AI engineering skills are attached so new team members inherit context/loop/harness behaviors
    const desiredSkills = Array.from(new Set([...agent.skills, "skill_ai_context", "skill_ai_loop", "skill_ai_harness"]));
    if (desiredSkills.length !== agent.skills.length) {
      agent.skills = desiredSkills;
      agent.updatedAt = now();
      this.store.upsertAgent(agent);
    }

    return this.updateTeam(team.id, { members: nextMembers });
  }

  async removeMember(teamId: string, agentId: string): Promise<AgentTeam> {
    const team = this.store.team(teamId);
    if (!team) throw new Error("Team not found");
    const nextMembers = team.members.filter((m) => m.agentId !== agentId);
    return this.updateTeam(team.id, { members: nextMembers });
  }

  async installResource(input: {
    teamId: string;
    resourceId: string;
    agentIds?: string[];
  }): Promise<{ team: AgentTeam; installedSkills: Skill[]; enabledMcpId?: string; connectedConnector?: string }> {
    const team = this.store.team(input.teamId);
    if (!team) throw new Error("Team not found");
    const resource =
      ONLINE_SKILL_CATALOG.find((r) => r.id === input.resourceId) ??
      team.resources.find((r) => r.id === input.resourceId);
    if (!resource) throw new Error("Resource not found");

    const targetAgentIds =
      input.agentIds && input.agentIds.length > 0
        ? input.agentIds
        : team.members.map((m) => m.agentId);
    const installedSkills: Skill[] = [];

    if (resource.mcpId) {
      const srv = this.store.mcpServer(resource.mcpId);
      if (srv) {
        srv.enabled = true;
        this.store.upsertMcp(srv);
        for (const aid of targetAgentIds) {
          const ag = this.store.agent(aid);
          if (ag && !ag.mcpServers.includes(srv.id)) {
            ag.mcpServers = [...ag.mcpServers, srv.id];
            ag.updatedAt = now();
            this.store.upsertAgent(ag);
          }
        }
      }
    }

    if (resource.skillId) {
      const sk = this.store.skill(resource.skillId);
      if (sk) {
        installedSkills.push(sk);
        for (const aid of targetAgentIds) {
          const ag = this.store.agent(aid);
          if (ag && !ag.skills.includes(sk.id)) {
            ag.skills = [...ag.skills, sk.id];
            ag.updatedAt = now();
            this.store.upsertAgent(ag);
          }
        }
      }
    } else if (resource.kind === "skill-repo") {
      const imported = await importSkillsFromUrl({
        url: resource.sourceUrl,
        category:
          resource.category === "engineering"
            ? "engineering"
            : resource.category === "data" || resource.category === "accounting"
              ? "research"
              : resource.category === "design"
                ? "design"
                : "general",
        limit: 4,
      });
      for (const sk of imported.skills) {
        const saved = this.store.upsertSkill(sk);
        installedSkills.push(saved);
        for (const aid of targetAgentIds) {
          const ag = this.store.agent(aid);
          if (ag && !ag.skills.includes(saved.id)) {
            ag.skills = [...ag.skills, saved.id];
            ag.updatedAt = now();
            this.store.upsertAgent(ag);
          }
        }
      }
    }

    if (resource.composioSlug) {
      const tk = this.store.composioToolkits.find((t) => t.slug === resource.composioSlug);
      if (tk) {
        this.store.updateComposioToolkit(tk.slug, {
          connected: true,
          enabled: true,
          accountLabel: tk.accountLabel || "Team Connector",
          connectedAt: tk.connectedAt || now(),
        });
      }
      for (const m of team.members) {
        if (targetAgentIds.includes(m.agentId) && !m.connectors.includes(resource.composioSlug)) {
          m.connectors = [...m.connectors, resource.composioSlug];
        }
      }
    }

    const nextResources = team.resources.some((r) => r.id === resource.id)
      ? team.resources
      : [...team.resources, resource];
    const updatedTeam = await this.updateTeam(team.id, { resources: nextResources });

    return {
      team: updatedTeam,
      installedSkills,
      enabledMcpId: resource.mcpId,
      connectedConnector: resource.composioSlug,
    };
  }

  async fetchRoleKnowledge(input: {
    skillId: string;
    url: string;
    teamId?: string;
  }) {
    const skill = this.store.skill(input.skillId);
    if (!skill) throw new Error(`Skill "${input.skillId}" not found`);
    const fetched = await fetchAndAttachRoleKnowledge({ skill, url: input.url });
    const existingFiles = (skill.files ?? []).filter((f) => f.name !== fetched.attachment.name);
    const updatedSkill = this.store.upsertSkill({
      ...skill,
      files: [...existingFiles, fetched.attachment],
      updatedAt: now(),
    });
    for (const ag of this.store.agents) {
      if (ag.skills.includes(updatedSkill.id)) {
        await this.runtime.ensureWorkspace(ag).catch(() => undefined);
      }
    }
    this.store.logActivity({
      kind: "team.knowledge",
      summary: `Fetched knowledge "${fetched.title}" into ${updatedSkill.name}`,
    });
    return {
      skill: updatedSkill,
      title: fetched.title,
      sourceUrl: fetched.sourceUrl,
      excerpt: fetched.excerpt,
      attachment: fetched.attachment,
    };
  }

  async openMemberChat(teamId: string, agentId: string): Promise<{ conversation: Conversation; agent: Agent }> {
    const team = this.store.team(teamId);
    if (!team) throw new Error("Team not found");
    if (!team.members.some((m) => m.agentId === agentId)) {
      throw new Error("Agent is not a member of this team");
    }
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    await this.runtime.ensureWorkspace(agent).catch(() => undefined);

    let conv = this.store.conversations.find(
      (c) =>
        c.kind === "dm" &&
        c.agentIds.length === 1 &&
        c.agentIds[0] === agent.id &&
        c.teamId === team.id,
    );
    if (!conv) {
      // Adopt an existing single-agent DM if one exists without a conflicting teamId
      const existingDm = this.store.conversations.find(
        (c) =>
          c.kind === "dm" &&
          c.agentIds.length === 1 &&
          c.agentIds[0] === agent.id &&
          !c.teamId,
      );
      if (existingDm) {
        existingDm.teamId = team.id;
        conv = this.store.upsertConversation(existingDm);
      } else {
        conv = this.store.upsertConversation({
          id: id("conv"),
          kind: "dm",
          title: `${agent.name} · ${team.name}`,
          agentIds: [agent.id],
          memberIds: ["me"],
          teamId: team.id,
          pinned: false,
          archived: false,
          unread: 0,
          createdAt: now(),
          sortIndex: this.store.conversations.length,
        });
      }
    }
    return { conversation: conv, agent };
  }

  pickDiscussionParticipants(
    team: AgentTeam,
    problem: string,
    options: { agentIds?: string[]; mode?: "relevant" | "all"; triggerAgentId?: string } = {},
  ): TeamMember[] {
    if (options.agentIds && options.agentIds.length > 0) {
      const requested = new Set(options.agentIds);
      const picked = team.members.filter((m) => requested.has(m.agentId));
      if (picked.length > 0) return picked;
    }
    const orchestrator = team.members.find((m) => m.teamRole === "orchestrator");
    if (options.mode === "all" || team.members.length <= 6) {
      const rest = team.members.filter((m) => m.agentId !== orchestrator?.agentId);
      return orchestrator ? [...rest, orchestrator] : rest;
    }

    const lower = problem.toLowerCase();
    const chosen = new Map<string, TeamMember>();
    if (options.triggerAgentId) {
      const trig = team.members.find((m) => m.agentId === options.triggerAgentId);
      if (trig) chosen.set(trig.agentId, trig);
    }

    const scored = team.members
      .filter((m) => m.agentId !== orchestrator?.agentId)
      .map((m) => {
        const ag = this.store.agent(m.agentId);
        const hay = `${ag?.name ?? ""} ${ag?.role ?? ""} ${m.responsibility}`.toLowerCase();
        let score = m.teamRole === "validator" || m.teamRole === "reviewer" ? 3 : m.teamRole === "builder" ? 2 : 0;
        for (const w of lower.split(/\W+/).filter((word) => word.length >= 3)) {
          if (hay.includes(w)) score += 5;
        }
        return { member: m, score };
      })
      .sort((a, b) => b.score - a.score);

    for (const s of scored.slice(0, 5)) {
      chosen.set(s.member.agentId, s.member);
    }
    const validator = team.members.find((m) => m.teamRole === "validator");
    if (validator) chosen.set(validator.agentId, validator);
    const reviewer = team.members.find((m) => m.teamRole === "reviewer");
    if (reviewer) chosen.set(reviewer.agentId, reviewer);

    const list = Array.from(chosen.values()).filter((m) => m.agentId !== orchestrator?.agentId);
    if (orchestrator) list.push(orchestrator);
    return list;
  }

  startDiscussion(input: {
    teamId: string;
    problem: string;
    agentIds?: string[];
    mode?: "relevant" | "all";
    triggerAgentId?: string;
  }) {
    const team = this.store.team(input.teamId);
    if (!team) throw new Error("Team not found");
    const cleanProblem = input.problem.trim();
    if (!cleanProblem) throw new Error("Describe the problem to discuss");
    const discussionId = id("disc");
    const participants = this.pickDiscussionParticipants(team, cleanProblem, {
      agentIds: input.agentIds,
      mode: input.mode,
      triggerAgentId: input.triggerAgentId,
    });

    void this.discussProblem({ ...input, discussionId }).catch((err) => {
      this.#postSystemMessage(
        team.conversationId,
        `${team.icon} ${team.name} · Huddle Error`,
        `⚠️ Team problem huddle ended with an error: ${err instanceof Error ? err.message : String(err)}`,
      );
    });

    return {
      started: true,
      discussionId,
      teamId: team.id,
      conversationId: team.conversationId,
      problem: cleanProblem,
      participants: participants.map((m) => ({
        agentId: m.agentId,
        name: this.store.agent(m.agentId)?.name ?? m.agentId,
        teamRole: m.teamRole,
      })),
    };
  }

  async discussProblem(input: {
    teamId: string;
    problem: string;
    agentIds?: string[];
    mode?: "relevant" | "all";
    triggerAgentId?: string;
    discussionId?: string;
  }): Promise<{
    discussionId: string;
    teamId: string;
    conversationId: string;
    contributions: { agentId: string; agentName: string; teamRole: TeamMemberRole; text: string }[];
    consensus: string;
  }> {
    const team = this.store.team(input.teamId);
    if (!team) throw new Error("Team not found");
    const cleanProblem = input.problem.trim();
    if (!cleanProblem) throw new Error("Problem statement is required");

    const discussionId = input.discussionId ?? id("disc");
    const participants = this.pickDiscussionParticipants(team, cleanProblem, {
      agentIds: input.agentIds,
      mode: input.mode,
      triggerAgentId: input.triggerAgentId,
    });

    const participantNames = participants.map((m) => `@${this.store.agent(m.agentId)?.name ?? m.agentId}`);
    const triggerAgent = input.triggerAgentId ? this.store.agent(input.triggerAgentId) : undefined;
    this.#postSystemMessage(
      team.conversationId,
      `${team.icon} ${team.name} · Team Problem Huddle`,
      [
        `🤝 **Team Problem-Solving Discussion Started** (\`${discussionId}\`)`,
        triggerAgent ? `**Raised by:** @${triggerAgent.name} (${triggerAgent.role})` : "**Raised by:** Operator",
        `**Problem / Blocker:** ${cleanProblem}`,
        `**Interconnected Participants (${participants.length}):** ${participantNames.join(", ")}`,
      ].join("\n"),
    );

    const peerDirectory = team.members
      .map((m) => {
        const ag = this.store.agent(m.agentId);
        return `- @${ag?.name ?? m.agentId} (${ag?.role ?? m.teamRole}): ${m.responsibility}`;
      })
      .join("\n");

    const contributions: { agentId: string; agentName: string; teamRole: TeamMemberRole; text: string }[] = [];
    const orchestrator = participants[participants.length - 1];
    const specialists = participants.slice(0, Math.max(0, participants.length - 1));

    for (const member of specialists) {
      const ag = this.store.agent(member.agentId);
      if (!ag) continue;
      const priorText =
        contributions.length > 0
          ? contributions
              .map((c) => `### @${c.agentName} [${c.teamRole.toUpperCase()}]\n${truncate(c.text, 900)}`)
              .join("\n\n")
          : "(You are speaking first in this interconnected huddle.)";

      const prompt = [
        `[TEAM_PHASE: PROBLEM_HUDDLE | TEAM: ${team.name} | DISCUSSION: ${discussionId}]`,
        `Problem / Blocker to Solve Together:\n${cleanProblem}`,
        `Interconnected Team Roster:\n${peerDirectory}`,
        `What Your Teammates Already Said in This Huddle:\n${priorText}`,
        [
          `As @${ag.name} (${ag.role} · ${member.teamRole}), collaborate directly with your teammates:`,
          "1. Diagnose the root cause or risk from your domain perspective.",
          "2. Reference specific teammates by `@Name` where your diagnosis connects with, depends on, or challenges their points.",
          "3. Propose a concrete fix step and verification check.",
        ].join("\n"),
      ].join("\n\n");

      const res = await this.runtime.enqueueTaskAndWait({
        agentId: ag.id,
        conversationId: team.conversationId,
        title: `[Huddle] ${truncate(cleanProblem, 52)}`,
        prompt,
      });

      contributions.push({
        agentId: ag.id,
        agentName: ag.name,
        teamRole: member.teamRole,
        text: res.replyText || res.error || "(no output)",
      });
    }

    let consensus = "";
    if (orchestrator) {
      const leadAgent = this.store.agent(orchestrator.agentId);
      if (leadAgent) {
        const fullTranscript = contributions
          .map((c) => `### @${c.agentName} [${c.teamRole.toUpperCase()}]\n${truncate(c.text, 1000)}`)
          .join("\n\n");
        const consensusPrompt = [
          `[TEAM_PHASE: PROBLEM_HUDDLE_CONSENSUS | TEAM: ${team.name} | DISCUSSION: ${discussionId}]`,
          `Problem / Blocker:\n${cleanProblem}`,
          `Interconnected Teammate Discussion:\n${fullTranscript || "(Direct synthesis)"}`,
          [
            `As @${leadAgent.name} (${leadAgent.role}), synthesize ALL teammate inputs into an actionable team consensus:`,
            "1. **Agreed Root Cause**: concise explanation linking the insights shared by teammates.",
            "2. **Unified Solution Plan**: step-by-step fix with explicit `@TeammateName` owners.",
            "3. **Verification Check**: how `@Test Guard` / Validator will prove it's resolved.",
          ].join("\n"),
        ].join("\n\n");

        const leadRes = await this.runtime.enqueueTaskAndWait({
          agentId: leadAgent.id,
          conversationId: team.conversationId,
          title: `[Team Consensus] ${truncate(cleanProblem, 48)}`,
          prompt: consensusPrompt,
        });
        consensus = leadRes.replyText || leadRes.error || "Consensus recorded.";
        contributions.push({
          agentId: leadAgent.id,
          agentName: leadAgent.name,
          teamRole: orchestrator.teamRole,
          text: consensus,
        });

        this.store.upsertMemory({
          id: id("mem"),
          agentId: leadAgent.id,
          topic: `Team Huddle Consensus: ${truncate(cleanProblem, 55)}`,
          summary: truncate(consensus, 450),
          sourceConversationId: team.conversationId,
          pinned: true,
          createdAt: now(),
          updatedAt: now(),
        });
      }
    }

    this.#postSystemMessage(
      team.conversationId,
      `${team.icon} ${team.name} · Solution Agreed`,
      `✅ **Team Problem-Solving Consensus Reached** (${contributions.length} interconnected teammates contributed)\n\n${truncate(consensus, 900)}`,
    );
    this.store.logActivity({
      kind: "team.discuss",
      conversationId: team.conversationId,
      summary: `${team.name} resolved "${truncate(cleanProblem, 50)}" via ${contributions.length}-agent huddle`,
    });

    return {
      discussionId,
      teamId: team.id,
      conversationId: team.conversationId,
      contributions,
      consensus,
    };
  }

  cancelRun(runId: string): TeamRun | undefined {
    const run = this.store.teamRun(runId);
    if (!run) return undefined;
    this.#cancelledRuns.add(runId);
    run.status = "cancelled";
    run.currentPhase = "cancelled";
    run.finishedAt = now();
    this.store.upsertTeamRun(run);
    this.#postSystemMessage(
      run.conversationId,
      `${this.store.team(run.teamId)?.name ?? "Team"} · Quality Loop`,
      `Quality loop run cancelled by operator during Round ${run.currentRound} (${run.currentPhase}).`,
    );
    return run;
  }

  startRun(teamId: string, goal: string, options: { maxRounds?: number } = {}): TeamRun {
    const team = this.store.team(teamId);
    if (!team) throw new Error("Team not found");
    if (team.members.length === 0) throw new Error("Add at least one agent to this team before running.");
    const cleanGoal = goal.trim();
    if (!cleanGoal) throw new Error("Goal is required");

    const maxRounds = Math.min(6, Math.max(1, options.maxRounds ?? team.principles.maxRounds ?? 3));
    const run: TeamRun = {
      id: id("trun"),
      teamId: team.id,
      conversationId: team.conversationId,
      goal: cleanGoal,
      status: "running",
      currentRound: 1,
      maxRounds,
      currentPhase: "context",
      lessonsLearned: [],
      entries: [],
      startedAt: now(),
    };
    team.lastRunAt = now();
    this.store.upsertTeam(team);
    this.store.upsertTeamRun(run);
    this.store.logActivity({
      kind: "team.run.started",
      conversationId: team.conversationId,
      summary: `${team.name} started quality loop: ${truncate(cleanGoal, 70)}`,
    });

    void this.#executeLoop(team.id, run.id).catch((err) => {
      const cur = this.store.teamRun(run.id);
      if (cur && cur.status === "running") {
        cur.status = "failed";
        cur.currentPhase = "failed";
        cur.finishedAt = now();
        cur.finalReport = err instanceof Error ? err.message : String(err);
        this.store.upsertTeamRun(cur);
      }
    });

    return run;
  }

  #postSystemMessage(conversationId: string, authorName: string, text: string): Message {
    return this.store.upsertMessage({
      id: id("msg"),
      conversationId,
      role: "system",
      authorId: "system",
      authorName,
      text,
      steps: [],
      attachments: [],
      queued: false,
      createdAt: now(),
      reactions: {},
    });
  }

  async #writeSharedContext(team: AgentTeam, run: TeamRun): Promise<string> {
    const rosterLines = team.members.map((m) => {
      const ag = this.store.agent(m.agentId);
      return `- **${ag?.name ?? m.agentId}** [${m.teamRole.toUpperCase()}]: ${m.responsibility} (connectors: ${m.connectors.join(", ") || "none"})`;
    });
    const contextDoc = [
      `# Team Context Brief — ${team.name}`,
      `Run ID: ${run.id}`,
      `Goal: ${run.goal}`,
      `Loop Mode: ${team.principles.loopMode} (max ${run.maxRounds} rounds, threshold >= ${team.principles.qualityThreshold}/100)`,
      "",
      "## Context Engineering Strategy",
      team.principles.contextStrategy,
      "",
      "## Team Roster",
      ...rosterLines,
      "",
      "## Harness Guardrails",
      ...team.principles.harnessRules.map((r) => `- ${r}`),
      "",
      "## Quality Gate Checklist",
      ...team.qualityChecklist.map((c) => `- [ ] ${c}`),
      ...(run.lessonsLearned.length > 0
        ? ["", "## Lessons Learned from Prior Trials", ...run.lessonsLearned.map((l) => `- ${l}`)]
        : []),
    ].join("\n");

    for (const member of team.members) {
      const agent = this.store.agent(member.agentId);
      if (!agent) continue;
      const ws = await this.runtime.ensureWorkspace(agent);
      const ctxDir = join(ws, ".team-runs", run.id);
      await mkdir(ctxDir, { recursive: true });
      await writeFile(join(ctxDir, "CONTEXT.md"), contextDoc, "utf8");
    }
    return contextDoc;
  }

  #pickTeamRoles(team: AgentTeam, goal = "") {
    const findByRole = (role: TeamMemberRole) =>
      team.members.find((m) => m.teamRole === role);
    const orchestrator = findByRole("orchestrator") ?? team.members[0]!;
    const candidates = team.members.filter((m) => m.teamRole === "builder" || m.teamRole === "specialist");
    const lowerGoal = goal.toLowerCase();

    const scored = candidates.map((m) => {
      const ag = this.store.agent(m.agentId);
      const hay = `${ag?.name ?? ""} ${ag?.role ?? ""} ${m.responsibility}`.toLowerCase();
      let score = m.teamRole === "builder" ? 2 : 0;
      if (m.agentId === "agent_se_forge_dev") score += 2;
      for (const word of lowerGoal.split(/\W+/).filter((w) => w.length >= 3)) {
        if (hay.includes(word)) score += 4;
      }
      return { member: m, score };
    });
    scored.sort((a, b) => b.score - a.score);

    const activeBuilders =
      scored.length > 0
        ? scored.slice(0, 2).map((s) => s.member)
        : [team.members.find((m) => m.agentId !== orchestrator.agentId) ?? orchestrator];
    const validator =
      findByRole("validator") ??
      team.members.find((m) => !activeBuilders.some((b) => b.agentId === m.agentId) && m.agentId !== orchestrator.agentId) ??
      findByRole("reviewer") ??
      orchestrator;
    const reviewer = findByRole("reviewer") ?? validator;
    return { orchestrator, builders: activeBuilders, validator, reviewer };
  }

  async #executeLoop(teamId: string, runId: string): Promise<void> {
    const team = this.store.team(teamId);
    const run = this.store.teamRun(runId);
    if (!team || !run) return;

    const isCancelled = () => this.#cancelledRuns.has(runId) || this.store.teamRun(runId)?.status === "cancelled";

    // Phase 1: Context Engineering
    run.currentPhase = "context";
    this.store.upsertTeamRun(run);
    await this.#writeSharedContext(team, run);
    this.#postSystemMessage(
      team.conversationId,
      `${team.icon} ${team.name} · Harness`,
      `**[Context & Charter Ready]** Goal: "${run.goal}"\nLoop: \`${team.principles.loopMode}\` · Max rounds: **${run.maxRounds}** · Quality gate: **${team.principles.qualityThreshold}/100**\nShared \`.team-runs/${run.id}/CONTEXT.md\` synchronized across ${team.members.length} team agents.`,
    );

    if (isCancelled()) return;

    const { orchestrator, builders, validator, reviewer } = this.#pickTeamRoles(team, run.goal);
    const orchAgent = this.store.agent(orchestrator.agentId);
    if (!orchAgent) return;

    // Phase 2: Orchestrate (Plan & Decompose)
    run.currentPhase = "orchestrate";
    this.store.upsertTeamRun(run);

    const orchPrompt = [
      `[TEAM_PHASE: ORCHESTRATE | TEAM: ${team.name} | RUN: ${run.id}]`,
      `Goal: ${run.goal}`,
      `Read \`.team-runs/${run.id}/CONTEXT.md\`.`,
      "As Orchestrator, decompose this goal into:",
      "1. Exact deliverables and target files/queries/ledger/design artifacts.",
      "2. Concrete assignment for the Builder(s) and objective tests for the Validator.",
      "3. Binary acceptance criteria aligned with the team Quality Checklist.",
    ].join("\n\n");

    const orchResult = await this.runtime.enqueueTaskAndWait({
      agentId: orchAgent.id,
      conversationId: team.conversationId,
      title: `[Orchestrate] ${truncate(run.goal, 60)}`,
      prompt: orchPrompt,
    });

    const orchEntry: TeamRunEntry = {
      id: id("tentry"),
      round: 1,
      phase: "orchestrate",
      agentId: orchAgent.id,
      agentName: orchAgent.name,
      teamRole: orchestrator.teamRole,
      summary: truncate(orchResult.replyText || orchResult.error || "Decomposed execution plan", 220),
      output: orchResult.replyText,
      verdict: orchResult.task.status === "done" ? "pass" : "warn",
      at: now(),
    };
    run.entries.push(orchEntry);
    this.store.upsertTeamRun(run);

    let lastScore = 0;
    let lastIssueSig = "";
    let passedFinal = false;

    for (let round = 1; round <= run.maxRounds; round++) {
      if (isCancelled()) return;
      run.currentRound = round;
      run.currentPhase = round === 1 ? "create" : "trial-error";
      this.store.upsertTeamRun(run);

      await this.#writeSharedContext(team, run);

      // Phase 3: Create / Trial & Error Execution
      const builderOutputs: { agentName: string; text: string; failed: boolean }[] = [];
      for (const b of builders) {
        if (isCancelled()) return;
        const bAgent = this.store.agent(b.agentId);
        if (!bAgent) continue;

        const builderPrompt = [
          `[TEAM_PHASE: ${round === 1 ? "CREATE" : "TRIAL-ERROR"} | ROUND: ${round}/${run.maxRounds} | TEAM: ${team.name}]`,
          `Goal: ${run.goal}`,
          `Orchestrator Plan:\n${truncate(orchResult.replyText || run.goal, 1200)}`,
          ...(round > 1 && run.lessonsLearned.length > 0
            ? [
                "Prior Round Validation Defects & Required Fixes (Fix ALL of these in this Trial & Error round):",
                ...run.lessonsLearned.slice(-4).map((l) => `- ${l}`),
              ]
            : []),
          "Execute your domain work using workspace tools/skills/MCPs, verify locally before replying, and clearly list created files, queries, ledger entries, or visual outputs.",
        ].join("\n\n");

        const bRes = await this.runtime.enqueueTaskAndWait({
          agentId: bAgent.id,
          conversationId: team.conversationId,
          title: `[${round === 1 ? "Create" : `Trial #${round}`}] ${truncate(run.goal, 55)}`,
          prompt: builderPrompt,
        });

        const failed = bRes.task.status !== "done";
        builderOutputs.push({ agentName: bAgent.name, text: bRes.replyText, failed });
        run.entries.push({
          id: id("tentry"),
          round,
          phase: round === 1 ? "create" : "trial-error",
          agentId: bAgent.id,
          agentName: bAgent.name,
          teamRole: b.teamRole,
          summary: truncate(bRes.replyText || bRes.error || "Completed trial output", 220),
          output: bRes.replyText,
          verdict: failed ? "needs-fix" : "pass",
          at: now(),
        });
        this.store.upsertTeamRun(run);
      }

      if (isCancelled()) return;

      // Phase 4: Validate (Independent Evaluator Context Window)
      run.currentPhase = "validate";
      this.store.upsertTeamRun(run);

      const valAgent = this.store.agent(validator.agentId) ?? orchAgent;
      const anyBuilderFailed = builderOutputs.some((o) => o.failed);
      const artifactSummary = builderOutputs
        .map((o) => `### Builder: ${o.agentName} (${o.failed ? "TASK FAILED" : "COMPLETED"})\n${truncate(o.text || "(empty output)", 1800)}`)
        .join("\n\n");

      const valPrompt = [
        `[TEAM_PHASE: VALIDATE | ROUND: ${round}/${run.maxRounds} | INDEPENDENT EVALUATOR]`,
        `Goal: ${run.goal}`,
        "Quality Checklist:",
        ...team.qualityChecklist.map((c) => `- ${c}`),
        "Harness Guardrails:",
        ...team.principles.harnessRules.map((h) => `- ${h}`),
        "",
        "Produced Work to Inspect Independently:",
        artifactSummary,
        "",
        "Respond strictly with:",
        "VERDICT: PASS or VERDICT: NEEDS_FIX",
        "SCORE: <integer 0-100>",
        "ISSUES: <bullet list or NONE>",
        "FIXES: <concrete corrective actions or NONE>",
      ].join("\n\n");

      const valRes = await this.runtime.enqueueTaskAndWait({
        agentId: valAgent.id,
        conversationId: team.conversationId,
        title: `[Validate R${round}] ${truncate(run.goal, 55)}`,
        prompt: valPrompt,
      });

      const parsedVal = parseQualityVerdict(
        valRes.replyText,
        valRes.task.status !== "done" || anyBuilderFailed,
      );
      run.qualityScore = parsedVal.score;
      run.entries.push({
        id: id("tentry"),
        round,
        phase: "validate",
        agentId: valAgent.id,
        agentName: valAgent.name,
        teamRole: validator.teamRole,
        summary: parsedVal.summary,
        output: valRes.replyText,
        verdict: parsedVal.verdict,
        score: parsedVal.score,
        issues: parsedVal.issues,
        at: now(),
      });
      this.store.upsertTeamRun(run);

      if (isCancelled()) return;

      let finalVerdict = parsedVal;

      // Phase 5: Recheck & Quality Gate (when validator passes & reviewer is distinct)
      if (parsedVal.verdict === "pass" && parsedVal.score >= team.principles.qualityThreshold) {
        const revAgent = this.store.agent(reviewer.agentId);
        if (revAgent && revAgent.id !== valAgent.id) {
          run.currentPhase = "quality-gate";
          this.store.upsertTeamRun(run);

          const revPrompt = [
            `[TEAM_PHASE: QUALITY_GATE | ROUND: ${round}/${run.maxRounds} | FINAL RECHECK]`,
            `Goal: ${run.goal}`,
            `Validator (${valAgent.name}) scored ${parsedVal.score}/100 (${parsedVal.verdict.toUpperCase()}).`,
            `Deliverables Summary:\n${truncate(artifactSummary, 1400)}`,
            "Perform final independent Recheck & Quality Gate sign-off against every team checklist item.",
            "Respond strictly with VERDICT: PASS or VERDICT: NEEDS_FIX, SCORE: <0-100>, ISSUES:, FIXES:.",
          ].join("\n\n");

          const revRes = await this.runtime.enqueueTaskAndWait({
            agentId: revAgent.id,
            conversationId: team.conversationId,
            title: `[Quality Gate R${round}] ${truncate(run.goal, 50)}`,
            prompt: revPrompt,
          });
          const parsedRev = parseQualityVerdict(revRes.replyText, revRes.task.status !== "done");
          run.qualityScore = Math.round((parsedVal.score + parsedRev.score) / 2);
          run.entries.push({
            id: id("tentry"),
            round,
            phase: "quality-gate",
            agentId: revAgent.id,
            agentName: revAgent.name,
            teamRole: reviewer.teamRole,
            summary: parsedRev.summary,
            output: revRes.replyText,
            verdict: parsedRev.verdict,
            score: parsedRev.score,
            issues: parsedRev.issues,
            at: now(),
          });
          this.store.upsertTeamRun(run);
          finalVerdict = parsedRev;
        }
      }

      const gatePassed =
        finalVerdict.verdict === "pass" &&
        (run.qualityScore ?? finalVerdict.score) >= team.principles.qualityThreshold;

      if (gatePassed) {
        passedFinal = true;
        run.status = "passed";
        run.currentPhase = "completed";
        run.finishedAt = now();
        run.finalReport = `Quality Gate PASSED in Round ${round}/${run.maxRounds} with score ${run.qualityScore ?? finalVerdict.score}/100.`;
        this.store.upsertTeamRun(run);

        this.store.upsertMemory({
          id: id("mem"),
          agentId: orchAgent.id,
          topic: `${team.name}: ${truncate(run.goal, 60)}`,
          summary: `${run.finalReport}${run.lessonsLearned.length ? ` Lessons: ${run.lessonsLearned.join(" | ")}` : ""}`,
          sourceConversationId: team.conversationId,
          createdAt: now(),
          updatedAt: now(),
        });

        this.#postSystemMessage(
          team.conversationId,
          `${team.icon} ${team.name} · Quality Gate PASSED`,
          `✅ **Quality Gate PASSED** (Round ${round}/${run.maxRounds} · Score **${run.qualityScore ?? finalVerdict.score}/100**)\n${run.lessonsLearned.length > 0 ? `\n**Trial & Error Lessons Applied:**\n${run.lessonsLearned.map((l) => `- ${l}`).join("\n")}` : ""}`,
        );
        break;
      }

      // Capture Reflexion lesson from failed validation / quality gate
      const lessonParts = [...finalVerdict.issues, ...finalVerdict.fixes].slice(0, 3);
      const lesson =
        lessonParts.length > 0
          ? `Round ${round} (${finalVerdict.score}/100): ${lessonParts.join(" ; ")}`
          : `Round ${round} scored ${finalVerdict.score}/100 (< gate ${team.principles.qualityThreshold}) — tighten verification & completeness.`;
      run.lessonsLearned.push(lesson);

      const issueSig = finalVerdict.issues.join("|").toLowerCase();
      const noProgress = round > 1 && finalVerdict.score <= lastScore && issueSig === lastIssueSig;
      lastScore = finalVerdict.score;
      lastIssueSig = issueSig;

      if (noProgress || round === run.maxRounds) {
        run.status = "needs-attention";
        run.currentPhase = "completed";
        run.finishedAt = now();
        run.finalReport = noProgress
          ? `Stopped early after Round ${round}: consecutive rounds showed no progress (${finalVerdict.score}/100).`
          : `Reached max ${run.maxRounds} rounds with score ${run.qualityScore ?? finalVerdict.score}/100 (< ${team.principles.qualityThreshold}).`;
        this.store.upsertTeamRun(run);

        this.#postSystemMessage(
          team.conversationId,
          `${team.icon} ${team.name} · Quality Gate Needs Attention`,
          `⚠️ **${run.finalReport}**\n\n**Remaining Issues:**\n${(finalVerdict.issues.length ? finalVerdict.issues : [lesson]).map((i) => `- ${i}`).join("\n")}`,
        );
        break;
      }

      // Loop back for Trial & Error -> Interconnected Team Huddle -> Recheck!
      run.currentPhase = "recheck";
      this.store.upsertTeamRun(run);
      this.#postSystemMessage(
        team.conversationId,
        `${team.icon} ${team.name} · Trial & Error Recheck`,
        `🔁 **Round ${round} Needs Fix** (${finalVerdict.score}/100 < gate ${team.principles.qualityThreshold}). Gathering interconnected teammates to discuss defects before **Round ${round + 1}**...\n${lesson}`,
      );
      const huddleIds = Array.from(
        new Set([validator.agentId, builders[0]?.agentId, orchestrator.agentId].filter((x): x is string => Boolean(x))),
      );
      const huddle = await this.discussProblem({
        teamId: team.id,
        problem: `Round ${round} validation problem (${finalVerdict.score}/100): ${lesson}`,
        agentIds: huddleIds,
        triggerAgentId: validator.agentId,
      }).catch(() => null);
      if (huddle?.consensus) {
        const lastIdx = run.lessonsLearned.length - 1;
        if (lastIdx >= 0) {
          run.lessonsLearned[lastIdx] = `${run.lessonsLearned[lastIdx]} | Huddle Consensus: ${truncate(huddle.consensus, 200)}`;
        }
        this.store.upsertTeamRun(run);
      }
    }

    this.store.logActivity({
      kind: passedFinal ? "team.run.passed" : "team.run.finished",
      conversationId: team.conversationId,
      summary: `${team.name} finished loop (${run.status}, score ${run.qualityScore ?? 0}/100)`,
    });
  }
}
