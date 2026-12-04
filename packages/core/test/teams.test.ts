import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, AgentTask, Message, RunResult } from "@opencrew/contracts";
import {
  ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS,
  ACCOUNTING_ROLE_DEFINITIONS,
  AgentRuntime,
  ALL_APPROVED_KNOWLEDGE_HOSTS,
  DATA_APPROVED_KNOWLEDGE_HOSTS,
  DATA_ROLE_DEFINITIONS,
  DESIGN_APPROVED_KNOWLEDGE_HOSTS,
  DESIGN_ROLE_DEFINITIONS,
  ENGINEERING_ROLE_DEFINITIONS,
  filterOnlineCatalog,
  importSkillsFromUrl,
  parseQualityVerdict,
  SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS,
  SOCIAL_MARKETING_ROLE_DEFINITIONS,
  Store,
  TeamOrchestrator,
} from "../src/index.js";

test("parseQualityVerdict extracts PASS, NEEDS_FIX, SCORE, ISSUES, and FIXES", () => {
  const fail = parseQualityVerdict(
    [
      "VERDICT: NEEDS_FIX",
      "SCORE: 54/100",
      "ISSUES:",
      "- Missing regression test for edge case",
      "- SQL total does not tie out",
      "FIXES:",
      "- Add test case and rerun DuckDB check",
    ].join("\n"),
  );
  assert.equal(fail.verdict, "needs-fix");
  assert.equal(fail.score, 54);
  assert.equal(fail.issues.length, 2);
  assert.equal(fail.fixes.length, 1);

  const pass = parseQualityVerdict("VERDICT: PASS\nSCORE: 94\nISSUES: NONE\nFIXES: NONE\nAll checks passed cleanly.");
  assert.equal(pass.verdict, "pass");
  assert.equal(pass.score, 94);
  assert.equal(pass.issues.length, 0);

  const crashed = parseQualityVerdict("Error: binary missing", true);
  assert.equal(crashed.verdict, "needs-fix");
  assert.ok(crashed.score <= 35);
});

