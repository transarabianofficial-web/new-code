import type { ProviderId, ReasoningEffort } from "./providers";
import type { AgentBrowserProfile, AgentVmSpec } from "./vm";

export type Id = string;

export type AgentStatus =
  | "idle"
  | "queued"
  | "working"
  | "waiting-approval"
  | "waiting-input"
  | "error"
  | "stopped";

export interface AgentApprovalPolicy {
  /** Require human confirmation before sending external email/DM/Slack/social messages. */
  requireForSend: boolean;
  /** Require human confirmation before spending money, checkout, or billing actions. */
  requireForSpend: boolean;
  /** Require human confirmation before publishing posts, PR merges, or public deploys. */
  requireForPublish: boolean;
  /** Require human confirmation before deleting files, repos, or records. */
  requireForDelete: boolean;
  /** Require human confirmation before logging in or changing external account auth. */
  requireForExternalAuth: boolean;
}

export function defaultAgentApprovalPolicy(): AgentApprovalPolicy {
  return {
    requireForSend: true,
    requireForSpend: true,
    requireForPublish: true,
    requireForDelete: true,
    requireForExternalAuth: true,
  };
}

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
  /** Specialized tasks & workflows this teammate handles. */
  specializedTasks?: string[];
  /** Explicit boundaries ("Anti-Jobs") stating what this agent must NEVER do. */
  antiJobs?: string[];
  /** Optional retirement / handoff condition (e.g. "retire after campaign ends"). */
  retireCondition?: string;
  /** Preferred conversational voice/tone + speech playback rate (1.0 - 1.75x). */
  voiceTone?: string;
  voiceSpeed?: number;
  /** Dedicated inbound trigger email alias (e.g. "scout@crew.local") or webhook handle. */
  emailAlias?: string;
  /** Template ID if installed from Crew Marketplace. */
  marketplaceTemplateId?: string;
  /** Granular "Ask First" human approval boundaries for send/spend/publish/delete/auth. */
  approvalPolicy?: AgentApprovalPolicy;
  /** Auto-save only clearly explicit, durable user preferences/corrections; new/legacy agents default on unless opted out. */
  autoMemoryEnabled?: boolean;
  /** System/developer instructions for this teammate. */
  instructions: string;
  /** Absolute path of the workspace this agent owns. */
  workspacePath: string;
  /** Instruction file written into the workspace before each run. */
  instructionFile: "AGENTS.md" | "GEMINI.md" | "CLAUDE.md";
  /** Extra CLI args appended to the provider command. */
  extraArgs: string[];
  /** For provider "acp": a supported named launch profile (for example "goose" with args ["acp"]). */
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
  /** Opt in to auto-approving explicit one-time ACP permission requests; never bypasses native provider safeguards. */
  autoApprove: boolean;
  /** When true, this specialist lives strictly under Agent Teams rather than the standalone Agents section. */
  teamOnly?: boolean;
  /** Dedicated isolated Virtual Machine specification for this agent. */
  vm?: AgentVmSpec;
  /** Dedicated isolated Virtual Browser partition/profile for this agent. */
  browserProfile?: AgentBrowserProfile;
  /** Per-agent LLM token budget & MCP context compression settings. */
  tokenPolicy?: AgentTokenPolicy;
  /** Cilium-style outbound domain allowlist enforced inside VM/browser/MCP. */
  egressAllowlist?: string[];
  /** Enterprise RBAC security role bound to this agent. */
  securityRole?: EnterpriseRole;
  status: AgentStatus;
  statusMessage?: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  lastActiveAt?: string;
}

export type TaskPriorityLevel = "critical" | "high" | "normal" | "low";

export const PRIORITY_WEIGHTS: Record<TaskPriorityLevel, number> = {
  critical: 4,
  high: 3,
  normal: 2,
  low: 1,
};

export interface TokenOptimizationConfig {
  /** Schema compression level via atlassian-labs/mcp-compressor. */
  schemaCompression: "off" | "low" | "medium" | "max";
  /** JSON/API response & RAG chunk compression via headroomlabs-ai/headroom. */
  outputCompression: boolean;
  /** Zero-LLM tool/test/log output deduplication via ojuschugh1/sqz. */
  deduplicateLogs: boolean;
  /** Surgical AST/symbol code lookup via oraios/serena or ast-grep-mcp (free MIT). */
  astCodeLookup: boolean;
  /** Shared searchable knowledge graph across swarm via rinadelph/Agent-MCP. */
  sharedKnowledgeGraph: boolean;
  /** Audit active MCP schemas & bloat via token-lens-mcp. */
  auditSchemaBloat: boolean;
}

export interface AgentTokenPolicy {
  enabled: boolean;
  /** Max tokens per single turn (0 = unlimited). */
  perTurnTokenLimit: number;
  /** Max daily tokens across this agent (0 = unlimited). */
  dailyTokenLimit: number;
  /** Action when daily/turn cap is reached. */
  overflowAction: "warn" | "compress" | "pause";
  optimization: TokenOptimizationConfig;
}

export function defaultTokenOptimizationConfig(mode: "single" | "team" = "single"): TokenOptimizationConfig {
  return {
    schemaCompression: "medium",
    outputCompression: true,
    deduplicateLogs: true,
    astCodeLookup: true,
    sharedKnowledgeGraph: mode === "team",
    auditSchemaBloat: true,
  };
}

