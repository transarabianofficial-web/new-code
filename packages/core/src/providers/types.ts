import type { Agent, AgentStep, ProviderId, TurnUsage } from "@opencrew/contracts";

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
  /** Copilot text planning runs with provider tools disabled; it receives text only. */
  toolPolicy?: "deny" | "normal";
  signal: AbortSignal;
  onStep: (step: AgentStep) => void;
  onText: (text: string) => void;
  onSessionId: (sessionId: string) => void;
  onUsage: (usage: TurnUsage) => void;
  onLog: (line: string) => void;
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