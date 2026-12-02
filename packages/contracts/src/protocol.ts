import type { ProviderId } from "./providers";
import type {
  ActivityEvent,
  Agent,
  AgentTask,
  AppSettings,
  Attachment,
  Conversation,
  McpServer,
  Member,
  Message,
  ProviderAccount,
  Skill,
  Workflow,
  WorkflowRun,
  WorkspaceFile,
} from "./domain";

/** Client -> server requests over HTTP/WS. */
export type ClientRequest =
  | { type: "hello"; clientId?: string }
  | { type: "snapshot" }
  | { type: "agent.create"; input: Partial<Agent> & { name: string } }
  | { type: "agent.update"; id: string; patch: Partial<Agent> }
  | { type: "agent.delete"; id: string }
  | { type: "agent.start"; id: string }
  | { type: "agent.stop"; id: string }
  | { type: "conversation.create"; input: { kind: "dm" | "channel"; title: string; agentIds: string[]; memberIds?: string[] } }
  | { type: "conversation.update"; id: string; patch: Partial<Conversation> }
  | { type: "message.send"; conversationId: string; text: string; replyTo?: string; attachments?: Attachment[]; asUserId?: string }
  | { type: "message.edit"; messageId: string; text: string }
  | { type: "message.react"; messageId: string; emoji: string; memberId: string }
  | { type: "task.create"; agentId: string; conversationId: string; title: string; prompt: string; priority?: number }
  | { type: "task.cancel"; id: string }
  | { type: "task.retry"; id: string }
  | { type: "workflow.create"; input: Partial<Workflow> & { name: string } }
  | { type: "workflow.update"; id: string; patch: Partial<Workflow> }
  | { type: "workflow.delete"; id: string }
  | { type: "workflow.run"; id: string }
  | { type: "workflow.approve"; runId: string; approved: boolean }
  | { type: "settings.update"; patch: Partial<AppSettings> }
  | { type: "account.upsert"; account: Partial<ProviderAccount> & { provider: ProviderId } }
  | { type: "account.delete"; id: string }
  | { type: "account.test"; id: string }
  | { type: "models.list"; provider?: ProviderId; refresh?: boolean }
  | { type: "providers.status" }
  | { type: "cli.install"; provider: ProviderId }
  | { type: "cli.installAll" }
  | { type: "cli.specs" }
  | { type: "workspace.files"; agentId: string; path?: string }
  | { type: "workspace.read"; agentId: string; path: string }
  | { type: "skill.upsert"; skill: Partial<Skill> & { name: string } }
  | { type: "skill.delete"; id: string }
  | { type: "mcp.upsert"; server: Partial<McpServer> & { name: string } }
  | { type: "mcp.delete"; id: string }
  | { type: "rea.analyze"; agentId: string; target: string; question: string }
  | { type: "keep-working"; messageId: string };

export interface Snapshot {
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  tasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  members: Member[];
  skills: Skill[];
  mcpServers: McpServer[];
  accounts: ProviderAccount[];
  settings: AppSettings;
  activity: ActivityEvent[];
  server: {
    version: string;
    startedAt: string;
    dataDir: string;
    platform: string;
    providers: ProviderStatus[];
  };
}

export interface ProviderStatus {
  provider: ProviderId;
  installed: boolean;
  version?: string;
  binaryPath?: string;
  detail?: string;
}

/** Server -> client push events over WS. */
export type ServerEvent =
  | { type: "snapshot"; data: Snapshot }
  | { type: "agent.upsert"; agent: Agent }
  | { type: "agent.remove"; id: string }
  | { type: "conversation.upsert"; conversation: Conversation }
  | { type: "conversation.remove"; id: string }
  | { type: "message.upsert"; message: Message }
  | { type: "task.upsert"; task: AgentTask }
  | { type: "workflow.upsert"; workflow: Workflow }
  | { type: "workflow.remove"; id: string }
  | { type: "workflowRun.upsert"; run: WorkflowRun }
  | { type: "settings.updated"; settings: AppSettings }
  | { type: "account.upsert"; account: ProviderAccount }
  | { type: "account.remove"; id: string }
  | { type: "skill.upsert"; skill: Skill }
  | { type: "skill.remove"; id: string }
  | { type: "mcp.upsert"; server: McpServer }
  | { type: "mcp.remove"; id: string }
  | { type: "member.upsert"; member: Member }
  | { type: "activity"; event: ActivityEvent }
  | { type: "run.started"; agentId: string; runId: string; conversationId: string }
  | { type: "run.finished"; agentId: string; runId: string; conversationId: string; status: "done" | "error" | "stopped" }
  | { type: "cli.progress"; progress: { provider: string; phase: string; message: string; percent: number; version?: string } }
  | { type: "providers.status"; providers: ProviderStatus[] }
  | { type: "toast"; level: "info" | "success" | "warning" | "error"; text: string }
  | { type: "error"; requestId?: string; message: string };

/** Wrapper so a request can be correlated with its response. */
export interface RequestEnvelope {
  requestId: string;
  request: ClientRequest;
}

export interface ResponseEnvelope {
  requestId: string;
  ok: boolean;
  data?: unknown;
  error?: string;
}