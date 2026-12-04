import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  MessageSquare,
  Network,
  Sparkles,
  Users,
} from "lucide-react";
import {
  TEAM_CATEGORIES,
  type AgentTeam,
  type Skill,
  type SkillKnowledgeSite,
  type TeamDomain,
  type TeamMemberRole,
  type TeamOnlineResource,
  type TeamRun,
  type TeamRunPhase,
} from "@opencrew/contracts";
import { useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";
import {
  AGENT_AVATARS,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  SectionHeader,
  Select,
  Spinner,
  Textarea,
} from "../components/ui";
import { SubSectionIcon, type SubIconId } from "../components/Bevel3DIcons";
import { ComposioBrandLogo } from "../components/ComposioBrandLogo";

const DOMAIN_META: Record<
  TeamDomain,
  { label: string; icon: SubIconId; badge: "blue" | "purple" | "green" | "yellow" | "neutral"; sampleGoals: string[] }
> = {
  "software-engineering": {
    label: "Software Engineering",
    icon: "engineering",
    badge: "blue",
    sampleGoals: [
      "Audit auth middleware, add failing regression test, implement fix, and verify typecheck + tests pass.",
      "Refactor API error handler, run Playwright DOM check, and prepare GitHub/GitLab PR review notes.",
    ],
  },
  "data-analysis": {
    label: "Data Analysis",
    icon: "insights",
    badge: "purple",
    sampleGoals: [
      "Profile CSV/Parquet schemas in DuckDB, detect null & join-fanout anomalies, and tie out KPI totals.",
      "Analyze cohort retention & revenue variance across PostgreSQL tables and verify executive summary figures.",
    ],
  },
  accounting: {
    label: "Accounting & Finance",
    icon: "spreadsheet",
    badge: "green",
    sampleGoals: [
      "Draft double-entry Beancount journal entries for month-end accruals and verify Assets = Liabilities + Equity.",
      "Reconcile Stripe payouts and vendor invoices against Xero/QuickBooks ledger and pass CFO close gate.",
    ],
  },
  "graphic-design": {
    label: "Graphic Design & Brand",
    icon: "design",
    badge: "yellow",
    sampleGoals: [
      "Create DESIGN.md brand tokens + launch poster SVG and pass P0-P3 Impeccable contrast & layout critique.",
      "Produce social campaign visual specs for Figma/Canva/Higgsfield and verify desktop/mobile aspect ratios.",
    ],
  },
  custom: {
    label: "Custom Team",
    icon: "teams",
    badge: "neutral",
    sampleGoals: [
      "Decompose the task, run trial execution, validate independently, and close the quality gate.",
    ],
  },
};

const ROLE_META: Record<TeamMemberRole, { label: string; tone: "blue" | "purple" | "green" | "yellow" | "neutral" }> = {
  orchestrator: { label: "Orchestrator", tone: "blue" },
  builder: { label: "Builder", tone: "purple" },
  validator: { label: "Validator", tone: "yellow" },
  reviewer: { label: "Quality Gate", tone: "green" },
  specialist: { label: "Specialist", tone: "neutral" },
};

const PIPELINE_STAGES: { id: TeamRunPhase; label: string }[] = [
  { id: "context", label: "Context" },
  { id: "orchestrate", label: "Orchestrate" },
  { id: "create", label: "Create" },
  { id: "trial-error", label: "Trial & Error" },
  { id: "validate", label: "Validate" },
  { id: "recheck", label: "Recheck" },
  { id: "quality-gate", label: "Quality Gate" },
];

interface RoleCatalogEntry {
  roleSlug: string;
  roleTitle: string;
  skillId: string;
  agentId: string;
  agentName: string;
  teamRole: TeamMemberRole;
  avatar: string;
  color: string;
  responsibility: string;
  coreStandards: string[];
  executionWorkflow: string[];
  deliverablesAndHandoff: string[];
  knowledgeSites: SkillKnowledgeSite[];
}

interface RoleCatalogPayload {
  roles: RoleCatalogEntry[];
  sharedPlatforms: SkillKnowledgeSite[];
  githubRepos: SkillKnowledgeSite[];
}

export function TeamsView() {
  const store = useStore();
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [enteredTeamId, setEnteredTeamId] = useState<string | null>(() =>
    store.view.kind === "teams" && store.view.teamId ? store.view.teamId : null,
  );
  const [tab, setTab] = useState<"loop" | "members" | "roles" | "principles" | "online">("loop");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [memberRoleFilter, setMemberRoleFilter] = useState<"all" | TeamMemberRole>("all");

  // Roles & Knowledge Explorer state
  const [roleCatalog, setRoleCatalog] = useState<RoleCatalogPayload | null>(null);
  const [selectedRoleSkillId, setSelectedRoleSkillId] = useState<string>("");
  const [customKnowledgeUrl, setCustomKnowledgeUrl] = useState<string>("");
  const [fetchingSiteUrl, setFetchingSiteUrl] = useState<string | null>(null);
  const [lastFetchedPreview, setLastFetchedPreview] = useState<{ title: string; sourceUrl: string; excerpt: string } | null>(null);

  // Quality loop & chat composer state
  const [goalInput, setGoalInput] = useState("");
  const [maxRounds, setMaxRounds] = useState(3);
  const [chatInput, setChatInput] = useState("");
  const [launchingLoop, setLaunchingLoop] = useState(false);

  // Team Scope: Whole Team (null) vs Individual Member 1-on-1 (agentId)
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(null);
  const [memberChatConvId, setMemberChatConvId] = useState<string | null>(null);
  const [memberChatInput, setMemberChatInput] = useState("");
  const [openingMemberChat, setOpeningMemberChat] = useState(false);

  // Interconnected Team Problem-Solving Huddle state
  const [huddleProblem, setHuddleProblem] = useState("");
  const [huddleMode, setHuddleMode] = useState<"relevant" | "all">("relevant");
  const [launchingHuddle, setLaunchingHuddle] = useState(false);

  // Add/Create member state
  const [addExistingId, setAddExistingId] = useState("");
  const [addRole, setAddRole] = useState<TeamMemberRole>("specialist");
  const [addResp, setAddResp] = useState("");
  const [newSpecOpen, setNewSpecOpen] = useState(false);
  const [specName, setSpecName] = useState("");
  const [specRole, setSpecRole] = useState("");
  const [specTeamRole, setSpecTeamRole] = useState<TeamMemberRole>("specialist");
  const [specAvatar, setSpecAvatar] = useState(AGENT_AVATARS[0]!.path);

  // Create custom team modal
  const [newTeamOpen, setNewTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamDomain, setNewTeamDomain] = useState<TeamDomain>("custom");
  const [newTeamDesc, setNewTeamDesc] = useState("");
  const [newTeamAgents, setNewTeamAgents] = useState<string[]>([]);

  // Principles editor draft
  const [contextDraft, setContextDraft] = useState("");
  const [loopModeDraft, setLoopModeDraft] = useState<AgentTeam["principles"]["loopMode"]>("create-trial-validate-recheck");
  const [orchDraft, setOrchDraft] = useState("");
  const [thresholdDraft, setThresholdDraft] = useState(85);
  const [roundsDraft, setRoundsDraft] = useState(3);
  const [rulesDraft, setRulesDraft] = useState<string[]>([]);
  const [checklistDraft, setChecklistDraft] = useState<string[]>([]);
  const [newRuleInput, setNewRuleInput] = useState("");
  const [newChecklistInput, setNewChecklistInput] = useState("");
  const [savingPrinciples, setSavingPrinciples] = useState(false);

  // Online Skills & MCP catalog state
  const [onlineCatalog, setOnlineCatalog] = useState<TeamOnlineResource[]>([]);
  const [onlineFilter, setOnlineFilter] = useState<TeamOnlineResource["category"] | "all">("all");
  const [onlineQuery, setOnlineQuery] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [importingUrl, setImportingUrl] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);

  const selectedTeam = useMemo(
    () =>
      store.teams.find((t) => t.id === (enteredTeamId || selectedTeamId)) ??
      store.teams[0] ??
      null,
    [store.teams, enteredTeamId, selectedTeamId],
  );

  useEffect(() => {
    if (store.view.kind === "teams") {
      if (store.view.teamId) {
        setSelectedTeamId(store.view.teamId);
        setEnteredTeamId(store.view.teamId);
      } else {
        setEnteredTeamId(null);
      }
    }
  }, [store.view]);

  useEffect(() => {
    if (!selectedTeam && store.teams.length > 0) {
      setSelectedTeamId(store.teams[0]!.id);
    }
  }, [selectedTeam, store.teams]);

  const enterTeam = (
    teamId: string,
    nextTab: "loop" | "members" | "roles" | "principles" | "online" = "loop",
    memberId: string | null = null,
  ) => {
    setSelectedTeamId(teamId);
    setEnteredTeamId(teamId);
    setTab(nextTab);
    setFocusedMemberId(memberId);
    if (memberId) {
      void handleOpenMember(memberId, teamId);
    }
    store.setView({ kind: "teams", teamId });
  };

  const exitTeam = () => {
    setEnteredTeamId(null);
    setFocusedMemberId(null);
    setMemberChatConvId(null);
    store.setView({ kind: "teams" });
  };

  useEffect(() => {
    // Only reset member focus when switching to a team that doesn't contain that member
    if (focusedMemberId && !selectedTeam?.members.some((m) => m.agentId === focusedMemberId)) {
      setFocusedMemberId(null);
      setMemberChatConvId(null);
    }
    setMemberChatInput("");
  }, [selectedTeam?.id, selectedTeam?.members, focusedMemberId]);

  useEffect(() => {
    if (!selectedTeam) return;
    setContextDraft(selectedTeam.principles.contextStrategy);
    setLoopModeDraft(selectedTeam.principles.loopMode);
    setOrchDraft(selectedTeam.principles.orchestratorPolicy);
    setThresholdDraft(selectedTeam.principles.qualityThreshold);
    setRoundsDraft(selectedTeam.principles.maxRounds);
    setMaxRounds(selectedTeam.principles.maxRounds);
    setRulesDraft(selectedTeam.principles.harnessRules);
    setChecklistDraft(selectedTeam.qualityChecklist);
  }, [selectedTeam?.id, selectedTeam?.updatedAt]);

  useEffect(() => {
    if (!store.connected) return;
    void store
      .request<{ resources: TeamOnlineResource[] }>({
        type: "online.catalog",
        query: onlineQuery,
        category: onlineFilter,
      })
      .then((res) => setOnlineCatalog(res.resources ?? []))
      .catch(() => undefined);
  }, [store.connected, onlineQuery, onlineFilter]);

  useEffect(() => {
    if (!store.connected) return;
    void store
      .request<RoleCatalogPayload>({ type: "team.roleCatalog" })
      .then((res) => setRoleCatalog(res))
      .catch(() => undefined);
  }, [store.connected]);

  const teamRuns = useMemo(() => {
    if (!selectedTeam) return [] as TeamRun[];
    return [...store.teamRuns]
      .filter((r) => r.teamId === selectedTeam.id)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [store.teamRuns, selectedTeam]);

  const activeRun = teamRuns[0] ?? null;

  const channelMessages = useMemo(() => {
    if (!selectedTeam) return [];
    return store.messages
      .filter((m) => m.conversationId === selectedTeam.conversationId)
      .slice(-60);
  }, [store.messages, selectedTeam]);

  const availableNonMembers = useMemo(() => {
    if (!selectedTeam) return [];
    const inTeam = new Set(selectedTeam.members.map((m) => m.agentId));
    return store.agents.filter((a) => !inTeam.has(a.id));
  }, [store.agents, selectedTeam]);

  useEffect(() => {
    if (availableNonMembers.length > 0 && !availableNonMembers.some((a) => a.id === addExistingId)) {
      setAddExistingId(availableNonMembers[0]!.id);
    }
  }, [availableNonMembers, addExistingId]);

  const focusedMember = useMemo(
    () => (selectedTeam && focusedMemberId ? selectedTeam.members.find((m) => m.agentId === focusedMemberId) ?? null : null),
    [selectedTeam, focusedMemberId],
  );

  const focusedAgent = useMemo(
    () => (focusedMember ? store.agents.find((a) => a.id === focusedMember.agentId) ?? null : null),
    [store.agents, focusedMember],
  );

  const memberMessages = useMemo(() => {
    if (!memberChatConvId) return [];
    return store.messages.filter((m) => m.conversationId === memberChatConvId).slice(-80);
  }, [store.messages, memberChatConvId]);

  const handleOpenMember = async (agentId: string, explicitTeamId?: string) => {
    const targetTeamId = explicitTeamId ?? selectedTeam?.id;
    if (!targetTeamId) return;
    setFocusedMemberId(agentId);
    setOpeningMemberChat(true);
    try {
      const res = await store.request<{ conversation: { id: string } }>({
        type: "team.openMemberChat",
        teamId: targetTeamId,
        agentId,
      });
      setMemberChatConvId(res.conversation.id);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to open member chat");
    } finally {
      setOpeningMemberChat(false);
    }
  };

  const handleSendMemberChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !focusedMember || !memberChatInput.trim()) return;
    try {
      let convId = memberChatConvId;
      if (!convId) {
        const opened = await store.request<{ conversation: { id: string } }>({
          type: "team.openMemberChat",
          teamId: selectedTeam.id,
          agentId: focusedMember.agentId,
        });
        convId = opened.conversation.id;
        setMemberChatConvId(convId);
      }
      await store.request({
        type: "message.send",
        conversationId: convId,
        text: memberChatInput.trim(),
      });
      setMemberChatInput("");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to message teammate");
    }
  };

  const handleStartHuddle = async (problemText?: string, opts?: { triggerAgentId?: string; mode?: "relevant" | "all" }) => {
    if (!selectedTeam) return;
    const problem = (problemText ?? huddleProblem).trim();
    if (!problem) return;
    setLaunchingHuddle(true);
    try {
      const res = await store.request<{ participants: { name: string }[] }>({
        type: "team.discuss",
        teamId: selectedTeam.id,
        problem,
        mode: opts?.mode ?? huddleMode,
        triggerAgentId: opts?.triggerAgentId,
      });
      if (!problemText) setHuddleProblem("");
      setFocusedMemberId(null);
      setTab("loop");
      store.pushToast(
        "success",
        `Gathered ${res.participants.length} interconnected teammates to solve: ${problem.slice(0, 48)}`,
      );
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to start team discussion");
    } finally {
      setLaunchingHuddle(false);
    }
  };

  const handleLaunchLoop = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedTeam || !goalInput.trim()) return;
    setLaunchingLoop(true);
    try {
      await store.request({
        type: "team.run",
        teamId: selectedTeam.id,
        goal: goalInput.trim(),
        maxRounds,
      });
      setGoalInput("");
      store.pushToast("success", `Launched quality loop on ${selectedTeam.name}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to start team run");
    } finally {
      setLaunchingLoop(false);
    }
  };

  const handleSendTeamChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !chatInput.trim()) return;
    try {
      await store.request({
        type: "message.send",
        conversationId: selectedTeam.conversationId,
        text: chatInput.trim(),
      });
      setChatInput("");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to send message");
    }
  };

  const handleAddMember = async () => {
    if (!selectedTeam || !addExistingId) return;
    try {
      await store.request({
        type: "team.addMember",
        teamId: selectedTeam.id,
        agentId: addExistingId,
        teamRole: addRole,
        responsibility: addResp.trim() || undefined,
      });
      setAddResp("");
      store.pushToast("success", "Added agent to team");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to add member");
    }
  };

  const handleCreateSpecialist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !specName.trim()) return;
    try {
      const created = await store.request<{ id: string }>({
        type: "agent.create",
        input: {
          name: specName.trim(),
          role: specRole.trim() || `${selectedTeam.name} Specialist`,
          avatar: specAvatar,
          provider: store.settings.defaultProvider,
          model: store.settings.defaultModel,
          providerMode: "any",
          teamOnly: true,
        },
      });
      await store.request({
        type: "team.addMember",
        teamId: selectedTeam.id,
        agentId: created.id,
        teamRole: specTeamRole,
        responsibility: specRole.trim() || `${specTeamRole} in ${selectedTeam.name}`,
      });
      setSpecName("");
      setSpecRole("");
      setNewSpecOpen(false);
      store.pushToast("success", "Created specialist and added to team");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to create specialist");
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    try {
      const created = await store.request<AgentTeam>({
        type: "team.create",
        input: {
          name: newTeamName.trim(),
          domain: newTeamDomain,
          description: newTeamDesc.trim() || undefined,
          agentIds: newTeamAgents,
        },
      });
      setSelectedTeamId(created.id);
      setEnteredTeamId(created.id);
      setNewTeamName("");
      setNewTeamDesc("");
      setNewTeamAgents([]);
      setNewTeamOpen(false);
      store.setView({ kind: "teams", teamId: created.id });
      store.pushToast("success", `Created team "${created.name}"`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to create team");
    }
  };

  const handleSavePrinciples = async () => {
    if (!selectedTeam) return;
    setSavingPrinciples(true);
    try {
      await store.request({
        type: "team.update",
        id: selectedTeam.id,
        patch: {
          principles: {
            contextStrategy: contextDraft.trim(),
            loopMode: loopModeDraft,
            orchestratorPolicy: orchDraft.trim(),
            harnessRules: rulesDraft,
            maxRounds: roundsDraft,
            qualityThreshold: thresholdDraft,
          },
          qualityChecklist: checklistDraft,
        },
      });
      store.pushToast("success", "Saved AI principles & synced to all team member workspaces");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to update principles");
    } finally {
      setSavingPrinciples(false);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !importUrl.trim()) return;
    setImportingUrl(true);
    try {
      const res = await store.request<{ skills: { name: string }[] }>({
        type: "skill.importFromUrl",
        url: importUrl.trim(),
        teamId: selectedTeam.id,
      });
      setImportUrl("");
      store.pushToast(
        "success",
        `Imported ${res.skills.length} SKILL.md bundle(s) and equipped ${selectedTeam.name}`,
      );
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "GitHub/GitLab skill import failed");
    } finally {
      setImportingUrl(false);
    }
  };

  const handleInstallResource = async (res: TeamOnlineResource) => {
    if (!selectedTeam) return;
    setInstallingId(res.id);
    try {
      await store.request({
        type: "team.installResource",
        teamId: selectedTeam.id,
        resourceId: res.id,
      });
      store.pushToast("success", `Attached "${res.title}" to ${selectedTeam.name}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to install resource");
    } finally {
      setInstallingId(null);
    }
  };

  const roleSkills = useMemo(() => {
    const withKnowledge = store.skills.filter((s) => Boolean(s.roleSlug) || (s.knowledgeSites && s.knowledgeSites.length > 0));
    if (!selectedTeam) return withKnowledge;
    const teamSkillIds = new Set<string>();
    for (const m of selectedTeam.members) {
      for (const sid of m.focusSkillIds) teamSkillIds.add(sid);
      const ag = store.agents.find((a) => a.id === m.agentId);
      for (const sid of ag?.skills ?? []) teamSkillIds.add(sid);
    }
    const teamRoleSkills = withKnowledge.filter((s) => teamSkillIds.has(s.id));
    return teamRoleSkills.length > 0 ? teamRoleSkills : withKnowledge;
  }, [store.skills, store.agents, selectedTeam]);

  useEffect(() => {
    if (roleSkills.length > 0 && !roleSkills.some((s) => s.id === selectedRoleSkillId)) {
      setSelectedRoleSkillId(roleSkills[0]!.id);
    }
  }, [roleSkills, selectedRoleSkillId]);

  const activeRoleSkill: Skill | null = useMemo(
    () => roleSkills.find((s) => s.id === selectedRoleSkillId) ?? roleSkills[0] ?? null,
    [roleSkills, selectedRoleSkillId],
  );

  const handleFetchRoleKnowledge = async (skillId: string, url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setFetchingSiteUrl(trimmed);
    try {
      const res = await store.request<{
        skill: Skill;
        title: string;
        sourceUrl: string;
        excerpt: string;
      }>({
        type: "team.fetchRoleKnowledge",
        skillId,
        url: trimmed,
        teamId: selectedTeam?.id,
      });
      setLastFetchedPreview({ title: res.title, sourceUrl: res.sourceUrl, excerpt: res.excerpt });
      setCustomKnowledgeUrl("");
      store.pushToast("success", `Fetched "${res.title}" into ${res.skill.name}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to fetch site knowledge");
    } finally {
      setFetchingSiteUrl(null);
    }
  };

  const groupedTeams = useMemo(() => {
    return TEAM_CATEGORIES.map((cat) => {
      const teams = store.teams.filter((t) => {
        if (t.category) return t.category === cat.label;
        if (cat.id === "software-engineering") return t.domain === "software-engineering";
        if (cat.id === "data-analysis") return t.domain === "data-analysis";
        if (cat.id === "accounting") return t.domain === "accounting";
        if (cat.id === "graphic-design") return t.domain === "graphic-design";
        return t.domain === "custom";
      });
      return { category: cat, teams };
    }).filter((g) => g.teams.length > 0);
  }, [store.teams]);

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0 overflow-hidden">
      {!enteredTeamId || !selectedTeam ? (
        /* LEVEL 1: TEAMS & CATEGORIES HUB — Click any category or team to move inside its sections */
        <div className="flex-1 min-w-0 overflow-y-auto px-5 lg:px-8 py-6 space-y-6">
          <SectionHeader
            icon="teams"
            title="Agent Teams"
            subtitle={`${groupedTeams.length} team categories · ${store.teams.length} specialized multi-agent crews`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void store.request({ type: "team.seedBuiltins" })}
                >
                  Sync All Role Teams &amp; Skills
                </Button>
                <Button size="sm" variant="primary" onClick={() => setNewTeamOpen(true)}>
                  + Create Team
                </Button>
              </div>
            }
          />

          {groupedTeams.length === 0 ? (
            <EmptyState
              icon={<SubSectionIcon name="teams" size="md" active />}
              title="No agent teams yet"
              body="Create a custom team or provision the prebuilt Engineering, Data Analysis, Accounting, and Graphic Design crews."
              action={
                <Button variant="primary" onClick={() => void store.request({ type: "team.seedBuiltins" })}>
                  Provision Prebuilt Teams
                </Button>
              }
            />
          ) : (
            <div className="space-y-6">
              {groupedTeams.map(({ category, teams }) => {
                const catCollapsed = Boolean(collapsedCategories[category.id]);
                return (
                  <div key={category.id} className="space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--line-subtle)] pb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          aria-label={`Collapse ${category.label}`}
                          onClick={() =>
                            setCollapsedCategories((prev) => ({ ...prev, [category.id]: !prev[category.id] }))
                          }
                          className="p-1 rounded-lg hover:bg-[var(--chip-hover)] text-ink-400 hover:text-ink-100"
                        >
                          {catCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (teams[0]) enterTeam(teams[0].id);
                          }}
                          className="text-left group flex items-center gap-2 min-w-0"
                        >
                          <span className="text-sm font-semibold uppercase tracking-wider text-ink-200 group-hover:text-ink-100 transition-colors">
                            {category.label}
                          </span>
                          <Badge tone="neutral">{teams.length}</Badge>
                        </button>
                      </div>
                      {teams[0] && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => enterTeam(teams[0]!.id)}
                        >
                          Open {category.label} <ChevronRight size={13} />
                        </Button>
                      )}
                    </div>

                    {!catCollapsed && (
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                        {teams.map((team) => {
                          const latestRun = store.teamRuns
                            .filter((r) => r.teamId === team.id)
                            .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
                          const isRunning = latestRun?.status === "running";
                          const domainInfo = DOMAIN_META[team.domain] ?? DOMAIN_META.custom;
                          return (
                            <Card
                              key={team.id}
                              className="p-5 space-y-4 hover:border-[var(--color-accent)]/60 transition-all"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <button
                                  type="button"
                                  onClick={() => enterTeam(team.id)}
                                  className="flex items-start gap-3 min-w-0 text-left flex-1 group"
                                >
                                  <SubSectionIcon name={domainInfo.icon} size="md" active />
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h3 className="text-base font-semibold text-ink-100 group-hover:text-[var(--color-accent-soft)] transition-colors">
                                        {team.name}
                                      </h3>
                                      {isRunning && (
                                        <Badge tone="yellow">
                                          <Spinner className="h-2.5 w-2.5" /> R{latestRun.currentRound}
                                        </Badge>
                                      )}
                                      {latestRun?.qualityScore !== undefined && (
                                        <Badge tone={latestRun.status === "passed" ? "green" : "neutral"}>
                                          {latestRun.qualityScore}%
                                        </Badge>
                                      )}
                                    </div>
                                    <p className="text-xs text-ink-400 line-clamp-2 leading-relaxed">
                                      {team.description}
                                    </p>
                                  </div>
                                </button>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  className="shrink-0"
                                  onClick={() => enterTeam(team.id)}
                                >
                                  Open Team <ChevronRight size={13} />
                                </Button>
                              </div>

                              {/* Clickable Section Shortcuts to move straight into any Team section */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                  { id: "loop" as const, label: "Whole Team · Huddle & Loop", icon: "loop" as const },
                                  { id: "members" as const, label: `Members (${team.members.length})`, icon: "teammates" as const },
                                  { id: "roles" as const, label: "Roles & SKILL.md", icon: "skills-mcp" as const },
                                  { id: "principles" as const, label: "AI Principles", icon: "principles" as const },
                                  { id: "online" as const, label: "Online Skills & MCP", icon: "online" as const },
                                ].map((sec) => (
                                  <button
                                    key={sec.id}
                                    type="button"
                                    onClick={() => enterTeam(team.id, sec.id)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-ink-300 hover:text-ink-100 hover:border-[var(--color-accent)]/50 transition-colors"
                                  >
                                    <SubSectionIcon name={sec.icon} size="xs" />
                                    <span>{sec.label}</span>
                                  </button>
                                ))}
                              </div>

                              {/* Interconnected Team Members preview — click any member to jump straight into 1-on-1 */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line-subtle)]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {team.members.slice(0, 6).map((m) => {
                                    const ag = store.agents.find((a) => a.id === m.agentId);
                                    if (!ag) return null;
                                    return (
                                      <button
                                        key={ag.id}
                                        type="button"
                                        onClick={() => enterTeam(team.id, "loop", ag.id)}
                                        title={`Open ${ag.name} 1-on-1`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--chip-bg)]/70 hover:bg-[var(--chip-hover)] text-[11px] text-ink-300 hover:text-ink-100 border border-[var(--line-subtle)]/70 transition-colors"
                                      >
                                        <Avatar value={ag.avatar} size={16} color={ag.color} interactive={false} />
                                        <span>{ag.name}</span>
                                      </button>
                                    );
                                  })}
                                  {team.members.length > 6 && (
                                    <button
                                      type="button"
                                      onClick={() => enterTeam(team.id, "members")}
                                      className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-ink-300 hover:text-ink-100 font-medium"
                                    >
                                      +{team.members.length - 6} more
                                    </button>
                                  )}
                                </div>
                                <span className="text-[11px] text-ink-400 shrink-0">
                                  {team.members.length} interconnected agents
                                </span>
                              </div>
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* LEVEL 2: INSIDE SELECTED TEAM — Team Sections Sidebar + Full-Stage Interactive Workspace */
        <>
          <aside className="lg:w-[270px] xl:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--line-subtle)] flex flex-col min-h-0 bg-[var(--panel-surface)]/45">
            <div className="p-3.5 border-b border-[var(--line-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Button size="sm" variant="ghost" onClick={exitTeam}>
                  <ArrowLeft size={13} /> All Teams
                </Button>
                <Select
                  aria-label="Switch team"
                  value={selectedTeam.id}
                  onChange={(e) => enterTeam(e.target.value, tab)}
                  className="h-7 text-[11px] max-w-[140px]"
                >
                  {store.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-center gap-2.5 min-w-0">
                <SubSectionIcon
                  name={(DOMAIN_META[selectedTeam.domain] ?? DOMAIN_META.custom).icon}
                  size="md"
                  active
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink-100 truncate">{selectedTeam.name}</div>
                  <div className="text-[11px] text-ink-400 truncate">
                    {selectedTeam.category || DOMAIN_META[selectedTeam.domain]?.label} · {selectedTeam.members.length} agents
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Team Sections Navigation */}
              <div className="space-y-1">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                  Team Sections
                </div>
                {[
                  { id: "loop" as const, label: "Whole Team · Huddle & Loop", icon: "loop" as const },
                  { id: "members" as const, label: `Members (${selectedTeam.members.length})`, icon: "teammates" as const },
                  { id: "roles" as const, label: `Roles & Knowledge (${roleSkills.length})`, icon: "skills-mcp" as const },
                  { id: "principles" as const, label: "AI Principles & Harness", icon: "principles" as const },
                  { id: "online" as const, label: "Online Skills & MCP Hub", icon: "online" as const },
                ].map((sec) => {
                  const isActiveSection = !focusedMemberId && tab === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        setFocusedMemberId(null);
                        setTab(sec.id);
                      }}
                      className={cx(
                        "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-all text-left",
                        isActiveSection
                          ? "bevel-card text-ink-100 ring-1 ring-[var(--color-accent)]/40"
                          : "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                      )}
                    >
                      <SubSectionIcon name={sec.icon} size="xs" active={isActiveSection} />
                      <span className="truncate">{sec.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Interconnected Members (Open One-by-One) */}
              <div className="space-y-1 border-t border-[var(--line-subtle)] pt-3">
                <div className="px-2 pb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                  <span>Members · 1-by-1</span>
                  <span>{selectedTeam.members.length}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedMemberId(null);
                    setTab("loop");
                  }}
                  className={cx(
                    "w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all text-left",
                    !focusedMemberId && tab === "loop"
                      ? "bg-[var(--color-accent)]/15 text-ink-100 border border-[var(--color-accent)]/40"
                      : "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                  )}
                >
                  <Users size={14} className="text-[var(--color-accent-soft)] shrink-0" />
                  <span className="truncate">Whole Team ({selectedTeam.members.length})</span>
                </button>
                {selectedTeam.members.map((m) => {
                  const ag = store.agents.find((a) => a.id === m.agentId);
                  if (!ag) return null;
                  const isFocused = focusedMemberId === ag.id;
                  return (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => void handleOpenMember(ag.id)}
                      className={cx(
                        "w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-all text-left",
                        isFocused
                          ? "bevel-card text-ink-100 font-semibold ring-1 ring-[var(--color-accent)]/40"
                          : "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Avatar value={ag.avatar} size={20} color={ag.color} status={ag.status} interactive={false} />
                        <span className="truncate">{ag.name}</span>
                      </span>
                      <span className="text-[9.5px] uppercase text-ink-500 shrink-0">
                        {m.teamRole === "reviewer" ? "gate" : m.teamRole.slice(0, 4)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3 border-t border-[var(--line-subtle)] flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-center text-xs"
                onClick={() => void store.request({ type: "team.seedBuiltins" })}
              >
                Sync All Role Teams &amp; Skills
              </Button>
            </div>
          </aside>

          {/* Right Stage Inside Selected Team */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto px-5 lg:px-7 py-5 space-y-5">
              {/* Header */}
              <SectionHeader
                icon="teams"
                title={selectedTeam.name}
                subtitle={selectedTeam.description}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={exitTeam}>
                      <ArrowLeft size={13} /> All Teams
                    </Button>
                    <Badge tone={DOMAIN_META[selectedTeam.domain]?.badge ?? "neutral"}>
                      {selectedTeam.category || DOMAIN_META[selectedTeam.domain]?.label || "Custom Teams"}
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        store.setView({ kind: "chat", conversationId: selectedTeam.conversationId })
                      }
                    >
                      Open in Chat
                    </Button>
                    {!selectedTeam.builtin && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          void store.request({ type: "team.delete", id: selectedTeam.id });
                          exitTeam();
                        }}
                      >
                        Delete Team
                      </Button>
                    )}
                  </div>
                }
              />

              {/* Team Scope Strip: Whole Team OR Individual Member (one-by-one) */}
              <Card className="p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-ink-200">
                  <Network size={14} className="text-[var(--color-accent-soft)] shrink-0" />
                  <span>
                    {selectedTeam.members.length} Interconnected Team Agents — open the{" "}
                    <strong className="text-ink-100">Whole Team</strong> or any member{" "}
                    <strong className="text-ink-100">one by one</strong>
                  </span>
                </div>
                {focusedMember && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setFocusedMemberId(null)}
                    >
                      <ArrowLeft size={12} /> Whole Team
                    </Button>
                    {selectedTeam.members.length > 1 && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Previous team member"
                          onClick={() => {
                            const idx = selectedTeam.members.findIndex((m) => m.agentId === focusedMember.agentId);
                            const prev = selectedTeam.members[(idx - 1 + selectedTeam.members.length) % selectedTeam.members.length]!;
                            void handleOpenMember(prev.agentId);
                          }}
                        >
                          <ChevronLeft size={13} /> Prev
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Next team member"
                          onClick={() => {
                            const idx = selectedTeam.members.findIndex((m) => m.agentId === focusedMember.agentId);
                            const next = selectedTeam.members[(idx + 1) % selectedTeam.members.length]!;
                            void handleOpenMember(next.agentId);
                          }}
                        >
                          Next <ChevronRight size={13} />
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFocusedMemberId(null)}
                  className={cx(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all",
                    !focusedMemberId
                      ? "bevel-card border-[var(--color-accent)] text-ink-100 ring-1 ring-[var(--color-accent)]/35"
                      : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-300 hover:text-ink-100",
                  )}
                >
                  <Users size={13} />
                  <span>Whole Team ({selectedTeam.members.length})</span>
                </button>
                {selectedTeam.members.map((m) => {
                  const ag = store.agents.find((a) => a.id === m.agentId);
                  if (!ag) return null;
                  const isFocused = focusedMemberId === ag.id;
                  return (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => void handleOpenMember(ag.id)}
                      className={cx(
                        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs border transition-all",
                        isFocused
                          ? "bevel-card border-[var(--color-accent)] text-ink-100 font-semibold ring-1 ring-[var(--color-accent)]/35"
                          : "bg-[var(--chip-bg)]/70 border-[var(--line-subtle)] text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                      )}
                    >
                      <Avatar value={ag.avatar} size={18} color={ag.color} status={ag.status} interactive={false} />
                      <span className="truncate max-w-[130px]">{ag.name}</span>
                      <span className="text-[10px] text-ink-500 uppercase">{m.teamRole === "reviewer" ? "gate" : m.teamRole.slice(0, 4)}</span>
                    </button>
                  );
                })}
              </div>
            </Card>

            {focusedMember && focusedAgent ? (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                {/* Left: 1-on-1 Direct Member Workspace & Chat */}
                <Card className="xl:col-span-8 p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line-subtle)] pb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar value={focusedAgent.avatar} size={46} color={focusedAgent.color} status={focusedAgent.status} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-semibold text-ink-100">{focusedAgent.name}</span>
                          <Badge tone={ROLE_META[focusedMember.teamRole].tone}>
                            {ROLE_META[focusedMember.teamRole].label}
                          </Badge>
                          <Badge tone="green">Interconnected · {selectedTeam.members.length - 1} peers</Badge>
                        </div>
                        <div className="text-xs text-ink-400">{focusedAgent.role} · {focusedAgent.provider}/{focusedAgent.model}</div>
                        <p className="text-xs text-ink-300 mt-1">{focusedMember.responsibility}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const rs = focusedAgent.skills
                          .map((sid) => store.skills.find((s) => s.id === sid))
                          .find((s) => Boolean(s?.roleSlug));
                        if (!rs) return null;
                        return (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setFocusedMemberId(null);
                              setSelectedRoleSkillId(rs.id);
                              setTab("roles");
                            }}
                          >
                            <FileText size={13} /> SKILL.md
                          </Button>
                        );
                      })()}
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={launchingHuddle}
                        onClick={() => {
                          const lastMsg = [...memberMessages].reverse().find((m) => m.text.trim())?.text;
                          const promptProblem =
                            memberChatInput.trim() ||
                            (lastMsg ? lastMsg.slice(0, 180) : "") ||
                            `Coordinate across ${selectedTeam.name} with @${focusedAgent.name} to diagnose & fix our active blocker.`;
                          void handleStartHuddle(promptProblem, { triggerAgentId: focusedAgent.id });
                        }}
                      >
                        <Users size={13} /> Gather Whole Team to Solve
                      </Button>
                    </div>
                  </div>

                  {/* 1-on-1 Thread */}
                  <div className="min-h-[260px] max-h-[420px] overflow-y-auto space-y-2.5 pr-1">
                    {openingMemberChat ? (
                      <div className="py-12 flex items-center justify-center gap-2 text-xs text-ink-400">
                        <Spinner /> Opening 1-on-1 channel with {focusedAgent.name}...
                      </div>
                    ) : memberMessages.length === 0 ? (
                      <div className="py-10 text-center space-y-2">
                        <div className="text-sm font-medium text-ink-200">Direct 1-on-1 with {focusedAgent.name}</div>
                        <p className="text-xs text-ink-400 max-w-md mx-auto">
                          Work directly with {focusedAgent.name} on {focusedAgent.role.toLowerCase()} tasks. If a cross-domain problem comes up, click{" "}
                          <strong className="text-ink-200">Gather Whole Team to Solve</strong> to bring all {selectedTeam.members.length} interconnected teammates together.
                        </p>
                      </div>
                    ) : (
                      memberMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={cx(
                            "p-3 rounded-2xl border text-xs space-y-1.5",
                            msg.role === "user"
                              ? "bg-[var(--color-accent)]/12 border-[var(--color-accent)]/35 ml-8"
                              : "bg-[var(--panel-surface)]/80 border-[var(--line-subtle)] mr-6",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink-100">{msg.authorName}</span>
                            <div className="flex items-center gap-2">
                              {msg.text.trim() && (
                                <button
                                  type="button"
                                  onClick={() => void handleStartHuddle(msg.text, { triggerAgentId: focusedAgent.id })}
                                  className="text-[10.5px] text-[var(--color-accent-soft)] hover:underline"
                                >
                                  Escalate to Team Huddle
                                </button>
                              )}
                              <span className="text-[10px] text-ink-500">{timeAgo(msg.createdAt)}</span>
                            </div>
                          </div>
                          <div className="text-ink-200 whitespace-pre-wrap leading-relaxed break-words">
                            {msg.text || "(working...)"}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={(e) => void handleSendMemberChat(e)} className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={memberChatInput}
                      onChange={(e) => setMemberChatInput(e.target.value)}
                      placeholder={`Message @${focusedAgent.name} 1-on-1...`}
                      className="flex-1"
                    />
                    <Button type="submit" variant="primary" disabled={!memberChatInput.trim()}>
                      <MessageSquare size={13} /> Send 1-on-1
                    </Button>
                  </form>
                </Card>

                {/* Right: Interconnected Peers & Member Capabilities */}
                <div className="xl:col-span-4 space-y-4">
                  <Card className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-ink-300 flex items-center gap-1.5">
                        <Network size={13} className="text-[var(--color-accent-soft)]" />
                        <span>Interconnected Peers ({selectedTeam.members.length - 1})</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-ink-400 leading-relaxed">
                      {focusedAgent.name} coordinates directly with every peer below. Click any teammate to switch 1-on-1, or gather everyone when a problem arises.
                    </p>
                    <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                      {selectedTeam.members
                        .filter((m) => m.agentId !== focusedAgent.id)
                        .map((peer) => {
                          const peerAg = store.agents.find((a) => a.id === peer.agentId);
                          if (!peerAg) return null;
                          return (
                            <button
                              key={peerAg.id}
                              type="button"
                              onClick={() => void handleOpenMember(peerAg.id)}
                              className="w-full flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--chip-bg)]/60 hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-left transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar value={peerAg.avatar} size={24} color={peerAg.color} status={peerAg.status} interactive={false} />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-ink-100 truncate">@{peerAg.name}</div>
                                  <div className="text-[10.5px] text-ink-400 truncate">{peerAg.role}</div>
                                </div>
                              </div>
                              <Badge tone={ROLE_META[peer.teamRole].tone}>{ROLE_META[peer.teamRole].label}</Badge>
                            </button>
                          );
                        })}
                    </div>
                  </Card>

                  <Card className="p-4 space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-ink-300">
                      Equipped Skills &amp; Connectors
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {focusedAgent.skills.map((sid) => {
                        const sk = store.skills.find((s) => s.id === sid);
                        if (!sk) return null;
                        return <Badge key={sid} tone={sk.roleSlug ? "blue" : "neutral"}>{sk.name}</Badge>;
                      })}
                    </div>
                    {focusedMember.connectors.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {focusedMember.connectors.map((slug) => (
                          <span
                            key={slug}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-[11px] text-ink-200"
                          >
                            <ComposioBrandLogo slug={slug} size={14} />
                            {slug}
                          </span>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              </div>
            ) : (
              <>
                {/* Sub-Tabs */}
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line-subtle)] pb-3">
                  {[
                    { id: "loop" as const, label: "Channel & Quality Loop", icon: "loop" as const },
                    { id: "members" as const, label: `Members (${selectedTeam.members.length})`, icon: "teammates" as const },
                    { id: "roles" as const, label: `Roles & Knowledge (${roleSkills.length})`, icon: "skills-mcp" as const },
                    { id: "principles" as const, label: "AI Principles & Harness", icon: "principles" as const },
                    { id: "online" as const, label: "Online Skills & MCP Hub", icon: "online" as const },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                  className={cx(
                    "inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                    tab === item.id
                      ? "bevel-card text-ink-100 ring-1 ring-[var(--color-accent)]/40"
                      : "text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-bg)]",
                  )}
                >
                  <SubSectionIcon name={item.icon} size="xs" active={tab === item.id} />
                  {item.label}
                </button>
              ))}
            </div>

            {/* TAB 1: Channel & Quality Loop */}
            {tab === "loop" && (
              <div className="space-y-4">
                {/* Interconnected Team Problem-Solving Huddle */}
                <Card className="p-4 space-y-3 border-[var(--color-accent)]/25">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Network size={16} className="text-[var(--color-accent-soft)] shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-ink-100">
                          Interconnected Problem-Solving Huddle
                        </div>
                        <div className="text-[11px] text-ink-400">
                          Raise any bug, blocker, or cross-domain issue — teammates inspect together, cross-reference by @Name, and agree on a solution.
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setHuddleMode("relevant")}
                        className={cx(
                          "px-2.5 py-1 rounded-full text-[11px] font-medium border",
                          huddleMode === "relevant"
                            ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                            : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400",
                        )}
                      >
                        Relevant Specialists
                      </button>
                      <button
                        type="button"
                        onClick={() => setHuddleMode("all")}
                        className={cx(
                          "px-2.5 py-1 rounded-full text-[11px] font-medium border",
                          huddleMode === "all"
                            ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                            : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400",
                        )}
                      >
                        All {selectedTeam.members.length} Agents
                      </button>
                    </div>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleStartHuddle();
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <Input
                      value={huddleProblem}
                      onChange={(e) => setHuddleProblem(e.target.value)}
                      placeholder={`Describe a problem for ${selectedTeam.name} to gather and solve together...`}
                      className="flex-1"
                    />
                    <Button type="submit" variant="primary" disabled={launchingHuddle || !huddleProblem.trim()}>
                      {launchingHuddle ? <Spinner /> : <><Users size={13} /> Gather Team &amp; Solve</>}
                    </Button>
                  </form>
                </Card>

                {/* Quality Loop Goal Launcher */}
                <Card className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <SubSectionIcon name="harness" size="sm" active />
                      <div>
                        <div className="text-sm font-semibold text-ink-100">
                          Orchestrate → Create → Trial & Error → Validate → Recheck
                        </div>
                        <div className="text-[11px] text-ink-400">
                          Independent evaluator loop ({selectedTeam.principles.loopMode} · Pass Gate ≥ {selectedTeam.principles.qualityThreshold}%)
                        </div>
                      </div>
                    </div>
                    {activeRun?.status === "running" && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void store.request({ type: "team.cancelRun", runId: activeRun.id })}
                      >
                        Stop Loop
                      </Button>
                    )}
                  </div>

                  <form onSubmit={(e) => void handleLaunchLoop(e)} className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      placeholder={`Give ${selectedTeam.name} an end-to-end objective...`}
                      className="flex-1"
                    />
                    <Select
                      aria-label="Max rounds"
                      value={maxRounds}
                      onChange={(e) => setMaxRounds(Number(e.target.value))}
                      className="sm:w-32"
                    >
                      <option value={2}>2 rounds</option>
                      <option value={3}>3 rounds</option>
                      <option value={4}>4 rounds</option>
                      <option value={5}>5 rounds</option>
                    </Select>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={launchingLoop || !goalInput.trim() || activeRun?.status === "running"}
                    >
                      {launchingLoop ? <Spinner /> : "Launch Quality Loop"}
                    </Button>
                  </form>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-ink-400 mr-1">Try sample:</span>
                    {(DOMAIN_META[selectedTeam.domain]?.sampleGoals ?? []).map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setGoalInput(sample)}
                        className="text-[11px] px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-ink-300 hover:text-ink-100 border border-[var(--line-subtle)] truncate max-w-full sm:max-w-md"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </Card>

                {/* Active / Latest Loop Status */}
                {activeRun && (
                  <Card className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink-100 truncate">
                          Latest Loop: {activeRun.goal}
                        </div>
                        <div className="text-[11px] text-ink-400 mt-0.5">
                          Round {activeRun.currentRound} of {activeRun.maxRounds} · Phase: {activeRun.currentPhase}
                          {activeRun.finalReport ? ` · ${activeRun.finalReport}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {activeRun.qualityScore !== undefined && (
                          <Badge tone={activeRun.qualityScore >= selectedTeam.principles.qualityThreshold ? "green" : "yellow"}>
                            Score {activeRun.qualityScore}/100
                          </Badge>
                        )}
                        <Badge
                          tone={
                            activeRun.status === "passed"
                              ? "green"
                              : activeRun.status === "running"
                                ? "blue"
                                : activeRun.status === "needs-attention"
                                  ? "yellow"
                                  : "red"
                          }
                        >
                          {activeRun.status.toUpperCase()}
                        </Badge>
                      </div>
                    </div>

                    {/* 7-Stage Pipeline Ribbon */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                      {PIPELINE_STAGES.map((stage) => {
                        const hit =
                          activeRun.currentPhase === stage.id ||
                          activeRun.entries.some((e) => e.phase === stage.id);
                        const activeNow = activeRun.status === "running" && activeRun.currentPhase === stage.id;
                        return (
                          <div
                            key={stage.id}
                            className={cx(
                              "px-2 py-1.5 rounded-xl text-[11px] font-medium border text-center truncate",
                              activeNow
                                ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                                : hit
                                  ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
                                  : "bg-[var(--chip-bg)]/40 border-[var(--line-subtle)] text-ink-500",
                            )}
                          >
                            {stage.label}
                          </div>
                        );
                      })}
                    </div>

                    {activeRun.lessonsLearned.length > 0 && (
                      <div className="rounded-xl bg-[var(--chip-bg)]/60 border border-[var(--line-subtle)] p-2.5 space-y-1">
                        <div className="text-[11px] font-semibold text-amber-300">Trial & Error Lessons Learned</div>
                        {activeRun.lessonsLearned.map((lesson, idx) => (
                          <div key={idx} className="text-xs text-ink-300">
                            • {lesson}
                          </div>
                        ))}
                      </div>
                    )}

                    {activeRun.entries.length > 0 && (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {activeRun.entries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-start justify-between gap-2 text-xs px-2.5 py-1.5 rounded-xl bg-[var(--chip-bg)]/40 border border-[var(--line-subtle)]"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-ink-100">R{entry.round} · {entry.agentName}</span>
                              <span className="text-ink-400"> [{entry.phase}]</span>
                              <div className="text-ink-300 truncate">{entry.summary}</div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {entry.score !== undefined && <Badge tone="neutral">{entry.score}%</Badge>}
                              {entry.verdict && (
                                <Badge tone={entry.verdict === "pass" ? "green" : entry.verdict === "warn" ? "yellow" : "red"}>
                                  {entry.verdict}
                                </Badge>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                )}

                {/* Team Interactive Group Channel */}
                <Card className="p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line-subtle)] pb-2.5">
                    <div className="text-sm font-semibold text-ink-100">Team Interaction Channel</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setChatInput((prev) => `${prev ? prev + " " : ""}@all `)}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-ink-200 hover:bg-[var(--color-accent)]/25"
                      >
                        @all
                      </button>
                      {selectedTeam.members.map((m) => {
                        const ag = store.agents.find((a) => a.id === m.agentId);
                        if (!ag) return null;
                        return (
                          <button
                            key={m.agentId}
                            type="button"
                            onClick={() => setChatInput((prev) => `${prev ? prev + " " : ""}@${ag.name} `)}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-ink-300 hover:text-ink-100"
                          >
                            @{ag.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="max-h-[340px] min-h-[180px] overflow-y-auto space-y-2.5 pr-1">
                    {channelMessages.length === 0 ? (
                      <div className="text-xs text-ink-400 py-8 text-center">
                        Send a prompt with <code className="text-ink-200">@AgentName</code>, <code className="text-ink-200">@all</code>, or launch a full Quality Loop above to watch your specialists collaborate.
                      </div>
                    ) : (
                      channelMessages.map((msg) => {
                        const ag = msg.role === "agent" ? store.agents.find((a) => a.id === msg.authorId) : undefined;
                        const memberMeta = selectedTeam.members.find((m) => m.agentId === msg.authorId);
                        return (
                          <div
                            key={msg.id}
                            className={cx(
                              "p-3 rounded-2xl border text-xs space-y-1.5",
                              msg.role === "user"
                                ? "bg-[var(--color-accent)]/12 border-[var(--color-accent)]/35 ml-8"
                                : msg.role === "system"
                                  ? "bg-[var(--chip-bg)]/60 border-[var(--line-subtle)]"
                                  : "bg-[var(--panel-surface)]/80 border-[var(--line-subtle)] mr-6",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {ag && (
                                  <Avatar value={ag.avatar} size={22} color={ag.color} status={ag.status} interactive={false} />
                                )}
                                <span className="font-semibold text-ink-100 truncate">{msg.authorName}</span>
                                {memberMeta && (
                                  <Badge tone={ROLE_META[memberMeta.teamRole].tone}>
                                    {ROLE_META[memberMeta.teamRole].label}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {msg.text.trim() && msg.role !== "system" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleStartHuddle(msg.text, {
                                        triggerAgentId: msg.role === "agent" ? msg.authorId : undefined,
                                      })
                                    }
                                    className="text-[10.5px] text-[var(--color-accent-soft)] hover:underline"
                                  >
                                    Gather Team
                                  </button>
                                )}
                                <span className="text-[10px] text-ink-500">{timeAgo(msg.createdAt)}</span>
                              </div>
                            </div>
                            <div className="text-ink-200 whitespace-pre-wrap leading-relaxed break-words">
                              {msg.text || "(working...)"}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form onSubmit={(e) => void handleSendTeamChat(e)} className="flex gap-2">
                    <Input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Message team (defaults to Orchestrator, or use @AgentName / @all)..."
                      className="flex-1"
                    />
                    <Button type="submit" variant="secondary" disabled={!chatInput.trim()}>
                      Send
                    </Button>
                  </form>
                </Card>
              </div>
            )}

            {/* TAB 2: Members & Connectors */}
            {tab === "members" && (
              <div className="space-y-4">
                <Card className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-ink-100">Add Existing or New Specialist Agent</div>
                    <Button size="sm" variant="primary" className="shrink-0 whitespace-nowrap" onClick={() => setNewSpecOpen(true)}>
                      + Create &amp; Add Specialist
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <Select
                      aria-label="Select existing agent"
                      value={addExistingId}
                      onChange={(e) => setAddExistingId(e.target.value)}
                      className="w-full"
                      disabled={availableNonMembers.length === 0}
                    >
                      {availableNonMembers.length === 0 ? (
                        <option value="">All crew agents already in team</option>
                      ) : (
                        availableNonMembers.map((ag) => (
                          <option key={ag.id} value={ag.id}>
                            {ag.name} — {ag.role}
                          </option>
                        ))
                      )}
                    </Select>
                    <Select
                      aria-label="Team role"
                      value={addRole}
                      onChange={(e) => setAddRole(e.target.value as TeamMemberRole)}
                      className="w-full"
                    >
                      <option value="orchestrator">Orchestrator</option>
                      <option value="builder">Builder</option>
                      <option value="validator">Validator</option>
                      <option value="reviewer">Quality Gate</option>
                      <option value="specialist">Specialist</option>
                    </Select>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={addResp}
                      onChange={(e) => setAddResp(e.target.value)}
                      placeholder="Responsibility inside this team..."
                      className="flex-1"
                    />
                    <Button
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap"
                      disabled={!addExistingId}
                      onClick={() => void handleAddMember()}
                    >
                      + Add to Team
                    </Button>
                  </div>
                </Card>

                {/* Role Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `All (${selectedTeam.members.length})` },
                      { id: "orchestrator", label: "Orchestrators" },
                      { id: "builder", label: "Builders" },
                      { id: "specialist", label: "Specialists" },
                      { id: "validator", label: "Validators" },
                      { id: "reviewer", label: "Quality Gate" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMemberRoleFilter(f.id)}
                      className={cx(
                        "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors",
                        memberRoleFilter === f.id
                          ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                          : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-100",
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3.5">
                  {selectedTeam.members
                    .filter((m) => memberRoleFilter === "all" || m.teamRole === memberRoleFilter)
                    .map((member) => {
                    const ag = store.agents.find((a) => a.id === member.agentId);
                    if (!ag) return null;
                    const roleInfo = ROLE_META[member.teamRole];
                    const roleSkill = ag.skills
                      .map((sid) => store.skills.find((s) => s.id === sid))
                      .find((s) => Boolean(s?.roleSlug));
                    return (
                      <Card key={member.agentId} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar value={ag.avatar} size={44} color={ag.color} status={ag.status} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-ink-100 truncate">{ag.name}</span>
                                <Badge tone={roleInfo.tone}>{roleInfo.label}</Badge>
                              </div>
                              <div className="text-xs text-ink-400 truncate">{ag.role}</div>
                              <div className="text-[11px] text-ink-500 truncate">
                                {ag.provider} · {ag.model}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => void handleOpenMember(ag.id)}
                            >
                              Open 1-on-1
                            </Button>
                            {roleSkill && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setSelectedRoleSkillId(roleSkill.id);
                                  setTab("roles");
                                }}
                              >
                                SKILL.md
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void store.request({
                                  type: "team.removeMember",
                                  teamId: selectedTeam.id,
                                  agentId: member.agentId,
                                })
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        </div>

                        <p className="text-xs text-ink-300 leading-relaxed">{member.responsibility}</p>

                        {/* Role switcher */}
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-ink-400">Team role:</span>
                          <Select
                            aria-label={`Role for ${ag.name}`}
                            value={member.teamRole}
                            onChange={(e) => {
                              const nextRole = e.target.value as TeamMemberRole;
                              void store.request({
                                type: "team.addMember",
                                teamId: selectedTeam.id,
                                agentId: ag.id,
                                teamRole: nextRole,
                                responsibility: member.responsibility,
                                connectors: member.connectors,
                                focusSkillIds: member.focusSkillIds,
                              });
                            }}
                            className="h-7 text-xs"
                          >
                            <option value="orchestrator">Orchestrator</option>
                            <option value="builder">Builder</option>
                            <option value="validator">Validator</option>
                            <option value="reviewer">Quality Gate</option>
                            <option value="specialist">Specialist</option>
                          </Select>
                        </div>

                        {/* Connectors */}
                        {member.connectors.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-ink-400 mr-1">Connectors:</span>
                            {member.connectors.map((slug) => (
                              <span
                                key={slug}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-[11px] text-ink-200"
                              >
                                <ComposioBrandLogo slug={slug} size={15} />
                                {slug}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Skills */}
                        <div className="flex flex-wrap gap-1.5">
                          {ag.skills.map((sid: string) => {
                            const sk = store.skills.find((s) => s.id === sid);
                            if (!sk) return null;
                            return (
                              <Badge key={sid} tone={sk.tags?.includes("ai-principles") ? "purple" : "neutral"}>
                                {sk.name}
                              </Badge>
                            );
                          })}
                        </div>

                        {/* MCP Servers */}
                        {ag.mcpServers.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {ag.mcpServers.map((mid: string) => {
                              const srv = store.mcpServers.find((m) => m.id === mid);
                              if (!srv) return null;
                              return (
                                <Badge key={mid} tone={srv.enabled ? "green" : "neutral"}>
                                  MCP: {srv.name}
                                </Badge>
                              );
                            })}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2B: Roles & Knowledge Base */}
            {tab === "roles" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                  {/* Role Selector Grid */}
                  <div className="xl:col-span-5 space-y-2">
                    <Card className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <SubSectionIcon name="skills-mcp" size="sm" active />
                          <div>
                            <div className="text-sm font-semibold text-ink-100">
                              Specialized Role <code className="text-xs font-mono">SKILL.md</code> Specs
                            </div>
                            <div className="text-[11px] text-ink-400">
                              {roleSkills.length} structured role profiles · synced into agent workspaces
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 max-h-[540px] overflow-y-auto pr-1">
                        {roleSkills.map((sk) => {
                          const isActive = activeRoleSkill?.id === sk.id;
                          const def = roleCatalog?.roles.find((r) => r.skillId === sk.id);
                          const ownerAgent = def ? store.agents.find((a) => a.id === def.agentId) : undefined;
                          return (
                            <button
                              key={sk.id}
                              type="button"
                              onClick={() => setSelectedRoleSkillId(sk.id)}
                              className={cx(
                                "w-full text-left p-2.5 rounded-2xl border transition-all flex items-start justify-between gap-2",
                                isActive
                                  ? "bevel-card border-[var(--color-accent)]/60 ring-1 ring-[var(--color-accent)]/30"
                                  : "border-[var(--line-subtle)]/70 hover:bg-[var(--chip-bg)]/60",
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {ownerAgent ? (
                                  <Avatar value={ownerAgent.avatar} size={28} color={ownerAgent.color} interactive={false} />
                                ) : (
                                  <SubSectionIcon name="code" size="sm" active={isActive} />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-ink-100 truncate">
                                    {def?.roleTitle ?? sk.name}
                                  </div>
                                  <div className="text-[10.5px] text-ink-400 truncate font-mono">
                                    ./skill-files/{sk.roleSlug || sk.id}/SKILL.md
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {sk.knowledgeSites && sk.knowledgeSites.length > 0 && (
                                  <Badge tone="blue">{sk.knowledgeSites.length} sites</Badge>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </Card>
                  </div>

                  {/* Active Role SKILL.md + Live Knowledge Fetcher */}
                  <div className="xl:col-span-7 space-y-4">
                    {!activeRoleSkill ? (
                      <Card className="p-6 text-center text-xs text-ink-400">
                        No specialized role skills found for this team yet. Click "Sync All Role Teams & Skills" to provision.
                      </Card>
                    ) : (
                      <>
                        {/* Approved Sites & On-Demand Live Fetcher */}
                        <Card className="p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Globe size={16} className="text-[var(--color-accent-soft)]" />
                              <div>
                                <div className="text-sm font-semibold text-ink-100">
                                  Role Knowledge Base &amp; On-Demand Site Access
                                </div>
                                <div className="text-[11px] text-ink-400">
                                  Agents access these approved sites live via Virtual Browser or fetch Markdown snapshots directly into <code>./skill-files/{activeRoleSkill.roleSlug || activeRoleSkill.id}/</code>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-2.5">
                            {(activeRoleSkill.knowledgeSites ?? []).map((site) => {
                              const fetchTarget = site.rawMarkdownUrl || site.llmsTxtUrl || site.url;
                              const busy = fetchingSiteUrl === fetchTarget || fetchingSiteUrl === site.url;
                              return (
                                <div
                                  key={site.id || site.url}
                                  className="p-3 rounded-2xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/45 flex flex-col justify-between gap-2"
                                >
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="text-xs font-semibold text-ink-100 truncate">{site.title}</span>
                                      <Badge tone="purple">{site.kind}</Badge>
                                    </div>
                                    {site.description && (
                                      <p className="text-[11px] text-ink-300 leading-relaxed">{site.description}</p>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--line-subtle)]/70">
                                    <a
                                      href={site.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] text-[var(--color-accent)] hover:underline truncate"
                                    >
                                      <ExternalLink size={11} className="shrink-0" />
                                      <span className="truncate">{site.url.replace(/^https?:\/\//, "")}</span>
                                    </a>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      className="shrink-0 whitespace-nowrap"
                                      disabled={busy}
                                      onClick={() => void handleFetchRoleKnowledge(activeRoleSkill.id, fetchTarget)}
                                    >
                                      {busy ? <Spinner className="h-3 w-3" /> : site.llmsTxtUrl ? "Fetch llms.txt" : site.rawMarkdownUrl ? "Fetch MD" : "Fetch Live"}
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Custom Approved URL Fetcher */}
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleFetchRoleKnowledge(activeRoleSkill.id, customKnowledgeUrl);
                            }}
                            className="flex flex-col sm:flex-row gap-2 pt-1"
                          >
                            <Input
                              value={customKnowledgeUrl}
                              onChange={(e) => setCustomKnowledgeUrl(e.target.value)}
                              placeholder="Fetch any approved URL (e.g. https://www.w3schools.com/sql/ or https://www.tpointtech.com/...)"
                              className="flex-1 text-xs"
                            />
                            <Button
                              type="submit"
                              variant="primary"
                              size="sm"
                              className="shrink-0 whitespace-nowrap"
                              disabled={!customKnowledgeUrl.trim() || fetchingSiteUrl !== null}
                            >
                              {fetchingSiteUrl === customKnowledgeUrl.trim() ? <Spinner /> : "Fetch & Attach"}
                            </Button>
                          </form>

                          {lastFetchedPreview && (
                            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-300">
                                <span className="inline-flex items-center gap-1.5">
                                  <Sparkles size={12} /> Synced: {lastFetchedPreview.title}
                                </span>
                                <span className="text-[10.5px] font-normal text-emerald-200/80 truncate">
                                  {lastFetchedPreview.sourceUrl}
                                </span>
                              </div>
                              <p className="text-[11px] text-ink-200 leading-relaxed">{lastFetchedPreview.excerpt}...</p>
                            </div>
                          )}

                          {/* Attached Skill Files */}
                          {activeRoleSkill.files && activeRoleSkill.files.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[11px] text-ink-400 mr-1 inline-flex items-center gap-1">
                                <FileText size={11} /> Synced files:
                              </span>
                              {activeRoleSkill.files.map((sf) => (
                                <Badge key={sf.id} tone={sf.name === "SKILL.md" ? "blue" : "green"}>
                                  {sf.name} ({Math.max(1, Math.round(sf.size / 1024))} KB)
                                </Badge>
                              ))}
                            </div>
                          )}
                        </Card>

                        {/* SKILL.md Content Viewer */}
                        <Card className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-semibold text-ink-100">
                              {activeRoleSkill.name} — <code className="text-xs font-mono">SKILL.md</code>
                            </div>
                            <Badge tone="neutral">{activeRoleSkill.category ?? "engineering"}</Badge>
                          </div>
                          <pre className="p-3.5 rounded-2xl bg-black/25 border border-[var(--line-subtle)] text-[11.5px] leading-relaxed text-ink-200 whitespace-pre-wrap font-mono max-h-[380px] overflow-y-auto">
                            {activeRoleSkill.instructions}
                          </pre>
                        </Card>
                      </>
                    )}
                  </div>
                </div>

                {/* Shared Engineering Learning Platforms & GitHub Skill/Prompt Repos */}
                {roleCatalog && (
                  <Card className="p-4 space-y-3">
                    <div className="text-sm font-semibold text-ink-100">
                      Shared Engineering Knowledge Platforms &amp; GitHub Skill Sources
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {[...roleCatalog.githubRepos, ...roleCatalog.sharedPlatforms].map((src) => {
                        const targetUrl = src.rawMarkdownUrl || src.llmsTxtUrl || src.url;
                        const busy = fetchingSiteUrl === targetUrl || fetchingSiteUrl === src.url;
                        return (
                          <div
                            key={src.id || src.url}
                            className="p-2.5 rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/40 flex flex-col justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div className="text-xs font-semibold text-ink-100 truncate">{src.title}</div>
                              {src.description && (
                                <div className="text-[11px] text-ink-400 line-clamp-2">{src.description}</div>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] text-[var(--color-accent)] hover:underline truncate"
                              >
                                {src.url.replace(/^https?:\/\//, "")}
                              </a>
                              {activeRoleSkill && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-2 text-[11px] shrink-0"
                                  disabled={busy}
                                  onClick={() => void handleFetchRoleKnowledge(activeRoleSkill.id, targetUrl)}
                                >
                                  {busy ? "..." : "Fetch"}
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}
              </div>
            )}

            {/* TAB 3: AI Principles & Harness */}
            {tab === "principles" && (
              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
                <Card className="p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <SubSectionIcon name="principles" size="sm" active />
                    <div className="text-sm font-semibold text-ink-100">Context Engineering &amp; Orchestration</div>
                  </div>
                  <div>
                    <label className="block text-xs text-ink-400 mb-1">Context Engineering Strategy (CONTEXT.md &amp; Memory)</label>
                    <Textarea rows={3} value={contextDraft} onChange={(e) => setContextDraft(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-400 mb-1">Orchestrator &amp; Evaluator Policy</label>
                    <Textarea rows={3} value={orchDraft} onChange={(e) => setOrchDraft(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-6">
                      <label className="block text-xs text-ink-400 mb-1">Agent Loop Mode</label>
                      <Select
                        value={loopModeDraft}
                        onChange={(e) => setLoopModeDraft(e.target.value as AgentTeam["principles"]["loopMode"])}
                        className="w-full"
                      >
                        <option value="create-trial-validate-recheck">Create → Trial → Validate → Recheck</option>
                        <option value="evaluator-optimizer">Evaluator-Optimizer</option>
                        <option value="orchestrator-workers">Orchestrator-Workers</option>
                      </Select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs text-ink-400 mb-1">Max Rounds</label>
                      <Input
                        type="number"
                        min={1}
                        max={6}
                        value={roundsDraft}
                        onChange={(e) => setRoundsDraft(Number(e.target.value))}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs text-ink-400 mb-1">Pass Gate (%)</label>
                      <Input
                        type="number"
                        min={50}
                        max={100}
                        value={thresholdDraft}
                        onChange={(e) => setThresholdDraft(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-ink-400">
                      Syncs into member <code>AGENTS.md</code>, <code>CLAUDE.md</code> &amp; <code>GEMINI.md</code>
                    </span>
                    <Button variant="primary" className="shrink-0 whitespace-nowrap" disabled={savingPrinciples} onClick={() => void handleSavePrinciples()}>
                      {savingPrinciples ? "Saving..." : "Save & Sync Workspaces"}
                    </Button>
                  </div>
                </Card>

                <Card className="p-4 space-y-4">
                  <div className="space-y-2">
                    <div className="text-sm font-semibold text-ink-100">Harness Guardrails</div>
                    {rulesDraft.map((rule, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--chip-bg)]/60 text-xs text-ink-200">
                        <span>{rule}</span>
                        <button
                          type="button"
                          onClick={() => setRulesDraft((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-ink-500 hover:text-rose-400"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <Input
                        value={newRuleInput}
                        onChange={(e) => setNewRuleInput(e.target.value)}
                        placeholder="Add deterministic harness rule..."
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (!newRuleInput.trim()) return;
                          setRulesDraft((prev) => [...prev, newRuleInput.trim()]);
                          setNewRuleInput("");
                        }}
                      >
                        Add
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-[var(--line-subtle)]">
                    <div className="text-sm font-semibold text-ink-100">Quality Gate Checklist</div>
                    {checklistDraft.map((item, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--chip-bg)]/60 text-xs text-ink-200">
                        <span>✓ {item}</span>
                        <button
                          type="button"
                          onClick={() => setChecklistDraft((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-ink-500 hover:text-rose-400"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <Input
                        value={newChecklistInput}
                        onChange={(e) => setNewChecklistInput(e.target.value)}
                        placeholder="Add quality gate acceptance check..."
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (!newChecklistInput.trim()) return;
                          setChecklistDraft((prev) => [...prev, newChecklistInput.trim()]);
                          setNewChecklistInput("");
                        }}
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* TAB 4: Online Skills, Repos & MCP Hub */}
            {tab === "online" && (
              <div className="space-y-4">
                <Card className="p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <SubSectionIcon name="online" size="sm" active />
                    <div>
                      <div className="text-sm font-semibold text-ink-100">
                        Live GitHub / GitLab <code className="px-1 py-0.5 rounded bg-[var(--chip-bg)] text-xs font-mono">SKILL.md</code> Importer
                      </div>
                      <div className="text-[11px] text-ink-400">
                        Paste any public GitHub repo (e.g. <code>https://github.com/obra/superpowers</code>), subfolder, or <code>SKILL.md</code> URL to fetch, parse, and equip {selectedTeam.name}.
                      </div>
                    </div>
                  </div>
                  <form onSubmit={(e) => void handleImportUrl(e)} className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      placeholder="https://github.com/anthropics/skills or .../SKILL.md"
                      className="flex-1"
                    />
                    <Button type="submit" variant="primary" className="shrink-0 whitespace-nowrap" disabled={importingUrl || !importUrl.trim()}>
                      {importingUrl ? <Spinner /> : "Import & Equip Team"}
                    </Button>
                  </form>
                </Card>

                {/* Catalog Search & Filter */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "all", label: "All Sources" },
                        { id: "ai-principles", label: "AI Principles" },
                        { id: "engineering", label: "Software Eng" },
                        { id: "data", label: "Data Analysis" },
                        { id: "accounting", label: "Accounting" },
                        { id: "design", label: "Graphic Design" },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setOnlineFilter(cat.id)}
                        className={cx(
                          "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors",
                          onlineFilter === cat.id
                            ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                            : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-100",
                        )}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <Input
                    value={onlineQuery}
                    onChange={(e) => setOnlineQuery(e.target.value)}
                    placeholder="Filter repos, MCPs, connectors..."
                    className="sm:w-64"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {onlineCatalog.map((res) => {
                    const attached = selectedTeam.resources.some((r) => r.id === res.id);
                    const mcpEnabled = res.mcpId ? Boolean(store.mcpServers.find((m) => m.id === res.mcpId)?.enabled) : false;
                    return (
                      <Card key={res.id} className="p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {res.composioSlug && <ComposioBrandLogo slug={res.composioSlug} size={22} />}
                              <div className="text-sm font-semibold text-ink-100 truncate">{res.title}</div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {res.license && <Badge tone="green">{res.license}</Badge>}
                              <Badge tone="blue">{res.kind}</Badge>
                            </div>
                          </div>
                          <p className="text-xs text-ink-300 leading-relaxed">{res.description}</p>
                          {res.installCommand && (
                            <code className="block text-[11px] px-2 py-1 rounded-lg bg-[var(--chip-bg)] text-ink-300 truncate">
                              {res.installCommand}
                            </code>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line-subtle)]">
                          <a
                            href={res.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-[var(--color-accent)] hover:underline truncate"
                          >
                            {res.sourceUrl.replace(/^https?:\/\//, "")}
                          </a>
                          <Button
                            size="sm"
                            variant={attached && (!res.mcpId || mcpEnabled) ? "secondary" : "primary"}
                            className="shrink-0 whitespace-nowrap"
                            disabled={installingId === res.id}
                            onClick={() => void handleInstallResource(res)}
                          >
                            {installingId === res.id
                              ? "Equipping..."
                              : res.mcpId && !mcpEnabled
                                ? "Enable & Attach"
                                : attached
                                  ? "Re-Sync"
                                  : "Install & Equip"}
                          </Button>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
              </>
            )}
            </div>
          </div>
        </>
      )}

      {/* Create Custom Team Modal */}
      <Modal open={newTeamOpen} onClose={() => setNewTeamOpen(false)} title="Create Agent Team">
        <form onSubmit={(e) => void handleCreateTeam(e)} className="space-y-4">
          <div>
            <label className="block text-xs text-ink-400 mb-1">Team Name</label>
            <Input
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              placeholder="e.g. Growth & Product Pod"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs text-ink-400 mb-1">Domain Preset</label>
            <Select
              value={newTeamDomain}
              onChange={(e) => setNewTeamDomain(e.target.value as TeamDomain)}
              className="w-full"
            >
              <option value="software-engineering">Software Engineering</option>
              <option value="data-analysis">Data Analysis</option>
              <option value="accounting">Accounting & Finance</option>
              <option value="graphic-design">Graphic Design & Brand</option>
              <option value="custom">Custom Multi-Agent Team</option>
            </Select>
          </div>
          <div>
            <label className="block text-xs text-ink-400 mb-1">Charter & Goal</label>
            <Textarea
              rows={2}
              value={newTeamDesc}
              onChange={(e) => setNewTeamDesc(e.target.value)}
              placeholder="Describe how specialists collaborate and verify outcomes..."
            />
          </div>
          <div>
            <label className="block text-xs text-ink-400 mb-1.5">Select Initial Teammates</label>
            <div className="max-h-40 overflow-y-auto space-y-1.5">
              {store.agents.map((ag) => {
                const picked = newTeamAgents.includes(ag.id);
                return (
                  <label
                    key={ag.id}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[var(--chip-bg)]/50 cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() =>
                        setNewTeamAgents((prev) =>
                          picked ? prev.filter((id) => id !== ag.id) : [...prev, ag.id],
                        )
                      }
                    />
                    <Avatar value={ag.avatar} size={20} interactive={false} />
                    <span className="font-medium text-ink-100">{ag.name}</span>
                    <span className="text-ink-400 truncate">— {ag.role}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNewTeamOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!newTeamName.trim()}>
              Create Team
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create & Add Specialist Modal */}
      <Modal
        open={newSpecOpen}
        onClose={() => setNewSpecOpen(false)}
        title={`Create Specialist for ${selectedTeam?.name ?? "Team"}`}
      >
        <form onSubmit={(e) => void handleCreateSpecialist(e)} className="space-y-4">
          <div className="flex gap-2">
            {AGENT_AVATARS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSpecAvatar(opt.path)}
                className={cx(
                  "p-1 rounded-xl border transition-all",
                  specAvatar === opt.path ? "border-[var(--color-accent)] bg-[var(--color-accent)]/15" : "border-transparent",
                )}
              >
                <Avatar value={opt.path} size={34} interactive={false} />
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs text-ink-400 mb-1">Specialist Name</label>
            <Input value={specName} onChange={(e) => setSpecName(e.target.value)} placeholder="e.g. Tax Auditor" autoFocus />
          </div>
          <div>
            <label className="block text-xs text-ink-400 mb-1">Domain Role / Specialty</label>
            <Input value={specRole} onChange={(e) => setSpecRole(e.target.value)} placeholder="e.g. IFRS Compliance Reviewer" />
          </div>
          <div>
            <label className="block text-xs text-ink-400 mb-1">Role in Team Quality Loop</label>
            <Select
              value={specTeamRole}
              onChange={(e) => setSpecTeamRole(e.target.value as TeamMemberRole)}
              className="w-full"
            >
              <option value="orchestrator">Orchestrator</option>
              <option value="builder">Builder</option>
              <option value="validator">Validator</option>
              <option value="reviewer">Quality Gate</option>
              <option value="specialist">Specialist</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNewSpecOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!specName.trim()}>
              Create & Add
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
