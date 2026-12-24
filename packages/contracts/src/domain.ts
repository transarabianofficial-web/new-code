import type { ProviderId, ReasoningEffort } from "./providers";

export type Id = string;

export type AgentStatus =
  | "idle"
  | "queued"
  | "working"
  | "waiting-approval"
  | "waiting-input"
  | "error"
  | "stopped";

export interface Agent {
  readonly id: Id;
  name: string;
  /** Short role line shown in the roster, e.g. "Frontend engineer". */
  role: string;
  /** Avatar: emoji or image data URL. */
  avatar: string;
  color: string;
  provider: ProviderId;
  model: string;
  /**
   * "any" (default): agent is provider-agnostic and works across any model provider.
   * "pinned": keep this agent locked to its chosen provider unless changed manually.
   */
  providerMode?: "any" | "pinned";
  reasoningEffort?: ReasoningEffort;
  /** Sampling temperature for providers that expose it (0–2); unsupported adapters may ignore it. */
  temperature?: number;
  /** Specialized tasks & workflows this teammate handles. */
  specializedTasks?: string[];
  /** Optional recurring work dispatched by the local scheduler (HH:MM daily or @every Nm/h). */
  workSchedule?: { schedule: string; prompt: string };
  /** Most recent scheduled-work dispatch time, persisted to prevent duplicate runs. */
  lastScheduledWorkAt?: string;
  /** System/developer instructions for this teammate. */
  instructions: string;
  /** Absolute path of the workspace this agent owns. */
  workspacePath: string;
  /** Instruction file written into the workspace before each run. */
  instructionFile: "AGENTS.md" | "GEMINI.md" | "CLAUDE.md";
  /** Extra CLI args appended to the provider command. */
  extraArgs: string[];
  /** For provider "acp": the agent command to spawn (e.g. "goose" or "npx rea-agents mcp"). */
  acpCommand?: string;
  acpArgs?: string[];
  /** Env overrides (secrets redacted on export). */
  env: Record<string, string>;
  /** Backup provider/model when the primary hits a limit. */
  fallback?: { provider: ProviderId; model: string } | null;
  /** Skills this agent has enabled (ids from the skill catalog). */
  skills: string[];
  /** MCP server ids attached to this agent. */
  mcpServers: string[];
  /** Auto-approve tool calls instead of waiting for a human. */
  autoApprove: boolean;
  /** When true, this specialist lives strictly under Agent Teams rather than the standalone Agents section. */
  teamOnly?: boolean;
  status: AgentStatus;
  statusMessage?: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  lastActiveAt?: string;
}

export type MessageRole = "user" | "agent" | "system";

export type StepKind =
  | "thinking"
  | "text"
  | "tool-call"
  | "tool-result"
  | "file-read"
  | "file-write"
  | "command"
  | "browser"
  | "search"
  | "handoff"
  | "approval"
  | "error"
  | "usage";

export interface AgentStep {
  readonly id: Id;
  kind: StepKind;
  title: string;
  detail?: string;
  /** Raw tool name from the provider, e.g. "Read", "Bash", "Edit". */
  tool?: string;
  /** File path touched, when the step is file-oriented. */
  path?: string;
  /** Diff-ish payload for writes. */
  diff?: { added: number; removed: number };
  status: "running" | "done" | "error" | "waiting";
  startedAt: string;
  endedAt?: string;
  /** 1-based turn this step belongs to. */
  turn: number;
}

export interface Message {
  readonly id: Id;
  conversationId: Id;
  role: MessageRole;
  authorId: Id;
  authorName: string;
  text: string;
  steps: AgentStep[];
  /** Files the agent produced for this message. */
  attachments: Attachment[];
  /** Message this one replies to (threaded replies). */
  replyTo?: Id;
  /** When a user queued this while the agent was busy. */
  queued: boolean;
  createdAt: string;
  editedAt?: string;
  reactions: Record<string, Id[]>;
  /** Cost/token accounting for the turn that produced this message. */
  usage?: TurnUsage;
  /** Set when the agent stopped before finishing; drives the "Keep working" button. */
  stoppedEarly?: boolean;
  stopReason?: string;
  /** Id of the agent run that produced this message. */
  runId?: Id;
  /** Agent task that produced this message, used to scope fresh-context continuations. */
  taskId?: Id;
  /** Provider/model selected when this run started, retained even if the agent is switched later. */
  requestProvider?: ProviderId;
  requestModel?: string;
}

