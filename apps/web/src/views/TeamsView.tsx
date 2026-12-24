import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Network,
  Sparkles,
  Users,
} from "lucide-react";
import {
  DEFAULT_YOUTUBE_CHANNEL_BRIEF,
  TEAM_CATEGORIES,
  type AgentTeam,
  type Attachment,
  type Skill,
  type SkillKnowledgeSite,
  type TeamDomain,
  type TeamMemberRole,
  type TeamOnlineResource,
  type TeamRun,
  type TeamRunPhase,
  type YouTubeChannelBrief,
} from "@opencrew/contracts";
import { useStore } from "../lib/store";
import { cx } from "../lib/format";
import { TeamChatBox } from "../components/TeamChatBox";
import { Markdown } from "../lib/markdown";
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
  "social-media-marketing": {
    label: "Social Media Marketing & Managing",
    icon: "teams",
    badge: "blue",
    sampleGoals: [
      "Audit Meta Pixel + CAPI Event Match Quality, lowercase UTM taxonomy, and TikTok/IG 3-second retention hooks.",
      "Publish Technical SEO JSON-LD + /llms.txt AEO/GEO structure and verify GA4/Search Console attribution.",
    ],
  },
  "video-production": {
    label: "YouTube Video Production",
    icon: "design",
    badge: "yellow",
    sampleGoals: [
      "Build a fresh video concept pipeline from a topic I provide, and pause for my explicit selection and approval at every stage.",
      "Plan a YouTube video about a topic I provide; do not assume channel details or write a script before the research gate is approved.",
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

const YOUTUBE_PIPELINE_STAGES = [
  { id: "stage_1", label: "Ideas", checklist: ["Exactly 20 scored ideas across six patterns", "Top 3 recommendations", "Select one Idea ID"] },
  { id: "stage_2", label: "Packaging", checklist: ["10 title options and five title-thumbnail pairs", "Honest, clear promise", "Lock one title and thumbnail"] },
  { id: "stage_3", label: "Retention", checklist: ["Proof-of-promise 20-second hook", "Seven beats and retention fixes", "Research queries included; no full script"] },
  { id: "stage_4", label: "Research", checklist: ["Claims have sources, dates, scope, and labels", "Unverified claims are flagged", "No invented sources or facts"] },
  { id: "stage_5", label: "Script & Shoot", checklist: ["Approved package and outline are followed", "Claims are confirmed or softened", "Scene-by-scene shoot plan and flags included"] },
  { id: "stage_6", label: "Performance", checklist: ["Uses supplied analytics and states sample limits", "Separates packaging from content", "No more than three actions; 2–3 learnings"] },
] as const;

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
  dataRoles?: RoleCatalogEntry[];
  excelPlatforms?: SkillKnowledgeSite[];
  accountingRoles?: RoleCatalogEntry[];
  accountingGithubRepos?: SkillKnowledgeSite[];
  accountingPlatforms?: SkillKnowledgeSite[];
  designRoles?: RoleCatalogEntry[];
  designGithubRepos?: SkillKnowledgeSite[];
  designGuidebooks?: SkillKnowledgeSite[];
  socialMarketingRoles?: RoleCatalogEntry[];
  socialMarketingGithubRepos?: SkillKnowledgeSite[];
  socialMarketingPlatforms?: SkillKnowledgeSite[];
}

export function TeamsView() {
  const store = useStore();
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [enteredTeamId, setEnteredTeamId] = useState<string | null>(() =>
    store.view.kind === "teams" && store.view.teamId ? store.view.teamId : null,
  );
  const [tab, setTab] = useState<"loop" | "brief" | "members" | "roles" | "principles" | "online">("loop");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [memberRoleFilter, setMemberRoleFilter] = useState<"all" | TeamMemberRole>("all");

  // Roles & Knowledge Explorer state
  const [roleCatalog, setRoleCatalog] = useState<RoleCatalogPayload | null>(null);
  const [selectedRoleSkillId, setSelectedRoleSkillId] = useState<string>("");
  const [customKnowledgeUrl, setCustomKnowledgeUrl] = useState<string>("");
  const [fetchingSiteUrl, setFetchingSiteUrl] = useState<string | null>(null);
  const [lastFetchedPreview, setLastFetchedPreview] = useState<{ title: string; sourceUrl: string; excerpt: string } | null>(null);

  // Quality loop state
  const [goalInput, setGoalInput] = useState("");
  const [maxRounds, setMaxRounds] = useState(3);
  const [launchingLoop, setLaunchingLoop] = useState(false);
  const [channelBriefDraft, setChannelBriefDraft] = useState<YouTubeChannelBrief>(structuredClone(DEFAULT_YOUTUBE_CHANNEL_BRIEF));
  const [savingChannelBrief, setSavingChannelBrief] = useState(false);
  const [stageFeedback, setStageFeedback] = useState("");
  const [performanceDataDraft, setPerformanceDataDraft] = useState("");
  const [stageDecisionBusy, setStageDecisionBusy] = useState(false);

  // Team Scope: Whole Team (null) vs Individual Member 1-on-1 (agentId)
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(null);
  const [memberChatConvId, setMemberChatConvId] = useState<string | null>(null);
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
    nextTab: "loop" | "brief" | "members" | "roles" | "principles" | "online" = "loop",
    memberId: string | null = null,
  ) => {
    const team = store.teams.find((item) => item.id === teamId);
    const safeTab = nextTab === "brief" && team?.domain !== "video-production" ? "loop" : nextTab;
    const safeMemberId = team?.members.some((member) => member.agentId === memberId) ? memberId : null;
    setSelectedTeamId(teamId);
    setEnteredTeamId(teamId);
    setTab(safeTab);
    setFocusedMemberId(safeMemberId);
    if (safeMemberId) {
      void handleOpenMember(safeMemberId, teamId);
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
    if (selectedTeam.domain === "video-production") {
      setChannelBriefDraft(structuredClone(selectedTeam.channelBrief ?? DEFAULT_YOUTUBE_CHANNEL_BRIEF));
    }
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
  const activeVideoStageEntry = activeRun?.currentStageId
    ? [...activeRun.entries].reverse().find((entry) => entry.stageId === activeRun.currentStageId) ?? null
    : null;
  const activeVideoHandoffEntry = activeVideoStageEntry ?? (activeRun?.awaitingPerformanceData
    ? [...activeRun.entries].reverse().find((entry) => entry.stageId === "stage_5") ?? null
    : null);
  const activeVideoStageNumber = activeRun?.currentStageId ? Number(activeRun.currentStageId.match(/\d+/)?.[0] ?? 0) : 0;
  const activeVideoStageMeta = YOUTUBE_PIPELINE_STAGES.find((stage) => stage.id === activeRun?.currentStageId);
  const videoPipelineBusy = teamRuns.some((run) => run.status === "running" || run.status === "waiting-approval" || run.awaitingPerformanceData);

  const updateBriefRoot = (key: "channel_name" | "niche", value: string) => {
    setChannelBriefDraft((current) => ({ ...current, [key]: value }));
  };
  const updateBriefAudience = (key: keyof YouTubeChannelBrief["target_audience"], value: string) => {
    setChannelBriefDraft((current) => ({
      ...current,
      target_audience: { ...current.target_audience, [key]: value },
    }));
  };
  const updateBriefConstraint = (key: keyof YouTubeChannelBrief["constraints"], value: string) => {
    setChannelBriefDraft((current) => ({
      ...current,
      constraints: { ...current.constraints, [key]: value },
    }));
  };
  const updateBriefBenchmark = (key: "avg_views" | "avg_ctr" | "avg_avd", value: string) => {
    setChannelBriefDraft((current) => ({
      ...current,
      benchmarks: { ...current.benchmarks, [key]: value },
    }));
  };
  const updateBriefLines = (key: "top_performing_videos" | "past_learnings", value: string) => {
    setChannelBriefDraft((current) => ({
      ...current,
      benchmarks: {
        ...current.benchmarks,
        [key]: value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      },
    }));
  };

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
  const focusedSkillIds = useMemo(
    () => focusedAgent
      ? Array.from(new Set([...(focusedAgent.skills ?? []), ...(focusedMember?.focusSkillIds ?? [])]))
      : [],
    [focusedAgent, focusedMember],
  );

  const memberMessages = useMemo(() => {
    if (!memberChatConvId) return [];
    return store.messages.filter((m) => m.conversationId === memberChatConvId).slice(-80);
  }, [store.messages, memberChatConvId]);

  const handleOpenMember = async (agentId: string, explicitTeamId?: string) => {
    const targetTeamId = explicitTeamId ?? selectedTeam?.id;
    if (!targetTeamId) return;
    const targetTeam = store.teams.find((team) => team.id === targetTeamId);
    setFocusedMemberId(agentId);
    setMemberChatConvId(null);
    if (targetTeam?.domain === "video-production") {
      setOpeningMemberChat(false);
      return;
    }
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

  const handleLaunchLoop = async (e?: React.FormEvent, explicitGoal?: string, explicitAttachments?: Attachment[]) => {
    e?.preventDefault();
    const cleanGoal = (explicitGoal ?? goalInput).trim();
    if (!selectedTeam || !cleanGoal) return;
    setLaunchingLoop(true);
    try {
      const attSuffix =
        explicitAttachments && explicitAttachments.length > 0 && !cleanGoal.includes("Attached files:")
          ? `\n\nAttached files:\n${explicitAttachments.map((a) => `- ${a.name} (${a.path})`).join("\n")}`
          : "";
      await store.request({
        type: "team.run",
        teamId: selectedTeam.id,
        goal: `${cleanGoal}${attSuffix}`,
        maxRounds,
      });
      if (!explicitGoal) setGoalInput("");
      store.pushToast("success", `Launched quality loop on ${selectedTeam.name}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to start team run");
    } finally {
      setLaunchingLoop(false);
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

  const handleSaveChannelBrief = async () => {
    if (!selectedTeam || selectedTeam.domain !== "video-production") return;
    setSavingChannelBrief(true);
    try {
      const normalized: YouTubeChannelBrief = {
        channel_name: channelBriefDraft.channel_name.trim(),
        niche: channelBriefDraft.niche.trim(),
        target_audience: Object.fromEntries(
          Object.entries(channelBriefDraft.target_audience).map(([key, value]) => [key, value.trim()]),
        ) as YouTubeChannelBrief["target_audience"],
        constraints: Object.fromEntries(
          Object.entries(channelBriefDraft.constraints).map(([key, value]) => [key, value.trim()]),
        ) as YouTubeChannelBrief["constraints"],
        benchmarks: {
          avg_views: channelBriefDraft.benchmarks.avg_views.trim(),
          avg_ctr: channelBriefDraft.benchmarks.avg_ctr.trim(),
          avg_avd: channelBriefDraft.benchmarks.avg_avd.trim(),
          top_performing_videos: channelBriefDraft.benchmarks.top_performing_videos.map((item) => item.trim()).filter(Boolean),
          past_learnings: channelBriefDraft.benchmarks.past_learnings.map((item) => item.trim()).filter(Boolean),
        },
      };
      await store.request({
        type: "team.update",
        id: selectedTeam.id,
        patch: { channelBrief: normalized },
      });
      setChannelBriefDraft(normalized);
      store.pushToast("success", "Saved the channel brief for future production runs");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to save the channel brief");
    } finally {
      setSavingChannelBrief(false);
    }
  };

  const handleStageDecision = async (decision: "approve" | "revise" | "submit-performance", explicitFeedback?: string) => {
    if (!activeRun) return;
    const feedback = explicitFeedback ?? (decision === "submit-performance" ? performanceDataDraft : stageFeedback);
    setStageDecisionBusy(true);
    try {
      await store.request({
        type: "team.stageDecision",
        runId: activeRun.id,
        decision,
        feedback: feedback.trim() || undefined,
      });
      if (decision === "submit-performance") setPerformanceDataDraft("");
      else setStageFeedback("");
      store.pushToast("success", decision === "revise" ? "Sent revision notes to the current specialist" : decision === "submit-performance" ? "Started the post-publish performance review" : "Approved the handoff and advanced the pipeline");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Unable to update the production stage");
    } finally {
      setStageDecisionBusy(false);
    }
  };

  const handlePerformanceFile = async (file?: File) => {
    if (!file) return;
    if (!/\.(csv|json)$/i.test(file.name)) {
      store.pushToast("error", "Upload a CSV or JSON analytics file");
      return;
    }
    try {
      setPerformanceDataDraft(await file.text());
      store.pushToast("success", `Loaded analytics from ${file.name}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Could not read analytics file");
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
      });
      setImportUrl("");
      store.pushToast(
        "success",
        `Imported ${res.skills.length} SKILL.md bundle(s) to Skill Factory for review; nothing was assigned.`,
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
      const result = await store.request<{ installedSkills?: { id: string }[] }>({
        type: "team.installResource",
        teamId: selectedTeam.id,
        resourceId: res.id,
      });
      if (res.kind === "github-reference" || res.kind === "public-api") {
        const referenceType = res.kind === "public-api" ? "public API reference" : "GitHub reference";
        store.pushToast(
          "success",
          res.skillId
            ? `Added the ${referenceType} and equipped its OpenCrew skill on ${selectedTeam.name}.`
            : `Added the ${referenceType} to ${selectedTeam.name}; no repository code was downloaded or executed.`,
        );
      } else if (res.kind === "skill-repo" && !res.skillId) {
        store.pushToast(
          "success",
          `Imported ${result.installedSkills?.length ?? 0} skill(s) to Skill Factory for review; nothing was assigned.`,
        );
      } else {
        store.pushToast("success", `Attached "${res.title}" to ${selectedTeam.name}`);
      }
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
        if (cat.id === "social-media-marketing") return t.domain === "social-media-marketing";
        if (cat.id === "video-production") return t.domain === "video-production";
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
              body="Create a custom team or provision the prebuilt Engineering, Data Analysis, Accounting, Graphic Design, Social Media, and YouTube Video Production crews."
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
                                  ...(team.domain === "video-production" ? [{ id: "brief" as const, label: "Channel Brief", icon: "principles" as const }] : []),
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
                                  {team.members.map((m) => {
                                    const ag = store.agents.find((a) => a.id === m.agentId);
                                    const name = ag?.name ?? m.agentId;
                                    return (
                                      <button
                                        key={m.agentId}
                                        type="button"
                                        onClick={() => enterTeam(team.id, "loop", m.agentId)}
                                        title={`View ${name}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--chip-bg)]/70 hover:bg-[var(--chip-hover)] text-[11px] text-ink-300 hover:text-ink-100 border border-[var(--line-subtle)]/70 transition-colors"
                                      >
                                        <Avatar value={ag?.avatar ?? "🤖"} size={16} color={ag?.color ?? "#6366f1"} interactive={false} />
                                        <span>{name}</span>
                                      </button>
                                    );
                                  })}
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
                  ...(selectedTeam.domain === "video-production" ? [{ id: "brief" as const, label: "Channel Brief", icon: "principles" as const }] : []),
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

              {/* Team members and viewable specialist profiles */}
              <div className="space-y-1 border-t border-[var(--line-subtle)] pt-3">
                <div className="px-2 pb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                  <span>{selectedTeam.domain === "video-production" ? "Specialist Profiles" : "Members · 1-by-1"}</span>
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
                    {selectedTeam.domain === "video-production" ? (
                      <>
                        {selectedTeam.members.length} YouTube specialists — select a member to view their role and skills, or use the approved pipeline to invoke them.
                      </>
                    ) : (
                      <>
                        {selectedTeam.members.length} Interconnected Team Agents — open the <strong className="text-ink-100">Whole Team</strong> or any member <strong className="text-ink-100">one by one</strong>
                      </>
                    )}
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
                    {selectedTeam.domain !== "video-production" && (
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
                              (lastMsg ? lastMsg.slice(0, 180) : "") ||
                              `Coordinate across ${selectedTeam.name} with @${focusedAgent.name} to diagnose & fix our active blocker.`;
                            void handleStartHuddle(promptProblem, { triggerAgentId: focusedAgent.id });
                          }}
                        >
                          <Users size={13} /> Gather Whole Team to Solve
                        </Button>
                      </div>
                    )}
                  </div>

                  {selectedTeam.domain === "video-production" ? (
                    <div className="space-y-3 rounded-2xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/45 p-4">
                      <div className="flex items-center gap-2">
                        <Badge tone="yellow">Read-only specialist profile</Badge>
                        <span className="text-[11px] text-ink-400">Stage-gated invocation</span>
                      </div>
                      <p className="text-xs text-ink-300 leading-relaxed">
                        YouTube specialists are invoked only through the sequential production pipeline. Their role and skills are shown here; direct member chats and huddles stay disabled so approval gates cannot be bypassed.
                      </p>
                      {focusedAgent.instructions.trim() && (
                        <details className="rounded-xl border border-[var(--line-subtle)] bg-[var(--panel-surface)]/60 p-3">
                          <summary className="cursor-pointer text-xs font-medium text-ink-200">View agent instructions</summary>
                          <div className="mt-3 text-xs text-ink-300 leading-relaxed">
                            <Markdown text={focusedAgent.instructions} />
                          </div>
                        </details>
                      )}
                    </div>
                  ) : (
                    <TeamChatBox
                      team={selectedTeam}
                      conversationId={memberChatConvId}
                      focusedAgent={focusedAgent}
                      loading={openingMemberChat}
                      onStartHuddle={(problem, opts) =>
                        handleStartHuddle(problem, { triggerAgentId: opts?.triggerAgentId ?? focusedAgent.id })
                      }
                    />
                  )}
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
                      {selectedTeam.domain === "video-production"
                        ? `View each teammate's role and equipped skills. YouTube specialists are invoked only by the approved production stages.`
                        : `${focusedAgent.name} coordinates directly with every peer below. Click any teammate to switch 1-on-1, or gather everyone when a problem arises.`}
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

                  <Card className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-ink-300">
                        Equipped Skills
                      </div>
                      <Badge tone="neutral">{focusedSkillIds.length}</Badge>
                    </div>
                    {focusedSkillIds.length > 0 ? (
                      <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
                        {focusedSkillIds.map((sid) => {
                          const skill = store.skills.find((item) => item.id === sid);
                          const fallbackName = sid.replace(/^skill_/, "").replace(/[_-]+/g, " ");
                          return (
                            <div key={sid} className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/45 p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-ink-100">
                                  <Sparkles size={13} className="shrink-0 text-[var(--color-accent-soft)]" />
                                  <span className="truncate">{skill?.name ?? fallbackName}</span>
                                </div>
                                {skill?.category && <Badge tone="neutral">{skill.category}</Badge>}
                              </div>
                              <p className="text-[11px] leading-relaxed text-ink-300">
                                {skill?.description || `This skill is assigned to the agent (ID: ${sid}); its catalog details are not currently loaded.`}
                              </p>
                              {skill?.instructions && (
                                <details className="border-t border-[var(--line-subtle)] pt-2">
                                  <summary className="cursor-pointer text-[11px] font-medium text-ink-400 hover:text-ink-100">
                                    View skill instructions
                                  </summary>
                                  <div className="mt-2 max-h-64 overflow-y-auto text-[11px] leading-relaxed text-ink-300">
                                    <Markdown text={skill.instructions} />
                                  </div>
                                </details>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-ink-400">No skills are currently assigned to this agent.</p>
                    )}
                    {focusedMember.connectors.length > 0 && (
                      <div className="space-y-1.5 border-t border-[var(--line-subtle)] pt-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">Connectors</div>
                        <div className="flex flex-wrap gap-1.5">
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
                    ...(selectedTeam.domain === "video-production" ? [{ id: "brief" as const, label: "Channel Brief", icon: "principles" as const }] : []),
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

            {tab === "brief" && selectedTeam.domain === "video-production" && (
              <div className="space-y-4">
                <Card className="p-4 space-y-3">
                  <div>
                    <div className="text-sm font-semibold text-ink-100">YouTube Channel Brief</div>
                    <p className="text-xs text-ink-400 mt-1">This shared profile is passed to every production stage. Blank fields stay unknown; the agents must ask rather than guess.</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs text-ink-300 space-y-1">Channel name<Input value={channelBriefDraft.channel_name} onChange={(e) => updateBriefRoot("channel_name", e.target.value)} placeholder="Your channel name" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Niche<Input value={channelBriefDraft.niche} onChange={(e) => updateBriefRoot("niche", e.target.value)} placeholder="Your niche or topic area" /></label>
                  </div>
                </Card>

                <Card className="p-4 space-y-3">
                  <div className="text-sm font-semibold text-ink-100">Target Audience & Format</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs text-ink-300 space-y-1">Demographics<Input value={channelBriefDraft.target_audience.demographics} onChange={(e) => updateBriefAudience("demographics", e.target.value)} placeholder="Age range, region, language, etc." /></label>
                    <label className="text-xs text-ink-300 space-y-1">Knowledge level<Input value={channelBriefDraft.target_audience.knowledge_level} onChange={(e) => updateBriefAudience("knowledge_level", e.target.value)} placeholder="Beginner, intermediate, advanced…" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Audience pain points or desires<Textarea rows={2} value={channelBriefDraft.target_audience.pain_points} onChange={(e) => updateBriefAudience("pain_points", e.target.value)} placeholder="Problems they want solved or outcomes they want" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Spoken language<Input value={channelBriefDraft.target_audience.language} onChange={(e) => updateBriefAudience("language", e.target.value)} placeholder="e.g. Sinhala, English, bilingual" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Tone and style<Input value={channelBriefDraft.target_audience.tone_and_style} onChange={(e) => updateBriefAudience("tone_and_style", e.target.value)} placeholder="e.g. warm, practical, humorous" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Video format<Input value={channelBriefDraft.target_audience.video_format} onChange={(e) => updateBriefAudience("video_format", e.target.value)} placeholder="e.g. long-form length or Shorts" /></label>
                  </div>
                </Card>

                <Card className="p-4 space-y-3">
                  <div className="text-sm font-semibold text-ink-100">Production Constraints</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs text-ink-300 space-y-1">Budget<Input value={channelBriefDraft.constraints.budget} onChange={(e) => updateBriefConstraint("budget", e.target.value)} placeholder="Budget range or amount" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Time per video<Input value={channelBriefDraft.constraints.time_per_video} onChange={(e) => updateBriefConstraint("time_per_video", e.target.value)} placeholder="Hours or days available" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Equipment<Textarea rows={2} value={channelBriefDraft.constraints.equipment} onChange={(e) => updateBriefConstraint("equipment", e.target.value)} placeholder="Camera, mic, lighting, editing software…" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Team size and roles<Input value={channelBriefDraft.constraints.team_size} onChange={(e) => updateBriefConstraint("team_size", e.target.value)} placeholder="Solo creator or available crew" /></label>
                  </div>
                </Card>

                <Card className="p-4 space-y-3">
                  <div>
                    <div className="text-sm font-semibold text-ink-100">Benchmarks & Learning</div>
                    <p className="text-xs text-ink-400 mt-1">Use actual channel metrics only. Add one top video or learning per line.</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <label className="text-xs text-ink-300 space-y-1">Average views<Input value={channelBriefDraft.benchmarks.avg_views} onChange={(e) => updateBriefBenchmark("avg_views", e.target.value)} placeholder="Actual number" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Average CTR<Input value={channelBriefDraft.benchmarks.avg_ctr} onChange={(e) => updateBriefBenchmark("avg_ctr", e.target.value)} placeholder="Actual percentage" /></label>
                    <label className="text-xs text-ink-300 space-y-1">Average view duration<Input value={channelBriefDraft.benchmarks.avg_avd} onChange={(e) => updateBriefBenchmark("avg_avd", e.target.value)} placeholder="Actual duration" /></label>
                  </div>
                  <label className="block text-xs text-ink-300 space-y-1">Top-performing videos<Textarea rows={3} value={channelBriefDraft.benchmarks.top_performing_videos.join("\n")} onChange={(e) => updateBriefLines("top_performing_videos", e.target.value)} placeholder="One title, URL, or note per line" /></label>
                  <label className="block text-xs text-ink-300 space-y-1">Past learnings<Textarea rows={3} value={channelBriefDraft.benchmarks.past_learnings.join("\n")} onChange={(e) => updateBriefLines("past_learnings", e.target.value)} placeholder="One verified learning per line" /></label>
                  <div className="flex justify-end">
                    <Button variant="primary" disabled={savingChannelBrief} onClick={() => void handleSaveChannelBrief()}>
                      {savingChannelBrief ? <Spinner /> : "Save Channel Brief"}
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* TAB 1: Channel & Quality Loop */}
            {tab === "loop" && (
              <div className="space-y-4">
                {selectedTeam.domain !== "video-production" && (
                  <>
                    {/* Full Whole-Team Chat & Task Composer (Attachments + Voice Typing + Conversation Mode) */}
                    <TeamChatBox
                      team={selectedTeam}
                      conversationId={selectedTeam.conversationId}
                      onStartHuddle={(problem, opts) => handleStartHuddle(problem, opts)}
                      onLaunchTask={(goal, atts) => handleLaunchLoop(undefined, goal, atts)}
                    />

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
                  </>
                )}

                {/* Quality Loop Goal Launcher */}
                <Card className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <SubSectionIcon name="harness" size="sm" active />
                      <div>
                        <div className="text-sm font-semibold text-ink-100">
                          {selectedTeam.domain === "video-production"
                            ? "Idea → Packaging → Retention → Research → Script → Performance"
                            : "Orchestrate → Create → Trial & Error → Validate → Recheck"}
                        </div>
                        <div className="text-[11px] text-ink-400">
                          {selectedTeam.domain === "video-production"
                            ? "Six sequential specialist stages · explicit human approval after every handoff"
                            : `Independent evaluator loop (${selectedTeam.principles.loopMode} · Pass Gate ≥ ${selectedTeam.principles.qualityThreshold}%)`}
                        </div>
                      </div>
                    </div>
                    {(activeRun?.status === "running" || activeRun?.status === "waiting-approval" || activeRun?.awaitingPerformanceData) && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void store.request({ type: "team.cancelRun", runId: activeRun.id })}
                      >
                        {selectedTeam.domain === "video-production" ? "Stop Pipeline" : "Stop Loop"}
                      </Button>
                    )}
                  </div>

                  <form onSubmit={(e) => void handleLaunchLoop(e)} className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      placeholder={selectedTeam.domain === "video-production" ? "Add a topic or production brief; channel details live in Channel Brief..." : `Give ${selectedTeam.name} an end-to-end objective...`}
                      className="flex-1"
                    />
                    {selectedTeam.domain !== "video-production" && (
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
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={launchingLoop || !goalInput.trim() || (selectedTeam.domain === "video-production" ? videoPipelineBusy : activeRun?.status === "running")}
                    >
                      {launchingLoop ? <Spinner /> : selectedTeam.domain === "video-production" ? "Start YouTube Pipeline" : "Launch Quality Loop"}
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
                                : activeRun.status === "waiting-approval" || activeRun.status === "needs-attention"
                                  ? "yellow"
                                  : "red"
                          }
                        >
                          {activeRun.awaitingPerformanceData ? "AWAITING ANALYTICS" : activeRun.status.toUpperCase()}
                        </Badge>
                      </div>
                    </div>

                    {selectedTeam.domain === "video-production" ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                        {YOUTUBE_PIPELINE_STAGES.map((stage) => {
                          const approved = Boolean(activeRun.stageApprovals?.[stage.id]);
                          const current = activeRun.currentStageId === stage.id;
                          const activeNow = current && activeRun.status === "running";
                          const waiting = current && activeRun.status === "waiting-approval";
                          return (
                            <div
                              key={stage.id}
                              className={cx(
                                "px-2 py-1.5 rounded-xl text-[11px] font-medium border text-center truncate",
                                activeNow
                                  ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                                  : waiting
                                    ? "bg-amber-500/10 border-amber-500/40 text-amber-200"
                                    : approved
                                      ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
                                      : "bg-[var(--chip-bg)]/40 border-[var(--line-subtle)] text-ink-500",
                              )}
                            >
                              {stage.label}{waiting ? " · review" : ""}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                        {PIPELINE_STAGES.map((stage) => {
                          const hit = activeRun.currentPhase === stage.id || activeRun.entries.some((e) => e.phase === stage.id);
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
                    )}

                    {selectedTeam.domain === "video-production" && activeRun.currentStageId && (
                      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-surface)]/70 p-3 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-ink-100">
                              {activeRun.awaitingPerformanceData
                                ? "Script approved · waiting for published-video analytics"
                                : `Stage ${activeVideoStageNumber} of 6 · ${activeVideoStageEntry?.stageTitle ?? activeVideoStageMeta?.label ?? "Production"}`}
                            </div>
                            <div className="text-xs text-ink-400 mt-0.5">
                              {activeRun.awaitingPerformanceData
                                ? "The Performance Analyst is locked until you provide real post-publication data."
                                : activeRun.status === "waiting-approval"
                                  ? "Review the complete handoff below. The next specialist is paused until your decision."
                                  : activeRun.status === "running"
                                    ? "The assigned specialist is preparing this handoff. No later stage is running."
                                    : activeRun.finalReport || "Pipeline status saved."}
                            </div>
                          </div>
                          {activeRun.status === "waiting-approval" && <Badge tone="yellow">HUMAN REVIEW REQUIRED</Badge>}
                        </div>

                        {activeVideoHandoffEntry?.output ? (
                          <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/35 p-3">
                            <Markdown text={activeVideoHandoffEntry.output} />
                          </div>
                        ) : activeRun.status === "running" ? (
                          <div className="flex items-center gap-2 text-sm text-ink-300"><Spinner /> Running {activeVideoStageMeta?.label ?? "the next stage"} sequentially…</div>
                        ) : null}

                        {activeVideoStageMeta && !activeRun.awaitingPerformanceData && (
                          <div className="rounded-xl bg-[var(--chip-bg)]/50 border border-[var(--line-subtle)] p-3">
                            <div className="text-xs font-semibold text-ink-100 mb-2">Review checklist</div>
                            <ul className="space-y-1">
                              {activeVideoStageMeta.checklist.map((item) => <li key={item} className="text-xs text-ink-300">• {item}</li>)}
                            </ul>
                          </div>
                        )}

                        {activeRun.status === "waiting-approval" && (
                          <div className="space-y-2">
                            <Textarea
                              rows={3}
                              value={stageFeedback}
                              onChange={(e) => setStageFeedback(e.target.value)}
                              placeholder={activeVideoStageNumber === 1
                                ? "Required: select one Idea ID (and optionally add direction)."
                                : activeVideoStageNumber === 2
                                  ? "Required: lock one title and its matching thumbnail concept."
                                  : "Optional approval note, or revision instructions for the current specialist…"}
                            />
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                variant="secondary"
                                disabled={stageDecisionBusy || !stageFeedback.trim()}
                                onClick={() => void handleStageDecision("revise")}
                              >
                                Request Revisions
                              </Button>
                              <Button
                                variant="primary"
                                disabled={stageDecisionBusy || ((activeVideoStageNumber === 1 || activeVideoStageNumber === 2) && !stageFeedback.trim())}
                                onClick={() => void handleStageDecision("approve")}
                              >
                                {stageDecisionBusy ? <Spinner /> : activeVideoStageNumber === 6 ? "Approve & Save Learnings" : "Approve & Continue"}
                              </Button>
                            </div>
                          </div>
                        )}

                        {activeRun.awaitingPerformanceData && activeRun.status === "passed" && (
                          <div className="space-y-3 rounded-xl border border-[var(--color-accent)]/30 bg-[var(--chip-bg)]/40 p-3">
                            <div>
                              <div className="text-xs font-semibold text-ink-100">Submit post-publication analytics (CSV or JSON)</div>
                              <p className="text-xs text-ink-400 mt-1">Include views, impressions, CTR, AVD/APV, retention timestamps or notes, and audience comments when available. Only data you supply is analyzed.</p>
                            </div>
                            <input
                              type="file"
                              accept=".csv,.json,text/csv,application/json"
                              aria-label="Upload published video analytics CSV or JSON"
                              className="block w-full text-xs text-ink-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--color-accent)]/20 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink-100"
                              onChange={(e) => {
                                void handlePerformanceFile(e.target.files?.[0]);
                                e.currentTarget.value = "";
                              }}
                            />
                            <Textarea
                              rows={5}
                              value={performanceDataDraft}
                              onChange={(e) => setPerformanceDataDraft(e.target.value)}
                              placeholder={'Paste CSV or JSON, or metrics such as:\nviews, impressions, CTR, AVD/APV, retention dips/spikes, replay moments, comments'}
                            />
                            <div className="flex justify-end">
                              <Button
                                variant="primary"
                                disabled={stageDecisionBusy || !performanceDataDraft.trim()}
                                onClick={() => void handleStageDecision("submit-performance")}
                              >
                                {stageDecisionBusy ? <Spinner /> : "Run Performance Analyst"}
                              </Button>
                            </div>
                          </div>
                        )}

                        {activeRun.status === "passed" && !activeRun.awaitingPerformanceData && activeRun.learningUpdates && activeRun.learningUpdates.length > 0 && (
                          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                            <div className="text-xs font-semibold text-emerald-200">Saved to Channel Brief → Past Learnings</div>
                            {activeRun.learningUpdates.map((item, index) => <div key={`${index}-${item}`} className="text-xs text-ink-300">• {item}</div>)}
                          </div>
                        )}
                      </div>
                    )}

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
                              {selectedTeam.domain === "video-production" ? "View Agent" : "Open 1-on-1"}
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
                          const allRoleDefs = [
                            ...(roleCatalog?.roles ?? []),
                            ...(roleCatalog?.dataRoles ?? []),
                            ...(roleCatalog?.accountingRoles ?? []),
                            ...(roleCatalog?.designRoles ?? []),
                            ...(roleCatalog?.socialMarketingRoles ?? []),
                          ];
                          const def = allRoleDefs.find((r) => r.skillId === sk.id);
                          const ownerMember = selectedTeam.members.find((member) => member.focusSkillIds.includes(sk.id));
                          const ownerAgent = store.agents.find((agent) => agent.id === (def?.agentId ?? ownerMember?.agentId));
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

                {/* Shared Domain Knowledge Platforms (Data/Excel vs Accounting/Finance vs Design/Creative vs Engineering) */}
                {roleCatalog && (
                  <Card className="p-4 space-y-3">
                    <div className="text-sm font-semibold text-ink-100">
                      {selectedTeam?.domain === "data-analysis"
                        ? "Universal Excel & Automation Reference Sites (Shared Across Data Agents)"
                        : selectedTeam?.domain === "accounting"
                          ? "Accounting & Finance Knowledge Platforms & GitHub Skill Libraries"
                          : selectedTeam?.domain === "graphic-design"
                            ? "Universal Creative Software, MCPs & Official Guidebooks"
                            : selectedTeam?.domain === "social-media-marketing"
                              ? "Enterprise Social Media, SEO/AEO/GEO/AAO MCPs & Official Guidebooks"
                              : "Shared Engineering Knowledge Platforms & GitHub Skill Sources"}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {(selectedTeam?.domain === "data-analysis"
                        ? (roleCatalog.excelPlatforms ?? [])
                        : selectedTeam?.domain === "accounting"
                          ? [
                              ...(roleCatalog.accountingGithubRepos ?? []),
                              ...(roleCatalog.accountingPlatforms ?? []),
                            ]
                          : selectedTeam?.domain === "graphic-design"
                            ? [
                                ...(roleCatalog.designGithubRepos ?? []),
                                ...(roleCatalog.designGuidebooks ?? []),
                              ]
                            : selectedTeam?.domain === "social-media-marketing"
                              ? [
                                  ...(roleCatalog.socialMarketingGithubRepos ?? []),
                                  ...(roleCatalog.socialMarketingPlatforms ?? []),
                                ]
                              : [...roleCatalog.githubRepos, ...roleCatalog.sharedPlatforms]
                      ).map((src) => {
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
                        Import a public GitHub/GitLab repository, subfolder, or <code>SKILL.md</code> into Skill Factory for review. Remote instructions are untrusted; this step does not assign them. Inspect the imported prompt and choose teammates from Skills.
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
                      {importingUrl ? <Spinner /> : "Import to Skill Factory"}
                    </Button>
                  </form>
                </Card>

                {/* Catalog Search & Filter */}
                <div className="rounded-xl border border-sky-400/20 bg-sky-500/5 px-3 py-2 text-[11px] leading-relaxed text-ink-300">
                  GitHub reference cards are citations only: adding one does not clone, install, execute, or connect the repository. Cards mapped to an OpenCrew skill may equip that native skill; imported repository instructions remain unassigned for review.
                </div>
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
                        { id: "media", label: "Video & Media" },
                        { id: "social", label: "Social & SEO/AEO" },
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
                    const importForReview = res.kind === "skill-repo" && !res.skillId;
                    const isReferenceResource = res.kind === "github-reference" || res.kind === "public-api";
                    const passiveReference = isReferenceResource && !res.skillId && !res.mcpId && !res.composioSlug;
                    const alreadyAddedWithoutAction = attached && (importForReview || passiveReference);
                    let actionLabel = "Install & Equip";
                    if (installingId === res.id) {
                      actionLabel = importForReview || isReferenceResource ? "Adding..." : "Equipping...";
                    } else if (importForReview) {
                      actionLabel = attached ? "Added · review in Skills" : "Import for review";
                    } else if (passiveReference) {
                      actionLabel = attached ? "Reference added" : "Add reference";
                    } else if (isReferenceResource) {
                      actionLabel = res.skillId
                        ? attached ? "Re-attach native skill" : "Add reference & equip skill"
                        : attached ? "Reference added" : "Add reference";
                    } else if (res.mcpId && !mcpEnabled) {
                      actionLabel = "Enable & Attach";
                    } else if (attached) {
                      actionLabel = "Re-Sync";
                    }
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
                              <Badge tone="blue">{res.kind === "github-reference" ? "GitHub reference" : res.kind === "public-api" ? "Public API" : res.kind}</Badge>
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
                            disabled={installingId === res.id || alreadyAddedWithoutAction}
                            onClick={() => void handleInstallResource(res)}
                          >
                            {actionLabel}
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
              <option value="social-media-marketing">Social Media Marketing & Managing</option>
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
