import type { Agent, AgentStep, ProviderId, TaskPlanEntry, TurnUsage } from "@opencrew/contracts";

export interface RunContext {
  agent: Agent;
  prompt: string;
  /** Provider session id from a previous turn, when the CLI supports resume. */
  sessionId?: string;
  /** Absolute cwd for the CLI. */
  cwd: string;
  /** Instruction file written before the run. */
  instructionFile: string;
  /** Extra env (already merged with process.env by the caller). */
  env: NodeJS.ProcessEnv;
  /** MCP servers attached to this agent (already filtered to enabled). */
  mcpServers: import("@opencrew/contracts").McpServer[];
  signal: AbortSignal;
  onStep: (step: AgentStep) => void;
  /** Native provider plan updates; statuses are provider-reported, not verified. */
  onPlan?: (entries: TaskPlanEntry[]) => void;
  onText: (text: string) => void;
  onSessionId: (sessionId: string) => void;
  onUsage: (usage: TurnUsage) => void;
  onLog: (line: string) => void;
  /** Optional live human review for ACP permission requests. */
  onPermission?: (request: { options: { optionId: string; kind: string }[]; toolCall?: unknown; signal?: AbortSignal }) => Promise<{ outcome: "selected"; optionId: string } | { outcome: "cancelled" }>;
}

export interface RunResult {
  text: string;
  sessionId?: string;
  usage?: TurnUsage;
  /** True when the model stopped because it needs user input/approval. */
  needsInput?: boolean;
  /** True when output suggests the task is unfinished. */
  stoppedEarly?: boolean;
  stopReason?: string;
  /** Structured provider-level error, independent of the process exit code. */
  providerError?: string;
  exitCode: number | null;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  /** Check the CLI is installed; returns a version string when available. */
  detect(signal?: AbortSignal): Promise<{ installed: boolean; version?: string; path?: string; detail?: string }>;
  run(ctx: RunContext): Promise<RunResult>;
}

export interface CliInvocation {
  command: string;
  args: string[];
  /** When set, write this to stdin and close it. */
  stdin?: string;
  /** Parse stdout lines into step events. */
  parseLine?: (line: string, emit: (event: ParsedEvent) => void) => void;
  /** Parse the final full stdout for a result (used by text-mode CLIs). */
  parseFinal?: (stdout: string, emit: (event: ParsedEvent) => void) => { text: string; sessionId?: string; usage?: Partial<TurnUsage>; needsInput?: boolean };
}

export type ParsedEvent =
  | { type: "text"; text: string }
  | { type: "thinking"; text: string }
  | { type: "step"; step: Omit<AgentStep, "id" | "startedAt" | "turn"> }
  | { type: "session"; sessionId: string }
  | { type: "usage"; usage: Partial<TurnUsage> }
  | { type: "needs-input"; reason: string }
  | { type: "error"; message: string };