test("TeamOrchestrator provisions 5 prebuilt domain teams, all specialized role SKILL.md files, MCP presets, and team workspace context", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-seed-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    assert.ok(store.settings.pinnedNavItems.includes("teams"));
    assert.ok(!store.settings.pinnedNavItems.includes("composio"));

    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    const provisioned = await teams.ensurePrebuiltTeams();

    assert.equal(provisioned.length, 5);
    assert.deepEqual(
      provisioned.map((t) => t.domain).sort(),
      ["accounting", "data-analysis", "graphic-design", "social-media-marketing", "software-engineering"],
    );
    assert.deepEqual(
      provisioned.map((t) => t.category).sort(),
      ["Accounting & Finance", "Data Analysis", "Graphic Design & Brand", "Social Media Marketing & Managing", "Software Engineering"],
    );

    const seTeam = store.team("team_software_eng")!;
    assert.equal(seTeam.members.length, 14);
    const daTeam = store.team("team_data_analysis")!;
    assert.equal(daTeam.members.length, 8);
    const accTeam = store.team("team_accounting")!;
    assert.equal(accTeam.members.length, 13);
    const gdTeam = store.team("team_graphic_design")!;
    assert.equal(gdTeam.members.length, 11);
    const smmTeam = store.team("team_social_media_marketing")!;
    assert.equal(smmTeam.members.length, 9);
    assert.equal(smmTeam.name, "Social Media Marketing & Social Media Managing");
    assert.equal(store.agents.length, 55);

    // Every single one of the 14 engineering, 8 data, 13 accounting, 11 design, and 9 social media marketing role definitions has its own agent, SKILL.md on disk, and role workspace copy
    for (const def of [...ENGINEERING_ROLE_DEFINITIONS, ...DATA_ROLE_DEFINITIONS, ...ACCOUNTING_ROLE_DEFINITIONS, ...DESIGN_ROLE_DEFINITIONS, ...SOCIAL_MARKETING_ROLE_DEFINITIONS]) {
      const ag = store.agent(def.agentId);
      assert.ok(ag, `Agent ${def.agentId} exists`);
      const sk = store.skill(def.skillId);
      assert.ok(sk, `Skill ${def.skillId} exists`);
      assert.equal(sk!.roleSlug, def.roleSlug);
      assert.ok(sk!.knowledgeSites && sk!.knowledgeSites.length >= 3, `${def.roleSlug} lists knowledge sites`);
      assert.ok(sk!.files?.some((f) => f.name === "SKILL.md" && existsSync(f.path)), `${def.roleSlug} SKILL.md exists on disk`);
      const roleCopy = join(runtime.workspaceFor(ag!), "skill-files", def.roleSlug, "SKILL.md");
      assert.ok(existsSync(roleCopy), `${def.roleSlug} workspace copy exists at skill-files/${def.roleSlug}/SKILL.md`);
    }

    for (const smmHost of [
      "developers.google.com",
      "schema.org",
      "learningseo.io",
      "llmstxt.org",
      "modelcontextprotocol.io",
      "developers.facebook.com",
      "ads.tiktok.com",
      "ftc.gov",
      "arxiv.org",
      "n8n.io",
    ]) {
      assert.ok(SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS.has(smmHost), `Social/SEO host ${smmHost} in SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS`);
    }

    for (const gdHost of [
      "helpx.adobe.com",
      "blackmagicdesign.com",
      "www.blackmagicdesign.com",
      "canva.com",
      "capcut.com",
      "filmora.wondershare.com",
      "creativepro.com",
      "rive.app",
      "threejs.org",
      "remotion.dev",
      "tr.designtokens.org",
      "styledictionary.com",
      "lucide.dev",
      "gwg.org",
      "designops.lol",
    ]) {
      assert.ok(DESIGN_APPROVED_KNOWLEDGE_HOSTS.has(gdHost), `Design host ${gdHost} in DESIGN_APPROVED_KNOWLEDGE_HOSTS`);
    }

    for (const accHost of [
      "corporatefinanceinstitute.com",
      "wallstreetprep.com",
      "finops.org",
      "asc.fasb.org",
      "ifrs.org",
      "sec.gov",
      "irs.gov",
      "oecd.org",
      "home.treasury.gov",
      "pcaobus.org",
      "coso.org",
      "niri.org",
      "iofm.com",
      "accountingcoach.com",
      "stripe.com",
    ]) {
      assert.ok(ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS.has(accHost), `Accounting host ${accHost} in ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS`);
    }

    for (const dataHost of [
      "exceljet.net",
      "gorilla.bi",
      "exceloffthegrid.com",
      "goodly.co.in",
      "sqlbi.com",
      "duckdb.org",
      "pymc-marketing.io",
      "cvxpy.org",
      "nngroup.com",
      "amplitude.com",
    ]) {
      assert.ok(DATA_APPROVED_KNOWLEDGE_HOSTS.has(dataHost), `Data host ${dataHost} in DATA_APPROVED_KNOWLEDGE_HOSTS`);
    }

    // Approved hosts include W3Schools, Tpoint Tech, GeeksforGeeks, MDN, roadmap.sh, OWASP, PortSwigger, etc.
    for (const host of [
      "www.w3schools.com",
      "www.tpointtech.com",
      "www.geeksforgeeks.org",
      "developer.mozilla.org",
      "roadmap.sh",
      "cheatsheetseries.owasp.org",
      "portswigger.net",
      "kodekloud.com",
      "www.kaggle.com",
      "huggingface.co",
      "www.atlassian.com",
      "www.pmi.org",
      "github.com",
    ]) {
      assert.ok(ALL_APPROVED_KNOWLEDGE_HOSTS.has(host), `Host ${host} in ALL_APPROVED_KNOWLEDGE_HOSTS`);
    }

    // Every AI principle & domain skill has a live SKILL.md file attachment
    const ctxSkill = store.skill("skill_ai_context");
    assert.ok(ctxSkill?.files?.length, "skill_ai_context has SKILL.md file");
    assert.ok(existsSync(ctxSkill!.files![0]!.path), "SKILL.md exists on disk");

    // Prebuilt MCP servers registered (GitHub, GitLab, DuckDB, DBHub, Beancount, Figma, Blender, GA4, GSC, Meta Ads, WhatsApp, Firecrawl)
    for (const mcpId of [
      "mcp_github",
      "mcp_gitlab",
      "mcp_duckdb",
      "mcp_dbhub",
      "mcp_beancount",
      "mcp_figma_ctx",
      "mcp_blender",
      "mcp_google_analytics",
      "mcp_gsc",
      "mcp_meta_ads",
      "mcp_whatsapp",
      "mcp_firecrawl",
    ]) {
      assert.ok(store.mcpServer(mcpId), `MCP ${mcpId} registered`);
    }

    // Team workspaces include AI Engineering Principles, Role & Approved Knowledge Base Sites inside AGENTS.md & CLAUDE.md
    const archLead = store.agent("agent_se_arch_lead")!;
    const ws = runtime.workspaceFor(archLead);
    const agentsMd = readFileSync(join(ws, "AGENTS.md"), "utf8");
    const claudeMd = readFileSync(join(ws, "CLAUDE.md"), "utf8");
    assert.match(agentsMd, /Agent Teams & AI Engineering Principles/);
    assert.match(agentsMd, /Software Engineering Team/);
    assert.match(agentsMd, /Approved Knowledge Base Sites & Live Retrieval/);
    assert.match(claudeMd, /Integrated Connectors: github, gitlab, linear/);
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("TeamOrchestrator executes Context -> Orchestrate -> Create -> Trial & Error -> Validate -> Recheck -> Quality Gate recovery loop", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-loop-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });

    class MockTeamRuntime extends AgentRuntime {
      builderTrials = 0;
      validatorRounds = 0;

      override async executeTurn(
        agent: Agent,
        task: AgentTask,
        reply: Message,
        workspace: string,
      ): Promise<RunResult> {
        if (task.prompt.includes("[TEAM_PHASE: ORCHESTRATE")) {
          return {
            text: "Plan: Implement double-entry ledger adjustment and tie out trial balance.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: CREATE")) {
          this.builderTrials += 1;
          return {
            text: "Drafted initial journal entry v1 (missing credit adjustment).",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: TRIAL-ERROR")) {
          this.builderTrials += 1;
          assert.match(task.prompt, /Missing balancing accrual posting/);
          return {
            text: "Fixed journal entry v2 with balancing accrual posting and verified bean-check === 0.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: VALIDATE")) {
          this.validatorRounds += 1;
          if (this.validatorRounds === 1) {
            return {
              text: "VERDICT: NEEDS_FIX\nSCORE: 52\nISSUES:\n- Missing balancing accrual posting\nFIXES:\n- Add balancing accrual credit line and recheck.",
              exitCode: 0,
              stoppedEarly: false,
            };
          }
          return {
            text: "VERDICT: PASS\nSCORE: 96\nISSUES: NONE\nFIXES: NONE\nBalanced strictly to zero.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: QUALITY_GATE")) {
          return {
            text: "VERDICT: PASS\nSCORE: 98\nISSUES: NONE\nFIXES: NONE\nCFO close gate approved.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        return { text: `Ack from ${agent.name} in ${workspace}`, exitCode: 0, stoppedEarly: false };
      }
    }

    const runtime = new MockTeamRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    const run = teams.startRun("team_accounting", "Close Q4 revenue accrual ledger", { maxRounds: 4 });
    // Wait for async loop completion
    for (let i = 0; i < 60; i += 1) {
      const latest = store.teamRun(run.id);
      if (latest && latest.status !== "running") break;
      await new Promise((r) => setTimeout(r, 30));
    }

    const finished = store.teamRun(run.id)!;
    assert.equal(finished.status, "passed");
    assert.equal(finished.currentRound, 2);
    assert.ok((finished.qualityScore ?? 0) >= 95);
    assert.equal(finished.lessonsLearned.length, 1);
    assert.ok(finished.entries.some((e) => e.phase === "orchestrate"));
    assert.ok(finished.entries.some((e) => e.phase === "create"));
    assert.ok(finished.entries.some((e) => e.phase === "trial-error"));
    assert.ok(finished.entries.some((e) => e.phase === "validate"));
    assert.ok(finished.entries.some((e) => e.phase === "quality-gate"));

    // Verify shared CONTEXT.md was written inside teammate workspace
    const leadWs = runtime.workspaceFor(store.agent("agent_acc_controller")!);
    assert.ok(existsSync(join(leadWs, ".team-runs", run.id, "CONTEXT.md")));

    // Verify no-progress circuit breaker halts early instead of spinning forever
    class StuckRuntime extends AgentRuntime {
      override async executeTurn(agent: Agent, task: AgentTask): Promise<RunResult> {
        if (task.prompt.includes("[TEAM_PHASE: VALIDATE")) {
          return {
            text: "VERDICT: NEEDS_FIX\nSCORE: 45\nISSUES:\n- Identical unresolved defect\nFIXES:\n- Fix defect",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        return { text: `${agent.name} attempt`, exitCode: 0, stoppedEarly: false };
      }
    }
    const stuckRt = new StuckRuntime(store);
    const stuckTeams = new TeamOrchestrator(store, stuckRt);
    const stuckRun = stuckTeams.startRun("team_software_eng", "Attempt impossible fix", { maxRounds: 5 });
    for (let i = 0; i < 60; i += 1) {
      const latest = store.teamRun(stuckRun.id);
      if (latest && latest.status !== "running") break;
      await new Promise((r) => setTimeout(r, 30));
    }
    const halted = store.teamRun(stuckRun.id)!;
    assert.equal(halted.status, "needs-attention");
    assert.equal(halted.currentRound, 2, "Halted on Round 2 due to no-progress circuit breaker instead of burning all 5 rounds");

    // Custom team + add/remove existing agent + installResource
    const customAgent = await runtime.createAgent({ name: "Custom Scout", role: "Data Scout" });
    const customTeam = await teams.createTeam({
      name: "Growth Pod",
      domain: "custom",
      agentIds: [customAgent.id],
    });
    assert.equal(customTeam.members.length, 1);
    await teams.installResource({ teamId: customTeam.id, resourceId: "res_mcp_duckdb" });
    assert.equal(store.mcpServer("mcp_duckdb")?.enabled, true);
    assert.ok(store.agent(customAgent.id)?.mcpServers.includes("mcp_duckdb"));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("filterOnlineCatalog, live GitHub SKILL.md importer & on-demand role knowledge fetcher work end to end", async () => {
  const acctItems = filterOnlineCatalog("beancount", "accounting");
  assert.ok(acctItems.some((i) => i.sourceUrl.includes("beancount-io")));

  const dir = mkdtempSync(join(tmpdir(), "opencrew-online-skill-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const imported = await importSkillsFromUrl({
      url: "https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md",
      category: "engineering",
    });
    assert.equal(imported.skills.length, 1);
    const skill = imported.skills[0]!;
    assert.match(skill.name.toLowerCase(), /test-driven-development/);
    assert.ok(skill.files?.[0]?.path && existsSync(skill.files[0].path));
    assert.ok(skill.tags?.includes("online-import"));

    // Live role knowledge retrieval from approved GitHub raw cheat sheet + workspace sync
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    const fetched = await teams.fetchRoleKnowledge({
      skillId: "skill_se_role_security",
      url: "https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Authentication_Cheat_Sheet.md",
      teamId: "team_software_eng",
    });
    assert.match(fetched.title, /Authentication_Cheat_Sheet\.md/);
    assert.ok(existsSync(fetched.attachment.path), "Fetched knowledge Markdown written to disk");
    const sentinelWs = runtime.workspaceFor(store.agent("agent_se_sentinel")!);
    assert.ok(
      existsSync(join(sentinelWs, "skill-files", "security-engineer", fetched.attachment.name)),
      "Fetched knowledge mirrored to security-engineer agent workspace",
    );

    // Non-approved hosts are rejected safely
    await assert.rejects(
      teams.fetchRoleKnowledge({
        skillId: "skill_se_role_security",
        url: "https://untrusted-example.invalid/evil",
      }),
      /not in the approved/,
    );
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("upgrading a legacy 4-member Software Engineering team idempotently merges all 14 specialized role agents and categories", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-upgrade-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);

    // Seed a legacy 4-member Software Engineering team + custom team
    const legacyArch = await runtime.createAgent({ id: "agent_se_arch_lead", name: "Arch Lead", role: "Engineering Orchestrator" });
    const legacyConv = store.upsertConversation({
      id: "conv_team_software_eng",
      kind: "channel",
      title: "Software Engineering Team",
      agentIds: [legacyArch.id],
      memberIds: ["me"],
      pinned: true,
      archived: false,
      unread: 0,
      createdAt: new Date().toISOString(),
      sortIndex: 0,
    });
    store.upsertTeam({
      id: "team_software_eng",
      name: "Software Engineering Team",
      slug: "software-engineering",
      domain: "software-engineering",
      description: "Legacy 4-agent team",
      icon: "💻",
      color: "#38bdf8",
      builtin: true,
      conversationId: legacyConv.id,
      members: [
        {
          agentId: legacyArch.id,
          teamRole: "orchestrator",
          responsibility: "Legacy orchestration",
          connectors: ["github"],
          focusSkillIds: ["skill_ai_context"],
        },
      ],
      principles: {
        contextStrategy: "Custom preserved strategy",
        loopMode: "create-trial-validate-recheck",
        harnessRules: ["Custom rule"],
        orchestratorPolicy: "Custom policy",
        maxRounds: 4,
        qualityThreshold: 90,
      },
      resources: [],
      qualityChecklist: ["Custom check"],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await teams.ensurePrebuiltTeams();
    const upgraded = store.team("team_software_eng")!;
    assert.equal(upgraded.category, "Software Engineering");
    assert.equal(upgraded.members.length, 14, "All 14 role agents merged into existing team");
    assert.equal(upgraded.principles.maxRounds, 4, "Existing team principle customization preserved");
    assert.ok(store.conversation("conv_team_software_eng")!.agentIds.length >= 14);
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Team agents are strictly scoped (teamOnly), open 1-on-1 member chats cleanly, and run interconnected problem huddles", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-interconnect-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "opencrew.json"));
    await store.load();
    const runtime = new AgentRuntime(store);
    const recordedPrompts: { agentId: string; prompt: string }[] = [];

    // Spy runtime capturing prompts passed to each teammate during interconnected problem huddle
    const spyRuntime = {
      createAgent: (input: Parameters<AgentRuntime["createAgent"]>[0]) => runtime.createAgent(input),
      ensureWorkspace: (agent: Agent) => runtime.ensureWorkspace(agent),
      async enqueueTaskAndWait(input: { agentId: string; conversationId: string; title: string; prompt: string }) {
        recordedPrompts.push({ agentId: input.agentId, prompt: input.prompt });
        const ag = store.agent(input.agentId)!;
        const replyText = input.prompt.includes("[TEAM_PHASE: PROBLEM_HUDDLE_CONSENSUS")
          ? "Agreed Root Cause: Auth token expiry skew between @Core API and @Pixel UI. Fix: refresh JWT gracefully."
          : `@${ag.name} checked domain diagnostics and coordinated with teammates on auth timeout.`;
        const msg: Message = {
          id: `msg_${recordedPrompts.length}`,
          conversationId: input.conversationId,
          role: "agent",
          authorId: ag.id,
          authorName: ag.name,
          text: replyText,
          steps: [],
          attachments: [],
          queued: false,
          createdAt: new Date().toISOString(),
          reactions: {},
        };
        store.upsertMessage(msg);
        return {
          task: {
            id: `t_${recordedPrompts.length}`,
            agentId: ag.id,
            conversationId: input.conversationId,
            title: input.title,
            prompt: input.prompt,
            status: "done",
            steps: [],
            attachments: [],
            createdAt: new Date().toISOString(),
          } satisfies AgentTask,
          message: msg,
          replyText,
        };
      },
    } as unknown as AgentRuntime;

    const standalone = await runtime.createAgent({ name: "Standalone Hero", role: "Generalist" });
    assert.equal(standalone.teamOnly, false);

    const teams = new TeamOrchestrator(store, spyRuntime);
    await teams.ensurePrebuiltTeams();

    // 1. Strict separation: ALL 55 prebuilt team agents are teamOnly: true & never get leaked standalone DMs
    const prebuiltTeamAgents = store.agents.filter((a) => /^agent_(se|da|acc|gd|smm)_/.test(a.id));
    assert.equal(prebuiltTeamAgents.length, 55);
    assert.ok(prebuiltTeamAgents.every((a) => a.teamOnly === true));
    assert.equal(
      store.conversations.filter((c) => c.kind === "dm" && prebuiltTeamAgents.some((a) => a.id === c.agentIds[0])).length,
      0,
      "Team agents must not clutter standalone DMs by default",
    );

    // 2. Peer interconnection written into workspace AGENTS.md
    const coreApi = store.agent("agent_se_backend")!;
    const coreInstructionsPath = join(coreApi.workspacePath, coreApi.instructionFile);
    const coreMd = readFileSync(coreInstructionsPath, "utf8");
    assert.ok(coreMd.includes("Interconnected Peers & Problem-Solving Huddle Protocol"));
    assert.ok(coreMd.includes("@Pixel UI") && coreMd.includes("@Arch Lead"));

    // 3. Individual 1-on-1 member chat inside Teams creates a teamId-scoped DM
    const memberChat = await teams.openMemberChat("team_software_eng", "agent_se_frontend");
    assert.equal(memberChat.conversation.kind, "dm");
    assert.equal(memberChat.conversation.teamId, "team_software_eng");
    assert.deepEqual(memberChat.conversation.agentIds, ["agent_se_frontend"]);

    // 4. Interconnected Problem Huddle: sequential context sharing + orchestrator consensus + memory
    const daTeam = store.team("team_data_analysis")!;
    assert.equal(daTeam.members.length, 8);
    // Verify all 8 Data Role SKILL.md specs + Complete 10-Tab Excel Ribbon Mastery skill are synced
    const excelSkill = store.skill("skill_da_excel_ribbon_mastery");
    assert.ok(excelSkill && excelSkill.instructions.includes("Acrobat Tab") && excelSkill.instructions.includes("Power Query"));
    for (const slug of [
      "data-analyst-bi",
      "product-data-scientist",
      "growth-data-scientist",
      "decision-scientist",
      "applied-scientist",
      "experimentation-scientist",
      "operations-research-scientist",
      "quant-ux-researcher",
    ]) {
      const sk = store.skills.find((s) => s.roleSlug === slug);
      assert.ok(sk, `Expected Data role SKILL.md for ${slug}`);
      assert.ok(sk.files?.some((f) => f.name === "SKILL.md"), `Expected synced SKILL.md attachment for ${slug}`);
    }
    const huddle = await teams.discussProblem({
      teamId: daTeam.id,
      problem: "DuckDB revenue query drops null customer rows after left join",
      mode: "all",
    });
    assert.equal(huddle.contributions.length, 8, "All 8 DA teammates joined the problem discussion");
    assert.ok(huddle.consensus.includes("Agreed Root Cause"));
    // Second and later participants saw prior teammates' findings!
    const daPrompts = recordedPrompts.filter((p) => p.agentId.startsWith("agent_da_"));
    assert.equal(daPrompts.length, 8);
    assert.ok(daPrompts[1]!.prompt.includes("What Your Teammates Already Said in This Huddle"));
    assert.ok(daPrompts[daPrompts.length - 1]!.prompt.includes("TEAM_PHASE: PROBLEM_HUDDLE_CONSENSUS"));
    assert.ok(
      store.memories.some((m) => m.agentId === daPrompts[daPrompts.length - 1]!.agentId && m.topic.includes("Team Huddle Consensus")),
      "Consensus saved into team persistent memory",
    );
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

