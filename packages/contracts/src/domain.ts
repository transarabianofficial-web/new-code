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
  reasoningEffort?: ReasoningEffort;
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
  topic?: string;
  pinned: boolean;
  archived: boolean;
  unread: number;
  lastMessageAt?: string;
  lastMessagePreview?: string;
  createdAt: string;
  /** Manual sidebar position (lower = higher). */
  sortIndex: number;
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
  resultMessageId?: Id;
  error?: string;
  /** Number of automatic continuations used (OpenBot caps at 30). */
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
  /** cron expression for routines; empty = manual only. */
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

export interface Skill {
  readonly id: Id;
  name: string;
  description: string;
  /** Prompt/instruction text injected when the skill is active. */
  instructions: string;
  /** Which provider instruction folders this skill syncs to. */
  targets: ("agents" | "claude" | "gemini")[];
  builtin: boolean;
}

export interface McpServer {
  readonly id: Id;
  name: string;
  transport: "stdio" | "http" | "sse";
  command?: string;
  args: string[];
  url?: string;
  env: Record<string, string>;
  enabled: boolean;
}

export interface ProviderAccount {
  readonly id: Id;
  provider: ProviderId;
  label: string;
  /** "oauth" uses the CLI's own login; "api-key" stores a key. */
  kind: "oauth" | "api-key" | "none";
  apiKey?: string;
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
 * Local UI + privacy preferences. These mirror the on-device settings described in the
 * OpenBot brief and are stored per install, never sent to a server.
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
  theme: "system",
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
  reaEnabled: true,
  reaCommand: "npx -y rea-agents@latest",
};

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