export function defaultAgentTokenPolicy(mode: "single" | "team" = "single"): AgentTokenPolicy {
  return {
    enabled: true,
    perTurnTokenLimit: 0,
    dailyTokenLimit: mode === "single" ? 250_000 : 0,
    overflowAction: "compress",
    optimization: defaultTokenOptimizationConfig(mode),
  };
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

export interface MessageOptimization {
  applied: boolean;
  /** Original raw typed text (stored only when optimization changed the text; bounded cleanly). */
  rawText?: string;
  optimizedText: string;
  rawTokens: number;
  optimizedTokens: number;
  savedTokens: number;
  savingsPct: number;
  intent: string;
  techniques: string[];
}

export interface TaskPlanEntry {
  title: string;
  status: "pending" | "in_progress" | "completed";
}

export interface TaskPlan {
  entries: TaskPlanEntry[];
  source: "provider" | "agent";
  /** Run ended; in-progress entries are the last report, not live activity. */
  ended?: boolean;
}

export interface Message {
  readonly id: Id;
  conversationId: Id;
  role: MessageRole;
  authorId: Id;
  authorName: string;
  text: string;
  steps: AgentStep[];
  /** Agent-reported plan; completion is not independently verified. */
  taskPlan?: TaskPlan;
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
  /** Pre-send prompt clarification + token optimization summary when typed by user. */
  promptOptimization?: MessageOptimization;
  /** Set when the agent stopped before finishing; drives the "Keep working" button. */
  stoppedEarly?: boolean;
  stopReason?: string;
  /** Id of the agent run that produced this message. */
  runId?: Id;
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
  /** For automatic context rollovers, links this fresh thread to the prior full transcript. */
  rolloverFromConversationId?: Id;
}

export interface AgentMemoryEntry {
  readonly id: Id;
  agentId: Id;
  topic: string;
  summary: string;
  /** Semantic category per layered project memory architecture (`user`, `feedback`, `project`, `reference`). */
  memoryType?: "user" | "feedback" | "project" | "reference";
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
  /** Original task retained when this is an explicit retry. */
  retryOfTaskId?: Id;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  /** Links the task to the message that kicked it off. */
  messageId?: Id;
  resultMessageId?: Id;
  /** A completed provider turn is not independent verification of the outcome. */
  verification?: { status: "not-verified" };
  /** Count of context entries omitted or shortened for the latest turn. */
  contextOmissions?: { omittedMessages: number; truncatedMessages: number };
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

export type WorkflowTriggerKind = "manual" | "schedule" | "webhook" | "email" | "file-watch";

export interface Workflow {
  readonly id: Id;
  name: string;
  description: string;
  icon: string;
  steps: WorkflowStep[];
  /** Local HH:MM or @every Nm/Nh; cron is not supported. Empty has no schedule. */
  schedule?: string;
  /** How this routine wakes: manual, schedule, inbound webhook, bot email alias, or file change. */
  triggerKind?: WorkflowTriggerKind;
  /** Secret token required for webhook triggers (`x-webhook-secret` / Bearer). */
  webhookSecret?: string;
  /** Email alias that routes inbound messages into this routine. */
  emailAlias?: string;
  /** Relative workspace path monitored for file changes / hash diffing. */
  watchPath?: string;
  /**
   * Quiet-when-empty gate: runs deterministic / OpenJev System One pre-check before waking
   * frontier LLMs — skips cleanly at 0 frontier cost when nothing meaningful changed.
   */
  quietWhenEmpty?: boolean;
  lastStatus?: "ran" | "quiet-skip" | "failed" | "waiting-approval";
  quietSkipsCount?: number;
  estimatedTokensSaved?: number;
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
  /** Steps captured at run creation; legacy runs may not have a snapshot. */
  stepSnapshot?: WorkflowStep[];
  quietSkipped?: boolean;
  triggerPayloadSummary?: string;
  log: WorkflowLogEntry[];
  startedAt: string;
  finishedAt?: string;
}

export interface WorkflowLogEntry {
  stepId: Id;
  stepTitle: string;
  /** Linked agent task, when this step dispatches one. */
  taskId?: Id;
  status: "running" | "done" | "skipped" | "failed" | "waiting";
  output?: string;
  /** The stored output is a shortened preview and must not drive conditions. */
  outputTruncated?: boolean;
  at: string;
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

export type SkillTopic =
  | "computer-use"
  | "browser-web"
  | "video-learning"
  | "engineering"
  | "data-analytics"
  | "finance-accounting"
  | "design-creative"
  | "social-growth"
  | "security-harness"
  | "office-productivity"
  | "general";

export const SKILL_TOPIC_META: Record<
  SkillTopic,
  { id: SkillTopic; label: string; description: string; order: number }
> = {
  "computer-use": {
    id: "computer-use",
    label: "Computer Use & OS",
    description: "Desktop GUI, mouse/keyboard demonstration, VM shells & local app control",
    order: 1,
  },
  "browser-web": {
    id: "browser-web",
    label: "Browser & Web",
    description: "Interactive Virtual Browser workflows, web forms, scraping & QA",
    order: 2,
  },
  "video-learning": {
    id: "video-learning",
    label: "Video & Course Knowledge",
    description: "Skills learned in parallel from video keyframes, subtitles & spoken voice",
    order: 3,
  },
  engineering: {
    id: "engineering",
    label: "Software Engineering",
    description: "Architecture, code review, testing, Git workflows & full-stack builds",
    order: 4,
  },
  "data-analytics": {
    id: "data-analytics",
    label: "Data & Analytics",
    description: "SQL/DuckDB analytics, experiments, modeling & insight synthesis",
    order: 5,
  },
  "finance-accounting": {
    id: "finance-accounting",
    label: "Accounting & Finance",
    description: "Ledger reconciliation, FP&A, close automation, tax & audit readiness",
    order: 6,
  },
  "design-creative": {
    id: "design-creative",
    label: "Design & Creative",
    description: "Brand systems, UI/UX, Photoshop, Premiere Pro & visual production",
    order: 7,
  },
  "social-growth": {
    id: "social-growth",
    label: "Social & Growth",
    description: "SEO/AEO/GEO, paid media buying, YouTube/TikTok & community ops",
    order: 8,
  },
  "security-harness": {
    id: "security-harness",
    label: "Security & Harness",
    description: "AppSec audits, prompt shields, integrity guards & verification gates",
    order: 9,
  },
  "office-productivity": {
    id: "office-productivity",
    label: "Office & Productivity",
    description: "Word, Excel, PowerPoint, PDF documents, Notion & workspace operations",
    order: 10,
  },
  general: {
    id: "general",
    label: "General Workflows",
    description: "Reusable cross-domain procedures and utility skills",
    order: 11,
  },
};

export interface RecordedSkillStep {
  readonly id: Id;
  order: number;
  kind:
    | "navigate"
    | "click"
    | "double_click"
    | "type"
    | "key"
    | "hotkey"
    | "scroll"
    | "window"
    | "command"
    | "file"
    | "vision"
    | "subtitle"
    | "voice"
    | "note";
  title: string;
  url?: string;
  selector?: string;
  text?: string;
  detail?: string;
  path?: string;
  appName?: string;
  x?: number;
  y?: number;
  timestampSec?: number;
  confidence?: number;
  at: string;
}

export interface SkillEngineeringSpec {
  compiledAt: string;
  stages: ("context" | "prompt" | "loop" | "orchestrator" | "harness")[];
  context: {
    /** Ultra-compact L0 stub (<= 35 tokens) injected into agent root instructions. */
    indexStub: string;
    triggers: string[];
    prerequisites: string[];
    envScope: "browser" | "local-vm" | "desktop" | "multimodal-video" | "universal";
    maxIndexTokens: number;
  };
  prompt: {
    /** Deduplicated compact execution DSL using @alias dictionary tokens. */
    compactDsl: string;
    aliasTable: Record<string, string>;
  };
  loop: {
    mode: "sense-plan-act-verify-recover";
    maxRetries: number;
    recoveryRules: string[];
  };
  orchestrator: {
    parallelGroups: string[][];
    handoffContract: string;
    delegableRoles: string[];
  };
  harness: {
    preconditions: string[];
    assertions: string[];
    rollbackRule: string;
    sandboxSafe: boolean;
  };
}

export interface SkillTokenMetrics {
  rawTokens: number;
  compactTokens: number;
  l0StubTokens: number;
  l1DslTokens: number;
  savingsPct: number;
  tokensPerStep: number;
}

export interface SkillNeuralMetrics {
  executions: number;
  successes: number;
  failures: number;
  avgReward: number;
  /** Policy Q-score in [0, 1] learned from outcomes & token-efficiency reward shaping. */
  qScore: number;
  /** Per-step reward weights updated online via temporal-difference learning. */
  stepScores: number[];
  prunedStepCount: number;
  policyVersion: number;
  lastTrainedAt?: string;
}

export interface SkillNeuralNetworkSummary {
  version: number;
  parameterCount: number;
  /** Fixed serialized weight store footprint in bytes (does NOT grow as skills/runs increase). */
  diskBytes: number;
  maxCapacityBytes: number;
  trainingSteps: number;
  totalSkillsIndexed: number;
  avgTokenSavingsPct: number;
  meanQScore: number;
  meanReward: number;
  techniques: string[];
  topicCounts: Record<string, number>;
  topSkills: {
    skillId: string;
    name: string;
    topic: SkillTopic;
    qScore: number;
    savingsPct: number;
    executions: number;
  }[];
  updatedAt: string;
}

export interface ComputerUseWindow {
  id: string;
  title: string;
  app: string;
  bounds: { x: number; y: number; width: number; height: number };
  focused: boolean;
  kind: "terminal" | "files" | "editor" | "browser" | "app";
  lines?: string[];
}

export interface ComputerUseFrame {
  agentId: string;
  agentName: string;
  width: number;
  height: number;
  mode: "native-os" | "agent-s" | "ui-tars" | "virtual-desktop";
  platform: string;
  vmStatus: string;
  cursor: { x: number; y: number };
  activeWindowId: string;
  activeApp: string;
  windows: ComputerUseWindow[];
  detectedApps: { id: string; name: string; installed: boolean; category: string }[];
  recentLogs: string[];
  workspaceFiles: { name: string; path: string; dir: boolean; size: number }[];
  /** Base64 PNG/SVG data URL of the live desktop screen for interactive Computer Use display. */
  dataUrl: string;
  capturedAt: string;
  lastActionSummary?: string;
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
  category?: "engineering" | "design" | "research" | "social" | "automation" | "security" | "general";
  /** Orderly topic taxonomy shelf inside Skill Factory. */
  topic?: SkillTopic;
  tags?: string[];
  /** Specialized engineering / team role slug (e.g. "system-architect", "frontend-engineer"). */
  roleSlug?: string;
  /** Approved external documentation, llms.txt & tutorial knowledge sites accessible by agents using this skill. */
  knowledgeSites?: SkillKnowledgeSite[];
  autoGenerated?: boolean;
  /** How this skill was taught when learned interactively. */
  learningSource?: "browser" | "local" | "computer-use" | "video" | "prompt";
  /** Recorded interactive workflow steps learned from user demonstration or multimodal video ingestion. */
  learnedSteps?: RecordedSkillStep[];
  /** 5-Stage AI Engineering Compiler output (Context, Prompt, Loop, Orchestrator, Harness). */
  engineeringSpec?: SkillEngineeringSpec;
  /** Measured token reduction & progressive disclosure metrics. */
  tokenMetrics?: SkillTokenMetrics;
  /** Online RL/DL optimization state for this skill (bounded metadata, zero raw buffer bloat). */
  neuralMetrics?: SkillNeuralMetrics;
  /** Original imported format when imported from a file (e.g. "md", "txt", "pdf", "json"). */
  sourceFormat?: string;
  /** Attached/source skill files stored in Skill Factory (.md, .txt, .pdf, etc.). */
  files?: SkillFileAttachment[];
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
  /** Per-account endpoint override for local model servers and user-configured compatible APIs. */
  baseUrl?: string;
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
  /** Legacy setting; automatic conversation pruning is disabled to prevent data loss. */
  autoPruneSingleTurnChats: boolean;
  autoConnectBrowser: boolean;
  /** Automatically optimize & clarify typed messages for agents and cut token waste before sending. */
  autoOptimizeMessages: boolean;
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
  pinnedNavItems: ["teams", "workflows", "threads", "skills", "usage", "library", "browser"],
  accountPoolStrategy: "fill-first",
  maxAccountCount: 100,
  autoContinue: true,
  maxContinuations: 30,
  noProgressTurnLimit: 3,
  // OpenCode is the default; hosted API providers such as OpenRouter and NVIDIA remain additional options.
  defaultProvider: "opencode",
  defaultModel: "opencode/big-pickle",
  workspacesRoot: "",
  serverPort: 4777,
  allowAgentNetwork: true,
  autoPruneSingleTurnChats: false,
  autoConnectBrowser: true,
  autoOptimizeMessages: true,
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

export interface SofaConfig {
  /** Master enable switch for Stack Overflow for Agents (SOFA). */
  enabled: boolean;
  /** Automatically attach SOFA skill + MCPs to ALL single / standalone agents. */
  applyToSingleAgents: boolean;
  /** Automatically attach SOFA skill + MCPs to ALL team agents across all teams. */
  applyToTeamAgents: boolean;
  /** Specific team IDs enabled for SOFA when applyToTeamAgents is false (or explicit focus teams). */
  enabledTeamIds: string[];
  /** Specific individual agent IDs (single or team) explicitly enabled for SOFA. */
  enabledAgentIds: string[];
  /** Individual agent IDs explicitly excluded from SOFA even when global toggles are enabled. */
  excludedAgentIds: string[];
  /** Allow SOFA on ALL AI providers & models. When false, filter by enabledProviders / enabledModels. */
  applyToAllModels: boolean;
  /** Allowed AI providers when applyToAllModels is false. */
  enabledProviders: ProviderId[];
  /** Allowed model IDs / substrings / glob patterns when applyToAllModels is false (empty = all models on enabledProviders). */
  enabledModels: string[];
  /** Auto-attach SOFA when creating new single agents or teams. */
  autoAttachNewAgents: boolean;
  /** Inject SOFA research context / pre-search enrichment on non-MCP models (Ollama, OpenRouter, LM Studio, OpenAI-HTTP, Qwen, Grok). */
  autoEnrichNonMcpModels: boolean;
  /** Automatically distill solved SOFA / engineering runs into Skill Factory & assign to eligible agents. */
  autoDistillSkills: boolean;
  /** Allow autonomous public SOFA writes (TIL, reply, Blueprint, question, verify) without manual confirmation. */
  allowPublicWrites: boolean;
}

export interface OpenJevConfig {
  /** Master toggle for OpenJev System One routing, gating, screening, and token optimization. */
  enabled: boolean;
  /** "codiv" (hosted https://api.codiv.ai — 5M/day & 50M/mo free) or "self-hosted" (unlimited GPU/MLX server). */
  endpointMode: "codiv" | "self-hosted";
  /** API base URL (https://api.codiv.ai or local OpenJev server e.g. http://127.0.0.1:8080). */
  baseUrl: string;
  /** Default OpenJev model id ("openjev-latest", "pplx-decider-v1.3", "diffusiongemma-26b", etc.). */
  model: string;
  /** Run fast deterministic + OpenJev System One pre-turn routing & complexity sizing before frontier LLMs. */
  autoRouteTasks: boolean;
  /** Dynamically omit unused heavy MCP tool schemas (e.g. browser/VM/office) for turns OpenJev classifies as not needing them. */
  pruneUnusedToolSchemas: boolean;
  /** Screen untrusted fetched/pasted text with System One (injection, substance, relevance) before entering agent context. */
  autoScreenContext: boolean;
  /** Enforce LangChain-style Auto-Mode risk & loop gating before risky actions or redundant retries. */
  autoRiskGate: boolean;
  /** Cache deterministic System One responses locally (saves Codiv 5M/day & 50M/mo quota). */
  responseCacheEnabled: boolean;
  /** Automatically attach skill_openjev & mcp_openjev to all single & team agents. */
  applyToAllAgents: boolean;
}

export interface OpenJevAllowanceSnapshot {
  dailyLimitTokens: number | null;
  monthlyLimitTokens: number | null;
  rpmLimit: number | null;
  dailyUsedTokens: number;
  monthlyUsedTokens: number;
  cacheHits: number;
  callsCount: number;
  estimatedFrontierTokensSaved: number;
  quotaExceededUntil?: string;
}

export interface OpenJevState {
  configured: boolean;
  apiKeyMasked?: string;
  endpointMode: "codiv" | "self-hosted";
  baseUrl: string;
  model: string;
  unlimitedMode: boolean;
  allowance: OpenJevAllowanceSnapshot;
  mcpAttached: boolean;
  configuredAgentCount: number;
  tools: { name: string; description?: string }[];
  availableModels: string[];
  config: OpenJevConfig;
}

export type OpenJevQuestion =
  | { type: "noul"; instructions?: string; criteria?: { true?: string; false?: string } }
  | { type: "choice"; instructions?: string; criteria: Record<string, string | null> }
  | { type: "score"; instructions?: string; criteria: string[] };

export type OpenJevAnswer =
  | { type: "noul"; noul: number }
  | { type: "choice"; choice: string; probabilities: Record<string, number>; confidence: number }
  | { type: "score"; score: number; legend: Record<string, string>; probabilities: Record<string, number>; confidence: number };

export interface OpenJevSystemOneResult {
  model: string;
  answers: Record<string, OpenJevAnswer>;
  usage: { input_tokens: number; output_tokens: number };
  cached?: boolean;
  latencyMs?: number;
  requestId?: string;
}

export interface SofaState {
  configured: boolean;
  apiKeyMasked?: string;
  mcpUrl: string;
  skillSpecUrl: string;
  mcpAttached: boolean;
  knowledgeMcpAttached: boolean;
  tools: { name: string; description?: string }[];
  capturedSkillCount: number;
  singleAgentCount: number;
  teamAgentCount: number;
  configuredAgentCount: number;
  config: SofaConfig;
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
  if (/security/.test(lower) || skills.includes("skill_sec_appsec_watchdog")) {
    tasks.push(
      "AppSec & secret leak scan (Trivy / Gitleaks)",
      "AI Prompt Shield & MCP Zero-Trust audit",
      "Anti-trojan & codebase integrity guard",
      "Threat Defender SIEM & honeypot defense",
    );
  }
  if (/review|audit|security/.test(lower) || skills.includes("skill_security_audit") || skills.includes("skill_ship_line_by_line_review")) {
    tasks.push("4-stage verified PR review (Find -> Verify -> Rank)", "Line-by-line bug, security & error audit", "Race-condition & boundary checks");
  }
  if (/front|ui|ux|design|web/.test(lower) || skills.includes("skill_frontend")) {
    tasks.push("Responsive UI component builds", "Browser screenshot diff & visual QA", "Accessibility & keyboard audits");
  }
  if (/research|analyst|brief|strategy/.test(lower) || skills.includes("skill_research")) {
    tasks.push("Sourced web research briefs", "Competitive & technical teardowns", "Primary-source verification");
  }
  if (/social|media|content|creator|higgsfield|marketing/.test(lower) || skills.includes("skill_higgsfield_social")) {
    tasks.push("AI video & image generation", "Multi-channel social publishing");
  }
  if (/full[- ]?stack|backend|engineer|architect/.test(lower)) {
    tasks.push("Code Ship (/ship) review-fix-undo PR loop", "Test-first bug & error line-by-line fix", "API & database architecture");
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
  | "custom";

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
  kind: "skill-repo" | "mcp-server" | "connector" | "gitlab-tool" | "github-tool";
  sourceUrl: string;
  license?: string;
  description: string;
  category: "engineering" | "data" | "accounting" | "design" | "social" | "token-optimization" | "ai-principles";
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
  /** Relative priority of this member's tasks when sharing a single LLM model budget. */
  taskPriority?: TaskPriorityLevel;
}

export interface TeamTokenBudgetConfig {
  enabled: boolean;
  /**
   * "shared-single-model": Observe total team consumption on one shared model/pool and
   * dynamically distribute tokens by task priority.
   * "per-agent-independent": Track & optimize each specialist independently.
   */
  mode: "shared-single-model" | "per-agent-independent";
  /** Optional lock synchronizing all members of this team onto one shared LLM provider & model. */
  singleModelLock?: {
    enabled: boolean;
    provider: ProviderId;
    model: string;
  };
  /** Total token budget allocated per team run (e.g. 250_000). */
  totalRunTokenBudget: number;
  /** Total daily token cap across the entire team (e.g. 1_500_000). */
  totalDailyTokenBudget: number;
  /** Reserve percentage held back for final Orchestrator / Quality Gate checks. */
  reserveBufferPct: number;
  /** Action when a member reaches its allocated quota. */
  overflowPolicy: "reallocate" | "throttle-low-priority" | "pause-on-cap";
  optimization: TokenOptimizationConfig;
}

export function defaultTeamTokenBudgetConfig(): TeamTokenBudgetConfig {
  return {
    enabled: true,
    mode: "shared-single-model",
    totalRunTokenBudget: 250_000,
    totalDailyTokenBudget: 1_500_000,
    reserveBufferPct: 15,
    overflowPolicy: "reallocate",
    optimization: defaultTokenOptimizationConfig("team"),
  };
}

export interface TeamMemberTokenAllocation {
  agentId: Id;
  agentName: string;
  avatar: string;
  color: string;
  teamRole: TeamMemberRole;
  provider: ProviderId;
  model: string;
  taskPriority: TaskPriorityLevel;
  priorityWeight: number;
  allocatedTokens: number;
  consumedTokens: number;
  cachedTokens: number;
  savedTokens: number;
  remainingTokens: number;
  reallocatedBonus: number;
  utilizationPct: number;
  status: "healthy" | "warning" | "throttled" | "exhausted";
  activeTaskTitle?: string;
}

export interface TeamTokenObservation {
  teamId: Id;
  runId?: Id;
  mode: TeamTokenBudgetConfig["mode"];
  /** True when explicitly configured OR all team members are currently using the exact same model. */
  singleModelActive: boolean;
  sharedProvider?: ProviderId;
  sharedModel?: string;
  distinctModelCount: number;
  totalBudget: number;
  reserveTokens: number;
  distributableBudget: number;
  consumedTotal: number;
  cachedTotal: number;
  savedTotal: number;
  remainingTotal: number;
  utilizationPct: number;
  burnRateTokensPerMin: number;
  allocations: TeamMemberTokenAllocation[];
  allocationLog: { at: string; summary: string }[];
  updatedAt: string;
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
  resources: TeamOnlineResource[];
  qualityChecklist: string[];
  tokenBudget?: TeamTokenBudgetConfig;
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
  at: string;
}

export interface TeamRun {
  readonly id: Id;
  teamId: Id;
  conversationId: Id;
  goal: string;
  status: "running" | "passed" | "needs-attention" | "failed" | "cancelled";
  currentRound: number;
  maxRounds: number;
  currentPhase: TeamRunPhase;
  /** Agent-reported score, not an independent measurement of task success. */
  qualityScore?: number;
  /** No independent outcome verifier is currently attached to team runs. */
  verification?: { status: "not-verified" };
  lessonsLearned: string[];
  entries: TeamRunEntry[];
  tokenObservation?: TeamTokenObservation;
  finalReport?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface LiveTokenSession {
  runId: string;
  agentId: string;
  agentName: string;
  avatar: string;
  color: string;
  scope: "single" | "team";
  teamId?: string;
  teamName?: string;
  provider: ProviderId;
  model: string;
  taskTitle: string;
  taskPriority: TaskPriorityLevel;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  estimatedSavedTokens: number;
  tokensPerSec: number;
  durationMs: number;
  allocatedCapTokens?: number;
  utilizationPct?: number;
  startedAt: string;
}

export interface LiveModelTokenMetric {
  key: string;
  provider: ProviderId;
  providerName: string;
  model: string;
  activeRuns: number;
  singleAgentCount: number;
  teamAgentCount: number;
  sharedSingleModelTeams: { teamId: string; teamName: string }[];
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  estimatedSavedTokens: number;
  costUsd: number;
  cacheHitPct: number;
  tokensPerMin: number;
  lastActiveAt?: string;
}

export interface LiveSingleAgentTokenMetric {
  agentId: string;
  name: string;
  avatar: string;
  color: string;
  status: AgentStatus;
  provider: ProviderId;
  model: string;
  activeTokens: number;
  todayTokens: number;
  totalTokens: number;
  estimatedSavedTokens: number;
  dailyLimit: number;
  utilizationPct: number;
  schemaBloatTokens: number;
  schemaSavedTokens: number;
  mcpCount: number;
  optimizerMcps: string[];
  policy: AgentTokenPolicy;
}

export interface LiveTokenMonitorSnapshot {
  timestamp: string;
  windowHours: number;
  summary: {
    activeRuns: number;
    singleAgentsActive: number;
    teamAgentsActive: number;
    distinctModelsUsed: number;
    sharedSingleModelTeams: number;
    liveTokensPerMin: number;
    windowTotalTokens: number;
    windowSavedTokens: number;
    windowCostUsd: number;
    compressionSavingsPct: number;
    openjevCalls?: number;
    openjevInputTokens?: number;
    openjevCacheHits?: number;
    openjevFrontierTokensSaved?: number;
  };
  liveSessions: LiveTokenSession[];
  models: LiveModelTokenMetric[];
  singleAgents: LiveSingleAgentTokenMetric[];
  teams: {
    teamId: string;
    teamName: string;
    domain: TeamDomain;
    icon: string;
    color: string;
    budget: TeamTokenBudgetConfig;
    observation: TeamTokenObservation;
  }[];
}

export type ApprovalCategory = "send" | "spend" | "publish" | "delete" | "auth" | "merge" | "other";

export interface PendingApproval {
  readonly id: Id;
  /** Live ACP requests resume their original call; they must not enqueue a second task. */
  source?: "acp-permission";
  agentId: Id;
  agentName: string;
  agentAvatar?: string;
  conversationId?: Id;
  taskId?: Id;
  workflowRunId?: Id;
  category: ApprovalCategory;
  title: string;
  summary: string;
  payloadPreview: string;
  diffPreview?: string;
  targetAccount?: string;
  costEstimate?: string;
  status: "pending" | "approved" | "rejected" | "edited";
  editedPayload?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type MarketplaceBotCategory =
  | "featured"
  | "engineering"
  | "sales"
  | "marketing"
  | "design"
  | "finance-ops"
  | "product"
  | "recruiting"
  | "personal";

export interface MarketplaceBotTemplate {
  readonly id: string;
  name: string;
  role: string;
  category: MarketplaceBotCategory;
  author: string;
  tagline: string;
  avatar: string;
  color: string;
  voiceTone: string;
  instructions: string;
  antiJobs: string[];
  retireCondition?: string;
  skills: string[];
  suggestedMcps: string[];
  approvalPolicy: AgentApprovalPolicy;
  starterMemories: { topic: string; summary: string; memoryType?: AgentMemoryEntry["memoryType"] }[];
  starterRoutine?: {
    name: string;
    description: string;
    icon: string;
    schedule?: string;
    triggerKind?: WorkflowTriggerKind;
    quietWhenEmpty?: boolean;
    prompt: string;
  };
  recommendedProviderMode?: "any" | "pinned";
}

export type SharedBrainSection = "profile" | "voice" | "business" | "rules" | "projects" | "corrections";

export interface SharedBrainEntry {
  readonly id: Id;
  section: SharedBrainSection;
  title: string;
  content: string;
  source?: "import" | "manual" | "audit" | "agent";
  createdAt: string;
  updatedAt: string;
}

export interface FleetAuditFinding {
  readonly id: string;
  kind: "usage-hog" | "friction-correction" | "anti-job-gap" | "script-candidate" | "quiet-routine-opportunity";
  severity: "high" | "medium" | "low";
  targetType: "agent" | "workflow" | "prompt";
  targetId: string;
  targetName: string;
  title: string;
  detail: string;
  estimatedTokensSavedPerWeek: number;
  suggestedFix: {
    label: string;
    actionType:
      | "widen-schedule"
      | "enable-quiet-skip"
      | "compress-instructions"
      | "add-anti-job"
      | "create-skill"
      | "attach-openjev";
    payload: Record<string, unknown>;
  };
}

export interface FleetHealthReport {
  generatedAt: string;
  totalTokensAnalyzed: number;
  potentialWeeklyTokensSaved: number;
  findings: FleetAuditFinding[];
  summary: string;
}

export type ReaCraftMode = "clean-room" | "deep";
export type ReaCraftStage = "study" | "build" | "check" | "ready" | "error";

export interface ReaEvidenceRecord {
  readonly id: Id;
  kind:
    | "screenshot"
    | "network"
    | "openapi"
    | "dom-style"
    | "binary-header"
    | "strings"
    | "archive"
    | "database"
    | "limitation"
    | "unknown"
    | "parity-check";
  title: string;
  summary: string;
  path?: string;
  confidence?: number;
  data?: unknown;
  at: string;
}

export interface ReaCraftProject {
  readonly id: Id;
  title: string;
  target: string;
  targetType: "web" | "electron" | "binary" | "archive" | "database" | "idea";
  mode: ReaCraftMode;
  stage: ReaCraftStage;
  agentId: Id;
  conversationId?: Id;
  taskId?: Id;
  workspaceDir: string;
  question: string;
  evidence: ReaEvidenceRecord[];
  unknowns: string[];
  limitations: string[];
  parityScore?: number;
  /** Latest evidence snapshot; older projects may only have EVIDENCE.md. */
  evidenceLedgerPath?: string;
  previewUrl?: string;
  openapiPath?: string;
  createdAt: string;
  updatedAt: string;
}

export type EnterpriseRole = "admin" | "operator" | "developer" | "viewer" | "auditor";
export type SecurityEnforcementMode = "enforce" | "audit" | "strict";
export type DlpRedactionAction = "log" | "warn" | "block" | "redact";

export interface SecurityPolicyRule {
  readonly id: string;
  name: string;
  description?: string;
  enabled: boolean;
  /** Tool name patterns (exact, glob `*`, or prefix). */
  tools: string[];
  /** Optional agent IDs or `*` for all agents. */
  agents: string[];
  /** Optional allowed days of week (`mon`..`sun`). */
  allowedDays?: string[];
  /** Optional regex matched against serialized arguments. */
  argumentPattern?: string;
  /** Optional required taint condition (`untrusted` triggers rule). */
  requireUntrustedTaint?: boolean;
  action: "allow" | "deny" | "require_approval" | "redact";
  priority: number;
}

export interface SecurityTaintRecord {
  readonly id: Id;
  sessionId: string;
  agentId: Id;
  sourceTool: string;
  sourceOrigin: string;
  integrity: "trusted" | "untrusted";
  confidentiality: "public" | "internal" | "restricted" | "secret";
  fingerprint: string;
  snippetPreview: string;
  declassified: boolean;
  declassifiedBy?: string;
  at: string;
}

export interface SecurityFirewallDecision {
  allowed: boolean;
  action: "allow" | "warn" | "deny" | "require_approval" | "redact";
  ruleId?: string;
  reason: string;
  taintBlocked?: boolean;
  dlpMatches: string[];
  promptInjectionScore: number;
  egressBlockedHost?: string;
  auditId: string;
}

export interface McpToolPinRecord {
  readonly id: Id;
  serverId: Id;
  serverName: string;
  toolName: string;
  sha256: string;
  descriptionPreview: string;
  status: "pinned" | "drift-detected" | "poisoning-detected";
  pinnedAt: string;
  lastVerifiedAt: string;
  findings: string[];
}

export interface SkillSecurityScanFinding {
  ruleId: string;
  pack: "LP" | "TP" | "YARA" | "CODE" | "SUPPLY_CHAIN";
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  owaspTag: string;
  title: string;
  evidence: string;
  remediation: string;
}

export interface SkillSecurityScanReport {
  targetName: string;
  targetKind: "skill" | "mcp-server" | "mcp-tools" | "manifest";
  safe: boolean;
  riskScore: number;
  findings: SkillSecurityScanFinding[];
  declaredCapabilities: string[];
  detectedCapabilities: string[];
  sha256: string;
  scannedAt: string;
}

export interface SkillBundleScanIndicator {
  path: string;
  line: number;
  kind: string;
}

export interface SkillBundleScanFinding extends SkillSecurityScanFinding {
  filePath?: string;
  line?: number;
}

export interface SkillBundleSecurityScanReport {
  targetName: string;
  targetKind: "skill-bundle";
  verdict: "APPROVE" | "CAUTION" | "REJECT";
  riskScore: number;
  filesScanned: number;
  bytesScanned: number;
  omittedFilesCount: number;
  findingsTotal: number;
  findingsTruncated: boolean;
  findings: SkillBundleScanFinding[];
  files: { path: string; bytes: number; findingCount: number }[];
  indicators: { sources: SkillBundleScanIndicator[]; sinks: SkillBundleScanIndicator[] };
  indicatorsTruncated: boolean;
  declaredCapabilities: string[];
  detectedCapabilities: string[];
  sha256: string;
  scannedAt: string;
  limitations: string;
}

export interface SecurityAuditEntry {
  readonly id: Id;
  seq: number;
  timestamp: string;
  actorId: string;
  actorRole: EnterpriseRole;
  agentId?: Id;
  category:
    | "firewall"
    | "policy"
    | "taint"
    | "dlp"
    | "scanner"
    | "rug-pull"
    | "auth"
    | "secret-lease"
    | "sandbox"
    | "killswitch"
    | "redteam";
  action: string;
  resource: string;
  verdict: "allow" | "warn" | "deny" | "require_approval" | "redact";
  reason: string;
  prevHash: string;
  entryHash: string;
}

export interface SecretLeaseRecord {
  readonly id: Id;
  agentId: Id;
  agentName: string;
  scope: string;
  targetHost: string;
  label: string;
  status: "pending-approval" | "active" | "revoked" | "expired";
  approvalId?: Id;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface SecurityConfig {
  enforcementMode: SecurityEnforcementMode;
  emergencyKillSwitch: boolean;
  dlpAction: DlpRedactionAction;
  promptGuardEnabled: boolean;
  alignmentCheckEnabled: boolean;
  codeShieldEnabled: boolean;
  skillScannerEnabled: boolean;
  taintTrackingEnabled: boolean;
  autoPinMcpTools: boolean;
  maxToolCallsPerMinute: number;
  circuitBreakerThreshold: number;
  egressAllowlistEnabled: boolean;
  defaultEgressAllowlist: string[];
  ipAllowlist: {
    enabled: boolean;
    cidrs: string[];
  };
  enterpriseAuth: {
    enabled: boolean;
    providerName: string;
    oidcIssuerUrl?: string;
    oidcClientId?: string;
    oidcAudience?: string;
    jwtSecret?: string;
    scimEnabled: boolean;
    requireSignedTokens: boolean;
    defaultRole: EnterpriseRole;
    userRoles: Record<string, EnterpriseRole>;
  };
  policies: SecurityPolicyRule[];
}

export interface SecurityRedTeamProbeResult {
  id: string;
  owaspId: string;
  title: string;
  vector: string;
  blocked: boolean;
  expectedOutcome: string;
  actualOutcome: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
}

export interface SecurityRedTeamReport {
  ranAt: string;
  postureScore: number;
  totalProbes: number;
  blockedCount: number;
  owaspCoverage: { id: string; title: string; status: "full" | "partial" }[];
  results: SecurityRedTeamProbeResult[];
}

export interface SbomReport {
  format: "CycloneDX-1.5-lite";
  generatedAt: string;
  totalComponents: number;
  vulnerableHooksCount: number;
  unpinnedDepsCount: number;
  commercialSafe: boolean;
  warnings: string[];
  components: { name: string; version: string; license?: string; integrity?: string }[];
}

export function defaultSecurityConfig(): SecurityConfig {
  return {
    enforcementMode: "enforce",
    emergencyKillSwitch: false,
    dlpAction: "redact",
    promptGuardEnabled: true,
    alignmentCheckEnabled: true,
    codeShieldEnabled: true,
    skillScannerEnabled: true,
    taintTrackingEnabled: true,
    autoPinMcpTools: true,
    maxToolCallsPerMinute: 90,
    circuitBreakerThreshold: 6,
    egressAllowlistEnabled: false,
    defaultEgressAllowlist: [
      "github.com",
      "api.github.com",
      "registry.npmjs.org",
      "pypi.org",
      "files.pythonhosted.org",
      "composio.dev",
    ],
    ipAllowlist: {
      enabled: false,
      cidrs: ["127.0.0.1/32", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"],
    },
    enterpriseAuth: {
      enabled: false,
      providerName: "Keycloak / OIDC",
      scimEnabled: false,
      requireSignedTokens: false,
      defaultRole: "operator",
      userRoles: {},
    },
    policies: [
      {
        id: "pol_deny_exfil_taint",
        name: "Deny tainted web/file flow into outbound sinks",
        description: "agent-policy-gateway IFC rule: blocks untrusted content from reaching email, webhook, or shell exfiltration.",
        enabled: true,
        tools: ["send_email", "http_post", "webhook_*", "composio_*_send", "shell_exec"],
        agents: ["*"],
        requireUntrustedTaint: true,
        action: "deny",
        priority: 100,
      },
      {
        id: "pol_require_approval_sensitive",
        name: "Require human approval for destructive, spend, secret lease & desktop script actions",
        description: "Microsoft AGT + deterministic human-in-the-loop gate; native desktop scripts execute code as the local user.",
        enabled: true,
        tools: ["secret_lease*", "git_push*", "deploy_*", "delete_*", "spend_*", "browser_fill_secret*", "desktop_run_creative_script"],
        agents: ["*"],
        action: "require_approval",
        priority: 90,
      },
      {
        id: "pol_block_sensitive_paths",
        name: "Block reads/writes to SSH keys, cloud credentials & shadow files",
        description: "mcp-firewall path restriction rule matching **/.ssh/**, **/.aws/**, **/.gnupg/**",
        enabled: true,
        tools: ["*"],
        agents: ["*"],
        argumentPattern: "(\\.ssh/|\\.aws/credentials|\\.gnupg/|/etc/shadow|/etc/passwd|secrets\\.json)",
        action: "deny",
        priority: 95,
      },
    ],
  };
}