export interface TurnUsage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
  durationMs: number;
  model: string;
  provider: ProviderId;
}

export interface Attachment {
  readonly id: Id;
  name: string;
  path: string;
  mime: string;
  size: number;
  kind: "file" | "image" | "video" | "audio" | "link";
  url?: string;
}

export interface Conversation {
  readonly id: Id;
  /** "dm" is a direct chat with one agent; "channel" is shared with people and agents. */
  kind: "dm" | "channel";
  title: string;
  agentIds: Id[];
  memberIds: Id[];
  /** When set, scopes this team channel or 1-on-1 member chat under Agent Teams. */
  teamId?: Id;
  topic?: string;
  pinned: boolean;
  starred?: boolean;
  saved?: boolean;
  archived: boolean;
  unread: number;
  lastMessageAt?: string;
  lastMessagePreview?: string;
  createdAt: string;
  /** Manual sidebar position (lower = higher). */
  sortIndex: number;
}

export interface AgentMemoryEntry {
  readonly id: Id;
  agentId: Id;
  topic: string;
  summary: string;
  /** Automatically learned from a fully successful repeatable task; stored separately from Skill Factory skills. */
  kind?: "task-recipe";
  /** SHA-256 of the normalized task request and attachment manifest; never stores the raw task text. */
  taskFingerprint?: string;
  /** One-way token digests for conservative near-match lookup; never stores clear task words. */
  taskSignature?: string[];
  /** Normalized attachment kind/MIME multiset used to avoid matching incompatible inputs. */
  taskAttachmentProfile?: string[];
  /** The successful task run that produced this playbook. */
  sourceTaskId?: Id;
  sourceConversationId?: Id;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ComposioAuthField {
  name: string;
  label: string;
  type: "text" | "password" | "url";
  required?: boolean;
  placeholder?: string;
}

export interface ComposioToolkit {
  readonly slug: string;
  readonly name: string;
  readonly category: "design" | "productivity" | "code" | "communication" | "commerce" | "media" | "social";
  readonly description: string;
  readonly authMode: "oauth2" | "api-key" | "mcp-local";
  readonly badge?: string;
  connected: boolean;
  enabled: boolean;
  accountLabel?: string;
  connectedAt?: string;
  mcpCommand?: string;
  authFields?: ComposioAuthField[];
}

export interface ComposioState {
  configured: boolean;
  apiKeyMasked?: string;
  mcpAttached: boolean;
  mcpUrl?: string;
  mcpHeaderName?: string;
  mcpTools?: { name: string; description?: string }[];
  totalCatalogCount?: number;
  toolkits: ComposioToolkit[];
}

export type TaskStatus =
  | "queued"
  | "running"
  | "waiting-approval"
  | "done"
  | "failed"
  | "cancelled";

export interface AgentTask {
  readonly id: Id;
  agentId: Id;
  conversationId: Id;
  title: string;
  prompt: string;
  status: TaskStatus;
  /** Higher runs first. */
  priority: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  /** Links the task to the message that kicked it off. */
  messageId?: Id;
  /** Start without prior chat history or a conversation-level provider session (scheduled work). */
  freshContext?: boolean;
  resultMessageId?: Id;
  error?: string;
  /** Number of automatic continuations used (OpenCrew caps at 30). */
  continuations: number;
  /** Turns since the last observable progress. */
  noProgressTurns: number;
}

export type WorkflowStepKind = "agent" | "approval" | "condition" | "delay";

export interface WorkflowStep {
  readonly id: Id;
  kind: WorkflowStepKind;
  title: string;
  agentId?: Id;
  prompt?: string;
  /** For condition steps: the expression checked against the previous output. */
  condition?: string;
  delayMinutes?: number;
  /** Next step id; null ends the workflow. */
  next?: Id | null;
}

export interface Workflow {
  readonly id: Id;
  name: string;
  description: string;
  icon: string;
  steps: WorkflowStep[];
  /** Optional recurring trigger: daily HH:MM or @every Nm/h; empty = manual only. */
  schedule?: string;
  enabled: boolean;
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRun {
  readonly id: Id;
  workflowId: Id;
  status: "running" | "waiting-approval" | "done" | "failed" | "cancelled";
  currentStepId: Id | null;
  log: WorkflowLogEntry[];
  startedAt: string;
  finishedAt?: string;
}

export interface WorkflowLogEntry {
  stepId: Id;
  stepTitle: string;
  status: "running" | "done" | "skipped" | "failed" | "waiting";
  output?: string;
  at: string;
}

/** Resource values reported by the OpenCrew server host. Unavailable GPU metrics are null. */
export interface SystemResources {
  sampledAt: string;
  cpuUsagePct: number;
  memoryUsagePct: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  gpu: {
    available: boolean;
    usagePct: number | null;
    name?: string;
  };
}

export interface Member {
  readonly id: Id;
  name: string;
  email?: string;
  avatar: string;
  role: "owner" | "admin" | "member" | "guest";
  /** "human" or the agent id when this member is an AI teammate. */
  kind: "human" | "agent";
  online: boolean;
  lastSeenAt?: string;
}

export interface SkillFileAttachment {
  readonly id: Id;
  name: string;
  /** File extension format without leading dot (e.g. "md", "txt", "pdf", "json", "yaml"). */
  format: string;
  mime: string;
  size: number;
  url: string;
  path: string;
  /** Original public source URL when this attachment was fetched online. */
  sourceUrl?: string;
  /** Retrieval timestamp for immutable provenance; later re-fetches should create a new dated record. */
  retrievedAt?: string;
  addedAt: string;
}

export interface SkillKnowledgeSite {
  readonly id: Id;
  title: string;
  url: string;
  llmsTxtUrl?: string;
  llmsFullTxtUrl?: string;
  rawMarkdownUrl?: string;
  kind: "llms-txt" | "github-raw" | "roadmap" | "tutorial" | "labs" | "docs";
  topics?: string[];
  description?: string;
}

export interface Skill {
  readonly id: Id;
  name: string;
  description: string;
  /** Prompt/instruction text injected when the skill is active. */
  instructions: string;
  /** Which provider instruction folders this skill syncs to. */
  targets: ("agents" | "claude" | "gemini")[];
  builtin: boolean;
  /** Optional Skill Factory organization metadata. */
  category?: "engineering" | "design" | "media" | "research" | "social" | "automation" | "security" | "general";
  tags?: string[];
  /** Specialized engineering / team role slug (e.g. "system-architect", "frontend-engineer"). */
  roleSlug?: string;
  /** Approved external documentation, llms.txt & tutorial knowledge sites accessible by agents using this skill. */
  knowledgeSites?: SkillKnowledgeSite[];
  autoGenerated?: boolean;
  /** Original imported format when imported from a file (e.g. "md", "txt", "pdf", "json"). */
  sourceFormat?: string;
  /** Attached/source skill files stored in Skill Factory (.md, .txt, .pdf, etc.). */
  files?: SkillFileAttachment[];
  /** Small text-only learning provenance; raw video, audio, screen frames, and recordings are not retained. */
  learning?: import("./skills").SkillLearningProvenance;
  createdAt?: string;
  updatedAt?: string;
}

export interface McpServer {
  readonly id: Id;
  name: string;
  transport: "stdio" | "http" | "sse";
  command?: string;
  args: string[];
  url?: string;
  headers?: Record<string, string>;
  env: Record<string, string>;
  enabled: boolean;
  description?: string;
}

export interface ProviderAccount {
  readonly id: Id;
  provider: ProviderId;
  label: string;
  /** "oauth" uses the CLI's own login; "api-key" stores a key. */
  kind: "oauth" | "api-key" | "none";
  apiKey?: string;
  /** Non-secret provider tenant/account identifier (for example Cloudflare account ID). */
  accountId?: string;
  email?: string;
  plan?: string;
  /** Higher = used first when pool strategy is "fill-first". */
  priority: number;
  status: "connected" | "needs-login" | "limited" | "error" | "unknown";
  statusMessage?: string;
  usage?: {
    usedPct: number;
    resetAt?: string;
    detail?: string;
  };
  createdAt: string;
}

/**
 * Local UI + privacy preferences for OpenCrew, stored per install and never sent to a server.
 */
export interface AppSettings {
  sendShortcut: "enter" | "mod-enter";
  chatSort: "manual" | "recent" | "unread";
  unreadInGroup: boolean;
  showAgentSteps: boolean;
  compactMessageActions: boolean;
  openExternalLinksIn: "default-browser" | "opencrew";
  linkAnalyticsToAccount: boolean;
  loadRemoteContent: boolean;
  blurEffects: boolean;
  theme: "system" | "light" | "dark";
  /** Coordinated app-wide surface, text, icon, and accent palette. */
  colorPalette: "violet" | "rose-gold" | "emerald" | "crimson-rose";
  /** Appearance customization for OpenCrew Settings > Appearance. */
  logoColor: string;
  chatColor: string;
  bubbleStyle: "solid" | "gradient" | "tinted";
  chatBackground: "default" | "tinted" | "subtle-grid";
  backdrop: string;
  language: string;
  interfaceSize: number;
  /** Notifications (Settings > Notifications). */
  notificationMode: "all" | "needs-me" | "nothing";
  agentNotifications: Record<string, "all" | "needs-me" | "nothing">;
  desktopNotifications: boolean;
  showMessagePreview: boolean;
  completionSound: "classic" | "chime" | "off";
  actionSounds: "off" | "subtle";
  /** Voice & Spoken replies (Settings > Voice). */
  dictationModel: string;
  dictationLanguage: string;
  voicePauseSeconds: number;
  spokenRepliesModel: string;
  readRepliesAloud: boolean;
  ttsVoice: string;
  ttsSpeed: number;
  /** App behavior (Settings > App behavior). */
  launchAtLogin: boolean;
  restoreLastWorkspace: boolean;
  fastServerConnect: boolean;
  keepRunningInBackground: boolean;
  keepAwake: boolean;
  keepAwakeOnBattery: boolean;
  /** Dynamic Island & Agent Dock (Settings > Dynamic Island / Agent dock). */
  dynamicIslandEnabled: boolean;
  dynamicIslandIdle: boolean;
  dynamicIslandMultiDisplay: boolean;
  dynamicIslandWidth: number;
  agentDockEnabled: boolean;
  agentDockPosition: "above-apps" | "inside-window";
  agentDockEdge: "right" | "left";
  agentDockSize: number;
  agentDockAutoHide: boolean;
  agentDockEdgeStrip: boolean;
  agentDockShowFinished: boolean;
  agentDockShowUnread: boolean;
  /** Updates & Rail pinning. */
  updateTrack: "stable" | "beta";
  autoDownloadUpdates: boolean;
  autoInstallUpdates: boolean;
  allowMemberUpdates: boolean;
  pinnedNavItems: string[];
  /** "fill-first" drains one account; "spread" uses the account with most headroom. */
  accountPoolStrategy: "fill-first" | "spread";
  maxAccountCount: number;
  autoContinue: boolean;
  maxContinuations: number;
  noProgressTurnLimit: number;
  defaultProvider: ProviderId;
  defaultModel: string;
  workspacesRoot: string;
  serverPort: number;
  allowAgentNetwork: boolean;
  autoPruneSingleTurnChats: boolean;
  autoConnectBrowser: boolean;
  reaEnabled: boolean;
  reaCommand: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  sendShortcut: "enter",
  chatSort: "recent",
  unreadInGroup: true,
  showAgentSteps: true,
  compactMessageActions: true,
  openExternalLinksIn: "default-browser",
  linkAnalyticsToAccount: false,
  loadRemoteContent: false,
  blurEffects: true,
  theme: "dark",
  colorPalette: "violet",
  logoColor: "#c4b5fd",
  chatColor: "#db2777",
  bubbleStyle: "solid",
  chatBackground: "default",
  backdrop: "none",
  language: "system",
  interfaceSize: 100,
  notificationMode: "all",
  agentNotifications: {},
  desktopNotifications: true,
  showMessagePreview: true,
  completionSound: "classic",
  actionSounds: "off",
  dictationModel: "browser-speech",
  dictationLanguage: "auto",
  voicePauseSeconds: 1.5,
  spokenRepliesModel: "browser-tts",
  readRepliesAloud: false,
  ttsVoice: "default",
  ttsSpeed: 1,
  launchAtLogin: false,
  restoreLastWorkspace: true,
  fastServerConnect: true,
  keepRunningInBackground: false,
  keepAwake: true,
  keepAwakeOnBattery: false,
  dynamicIslandEnabled: false,
  dynamicIslandIdle: true,
  dynamicIslandMultiDisplay: true,
  dynamicIslandWidth: 100,
  agentDockEnabled: false,
  agentDockPosition: "above-apps",
  agentDockEdge: "right",
  agentDockSize: 100,
  agentDockAutoHide: false,
  agentDockEdgeStrip: false,
  agentDockShowFinished: true,
  agentDockShowUnread: false,
  updateTrack: "stable",
  autoDownloadUpdates: true,
  autoInstallUpdates: false,
  allowMemberUpdates: true,
  pinnedNavItems: ["teams", "task-rooms", "workflows", "threads", "skills", "usage", "library", "browser", "copilot"],
  accountPoolStrategy: "fill-first",
  maxAccountCount: 100,
  autoContinue: true,
  maxContinuations: 30,
  noProgressTurnLimit: 3,
  defaultProvider: "opencode",
  defaultModel: "opencode/big-pickle",
  workspacesRoot: "",
  serverPort: 4777,
  allowAgentNetwork: true,
  autoPruneSingleTurnChats: true,
  autoConnectBrowser: true,
  reaEnabled: true,
  reaCommand: "npx -y rea-agents@latest",
};

export interface UserProfile {
  name: string;
  handle: string;
  avatar: string;
  inviteCode: string;
  licensePlan: "personal" | "starter" | "team";
  credits: number;
  freeCredits: number;
  creditActivity: CreditLedgerEntry[];
  mobileDevices: MobileDeviceEntry[];
}

export interface CreditLedgerEntry {
  readonly id: Id;
  title: string;
  source: string;
  delta: number;
  at: string;
}

export interface MobileDeviceEntry {
  readonly id: Id;
  name: string;
  platform: "ios" | "android" | "watch";
  pairedAt: string;
  lastSeenAt?: string;
}

export interface ServerConnection {
  readonly id: Id;
  name: string;
  url: string;
  color: string;
  local: boolean;
  connected: boolean;
}

export interface UsageProviderSummary {
  provider: ProviderId;
  name: string;
  costUsd: number;
  tokens: number;
  sharePct: number;
}

export interface UsageDailyPoint {
  date: string;
  totalCostUsd: number;
  totalTokens: number;
  byProvider: Record<string, { costUsd: number; tokens: number }>;
}

export interface UsageBreakdownRow {
  key: string;
  label: string;
  sublabel?: string;
  costUsd: number;
  sharePct: number;
  tokens: number;
}

export interface UsageReport {
  days: number;
  totalCostUsd: number;
  totalTokens: number;
  sessionCount: number;
  providers: UsageProviderSummary[];
  daily: UsageDailyPoint[];
  totals: {
    tokensWithoutCacheReads: number;
    processedWithCacheReads: number;
    cachedInput: number;
    uncachedInput: number;
    cacheCreation: number;
    output: number;
    userMessages: number;
    assistantMessages: number;
  };
  breakdown: {
    model: UsageBreakdownRow[];
    agent: UsageBreakdownRow[];
    day: UsageBreakdownRow[];
    skill: UsageBreakdownRow[];
  };
  profileStats: {
    tokensPastYear: number;
    peakDayTokens: number;
    peakDayDate: string | null;
    messagesPastYear: number;
    currentStreakDays: number;
    longestStreakDays: number;
    longestStreakRange: string | null;
    activeDaysPastYear: number;
    heatmap: { date: string; count: number; tokens: number; level: 0 | 1 | 2 | 3 | 4 }[];
    mostUsedProvider: { provider: string; sharePct: number } | null;
    topModel: string | null;
    busiestDay: string | null;
    mostActiveTeammates: { agentId: string; name: string; avatar: string; color: string; tokens: number }[];
  };
}

export type LibraryCategory = "image" | "document" | "spreadsheet" | "code" | "media" | "other";

export interface LibraryFile {
  readonly id: Id;
  name: string;
  path: string;
  agentId: Id;
  agentName: string;
  agentAvatar: string;
  agentColor: string;
  category: LibraryCategory;
  ext: string;
  mime: string;
  size: number;
  modifiedAt: string;
  folder: string;
  source: "workspace" | "attachment";
  previewUrl?: string;
}

export interface LibraryListing {
  files: LibraryFile[];
  counts: {
    all: number;
    recent: number;
    unfoldered: number;
    image: number;
    document: number;
    spreadsheet: number;
    code: number;
    media: number;
    other: number;
  };
  byAgent: { agentId: Id; name: string; avatar: string; color: string; count: number }[];
}

export interface ActivityEvent {
  readonly id: Id;
  kind: string;
  agentId?: Id;
  conversationId?: Id;
  taskId?: Id;
  summary: string;
  at: string;
  data?: Record<string, unknown>;
}

export interface WorkspaceFile {
  path: string;
  name: string;
  dir: boolean;
  size: number;
  modifiedAt: string;
}

/**
 * Derives crisp, specialized task badges for an agent from its role & active skills.
 * Shared across server workspace generation and frontend UI cards/modals.
 */
export function defaultSpecializedTasksForRole(role: string, skills: string[] = []): string[] {
  const lower = role.toLowerCase();
  const tasks: string[] = [];
  if (/reverse|rea/.test(lower) || skills.includes("skill_rea_reverse_engineer")) {
    tasks.push("App & bundle teardown (REA)", "Network & API protocol mapping", "Clean-room feature reimplementation");
  }
  if (/devops|infra|sre|platform|deploy/.test(lower)) {
    tasks.push("CI/CD pipeline & build checks", "Runtime & server health diagnostics", "Environment & deployment automation");
  }
  if (/review|audit|security/.test(lower) || skills.includes("skill_security_audit")) {
    tasks.push("PR diff & regression review", "Security & boundary audits", "Race-condition & data-loss checks");
  }
  if (/front|ui|ux|design|web/.test(lower) || skills.includes("skill_frontend")) {
    tasks.push("Responsive UI component builds", "Design polish & visual QA", "Accessibility & keyboard audits");
  }
  if (/research|analyst|brief|strategy/.test(lower) || skills.includes("skill_research")) {
    tasks.push("Sourced web research briefs", "Competitive & technical teardowns", "Primary-source verification");
  }
  if (/social|media|content|creator|higgsfield|marketing/.test(lower) || skills.includes("skill_higgsfield_social")) {
    tasks.push("AI video & image generation", "Multi-channel social publishing");
  }
  if (/full[- ]?stack|backend|engineer|architect/.test(lower)) {
    tasks.push("End-to-end feature delivery", "API & database architecture", "Integration test suites");
  }
  if (/data|sql|duckdb|bi|analytics|etl/.test(lower)) {
    tasks.push("DuckDB / SQL exploratory profiling", "Schema & join integrity audits", "Reproducible charts & insight briefs");
  }
  if (/account|finance|ledger|bookkeep|controller|cfo|reconcil|tax/.test(lower)) {
    tasks.push("Double-entry ledger & journal authoring", "Trial balance & bank reconciliation", "P&L / Balance Sheet close gates");
  }
  if (/graphic|brand|creative|visual|figma|canva|blender|illustrator|3d/.test(lower)) {
    tasks.push("Brand token & multi-format vector design", "WCAG contrast & anti-slop visual critique", "Figma, Canva & Blender 3D asset QA");
  }
  if (/seo|aeo|geo|aao|whatsapp|analytics|ga4|ugc|media buyer|channel|social/.test(lower)) {
    tasks.push("Multi-channel social & Meta/TikTok growth", "Technical SEO, JSON-LD & llms.txt AEO/GEO", "GA4 attribution, CAPI & WhatsApp funnels");
  }
  if (/qa|test|browser|automat/.test(lower) || skills.includes("skill_browser")) {
    tasks.push("Live browser verification & DOM QA");
  }
  if (tasks.length === 0) {
    tasks.push("Feature implementation & fixes", "Code review & test verification", "Research & technical briefs");
  }
  return Array.from(new Set(tasks)).slice(0, 5);
}

// ---------------------------------------------------------------------------
// Agent Teams & AI Engineering Harness Models
// ---------------------------------------------------------------------------

export type TeamDomain =
  | "software-engineering"
  | "data-analysis"
  | "accounting"
  | "graphic-design"
  | "social-media-marketing"
  | "video-production"
  | "custom";

/** Shared, persistent channel context for the YouTube production pipeline. */
export interface YouTubeChannelBrief {
  channel_name: string;
  niche: string;
  target_audience: {
    demographics: string;
    pain_points: string;
    knowledge_level: string;
    language: string;
    tone_and_style: string;
    video_format: string;
  };
  constraints: {
    budget: string;
    time_per_video: string;
    equipment: string;
    team_size: string;
  };
  benchmarks: {
    avg_views: string;
    avg_ctr: string;
    avg_avd: string;
    top_performing_videos: string[];
    past_learnings: string[];
  };
}

export const DEFAULT_YOUTUBE_CHANNEL_BRIEF: YouTubeChannelBrief = {
  channel_name: "",
  niche: "",
  target_audience: {
    demographics: "",
    pain_points: "",
    knowledge_level: "",
    language: "",
    tone_and_style: "",
    video_format: "",
  },
  constraints: {
    budget: "",
    time_per_video: "",
    equipment: "",
    team_size: "",
  },
  benchmarks: {
    avg_views: "",
    avg_ctr: "",
    avg_avd: "",
    top_performing_videos: [],
    past_learnings: [],
  },
};

export interface TeamCategoryInfo {
  id: TeamDomain;
  label: string;
  description: string;
}

export const TEAM_CATEGORIES: TeamCategoryInfo[] = [
  {
    id: "software-engineering",
    label: "Software Engineering",
    description: "14 specialized engineering & DevRel roles with SKILL.md specs, llms.txt & interactive knowledge bases.",
  },
  {
    id: "data-analysis",
    label: "Data Analysis",
    description: "SQL profiling, DuckDB/warehouse pipelines, fact reconciliation & executive insights.",
  },
  {
    id: "accounting",
    label: "Accounting & Finance",
    description: "Double-entry Beancount ledgers, bank & Stripe/Xero/QuickBooks tie-outs & close gates.",
  },
  {
    id: "graphic-design",
    label: "Graphic Design & Brand",
    description: "Brand design tokens, Figma/Canva/Blender/Higgsfield pipelines & P0-P3 visual critique.",
  },
  {
    id: "social-media-marketing",
    label: "Social Media Marketing & Managing",
    description: "Organic social channels, Meta/TikTok Paid Ads, WhatsApp funnels, Technical SEO, AEO/GEO, Agentic Discovery, UGC & GA4 attribution.",
  },
  {
    id: "video-production",
    label: "YouTube Video Production",
    description: "A sequential six-stage YouTube pipeline for ideation, packaging, retention, fact-checking, scripting, and post-publish performance learning, with human approval gates.",
  },
  {
    id: "custom",
    label: "Custom Teams",
    description: "User-defined specialist crews with iterative quality loops.",
  },
];

export type TeamMemberRole = "orchestrator" | "builder" | "validator" | "reviewer" | "specialist";

export type TeamRunPhase =
  | "context"
  | "orchestrate"
  | "create"
  | "trial-error"
  | "validate"
  | "recheck"
  | "quality-gate"
  | "video-stage"
  | "approval"
  | "completed"
  | "failed"
  | "cancelled";

export interface TeamAiPrinciples {
  contextStrategy: string;
  loopMode: "create-trial-validate-recheck" | "evaluator-optimizer" | "orchestrator-workers";
  harnessRules: string[];
  orchestratorPolicy: string;
  maxRounds: number;
  qualityThreshold: number;
}

export interface TeamOnlineResource {
  readonly id: Id;
  title: string;
  kind: "skill-repo" | "github-reference" | "public-api" | "mcp-server" | "connector" | "gitlab-tool" | "github-tool";
  sourceUrl: string;
  license?: string;
  description: string;
  category: "engineering" | "data" | "accounting" | "design" | "media" | "social" | "ai-principles";
  mcpId?: string;
  composioSlug?: string;
  skillId?: string;
  installCommand?: string;
  tags?: string[];
}

export interface TeamMember {
  agentId: Id;
  teamRole: TeamMemberRole;
  responsibility: string;
  connectors: string[];
  focusSkillIds: string[];
}

export interface AgentTeam {
  readonly id: Id;
  name: string;
  slug: string;
  domain: TeamDomain;
  /** Explicit top-level Team Category label under the Teams main section. */
  category?: string;
  description: string;
  icon: string;
  color: string;
  builtin: boolean;
  conversationId: Id;
  members: TeamMember[];
  principles: TeamAiPrinciples;
  /** Optional persistent shared context for domain-specific team workflows. */
  channelBrief?: YouTubeChannelBrief;
  resources: TeamOnlineResource[];
  qualityChecklist: string[];
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
}

export interface TeamRunEntry {
  readonly id: Id;
  round: number;
  phase: TeamRunPhase;
  agentId: Id;
  agentName: string;
  teamRole: TeamMemberRole;
  summary: string;
  output?: string;
  verdict?: "pass" | "needs-fix" | "warn";
  score?: number;
  issues?: string[];
  /** Stage identity for the sequential YouTube production pipeline. */
  stageId?: string;
  stageTitle?: string;
  approvalStatus?: "pending" | "approved" | "revision-requested";
  humanFeedback?: string;
  at: string;
}

export interface TeamRun {
  readonly id: Id;
  teamId: Id;
  conversationId: Id;
  goal: string;
  status: "running" | "waiting-approval" | "passed" | "needs-attention" | "failed" | "cancelled";
  currentRound: number;
  maxRounds: number;
  currentPhase: TeamRunPhase;
  /** Current YouTube pipeline stage; stageOutputs stores handoffs and revisions keyed as stage_1... */
  currentStageId?: string;
  /** Persisted latest handoff packets keyed by stage_1 through stage_6. */
  stageOutputs?: Record<string, string>;
  /** Human approval notes, idea selection, and packaging lock for each approved stage. */
  stageApprovals?: Record<string, string>;
  awaitingPerformanceData?: boolean;
  performanceData?: string;
  learningUpdates?: string[];
  qualityScore?: number;
  lessonsLearned: string[];
  entries: TeamRunEntry[];
  finalReport?: string;
  startedAt: string;
  finishedAt?: string;
}