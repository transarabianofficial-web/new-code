import type { ProviderId } from "./providers";
import type { SkillLearnRequest } from "./skills";
import type { BrowserStatus, BrowserTab, BrowserFrame, BrowserViewport } from "./browser";
import type {
  ActivityEvent,
  Agent,
  AgentMemoryEntry,
  AgentTask,
  AgentTeam,
  AppSettings,
  Attachment,
  ComposioState,
  Conversation,
  McpServer,
  Member,
  Message,
  ProviderAccount,
  ServerConnection,
  Skill,
  TeamAiPrinciples,
  TeamDomain,
  TeamMemberRole,
  TeamOnlineResource,
  TeamRun,
  UserProfile,
  Workflow,
  WorkflowRun,
  WorkspaceFile,
} from "./domain";

/** Client -> server requests over HTTP/WS. */
export type ClientRequest =
  | { type: "hello"; clientId?: string }
  | { type: "snapshot" }
  | { type: "agent.create"; input: Partial<Agent> & { name: string } }
  | { type: "agent.update"; id: string; patch: Partial<Omit<Agent, "workSchedule">> & { workSchedule?: NonNullable<Agent["workSchedule"]> | null } }
  | { type: "agent.delete"; id: string }
  | { type: "agent.start"; id: string }
  | { type: "agent.stop"; id: string }
  | { type: "conversation.create"; input: { kind: "dm" | "channel"; title: string; agentIds: string[]; memberIds?: string[] } }
  | { type: "conversation.update"; id: string; patch: Partial<Conversation> }
  | { type: "conversation.markRead"; id: string }
  | { type: "thread.create"; agentId: string; text: string }
  | { type: "usage.report"; days?: number; agentId?: string }
  | { type: "system.resources" }
  | { type: "library.list"; category?: string; agentId?: string; query?: string }
  | { type: "library.folder"; agentId: string; name: string }
  | { type: "profile.update"; patch: Partial<Pick<UserProfile, "name" | "handle" | "avatar" | "licensePlan">> }
  | { type: "billing.buyCredits"; credits: number; label: string }
  | { type: "mobile.pairingCode" }
  | { type: "mobile.revokeDevice"; id: string }
  | { type: "server.add"; name: string; url: string; color?: string }
  | { type: "server.remove"; id: string }
  | { type: "message.send"; conversationId: string; text: string; replyTo?: string; attachments?: Attachment[]; asUserId?: string }
  | { type: "message.edit"; messageId: string; text: string }
  | { type: "message.react"; messageId: string; emoji: string; memberId: string }
  | { type: "task.create"; agentId: string; conversationId: string; title: string; prompt: string; priority?: number }
  | { type: "task.cancel"; id: string }
  | { type: "task.retry"; id: string }
  | { type: "workflow.create"; input: Partial<Workflow> & { name: string } }
  | { type: "workflow.update"; id: string; patch: Partial<Omit<Workflow, "schedule">> & { schedule?: string | null } }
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
  | { type: "cli.provisionOpenCode"; force?: boolean; version?: string }
  | { type: "cli.specs" }
  | { type: "browser.status" }
  | { type: "browser.tabs" }
  | { type: "browser.open"; url?: string; agentId?: string; viewport?: BrowserViewport }
  | { type: "browser.close"; tabId: string }
  | { type: "browser.navigate"; tabId: string; url: string }
  | { type: "browser.reload"; tabId: string }
  | { type: "browser.back"; tabId: string }
  | { type: "browser.forward"; tabId: string }
  | { type: "browser.screenshot"; tabId: string; fullPage?: boolean }
  | { type: "browser.evaluate"; tabId: string; expression: string }
  | { type: "browser.click"; tabId: string; selector: string }
  | { type: "browser.clickAt"; tabId: string; x: number; y: number }
  | { type: "browser.wheel"; tabId: string; x: number; y: number; deltaX: number; deltaY: number }
  | { type: "browser.key"; tabId: string; key: string; text?: string }
  | { type: "browser.type"; tabId: string; selector: string; text: string; submit?: boolean; clear?: boolean }
  | { type: "browser.waitFor"; tabId: string; selector: string; timeoutMs?: number }
  | { type: "browser.content"; tabId: string }
  | { type: "browser.console"; tabId: string; limit?: number }
  | { type: "browser.network"; tabId: string; limit?: number }
  | { type: "browser.humanControl"; tabId: string; humanControlled: boolean }
  | { type: "browser.viewport"; tabId: string; viewport: BrowserViewport }
  | { type: "workspace.files"; agentId: string; path?: string }
  | { type: "workspace.read"; agentId: string; path: string }
  | { type: "skill.upsert"; skill: Partial<Skill> & { name: string } }
  | { type: "skill.generate"; goal: string; targetApps?: string[] }
  | SkillLearnRequest
  | { type: "skill.assign"; skillId: string; agentIds: string[] }
  | {
      type: "skill.importFile";
      name: string;
      mime?: string;
      dataBase64: string;
      skillId?: string;
      category?: Skill["category"];
      agentIds?: string[];
      assignToAll?: boolean;
    }
  | { type: "skill.removeFile"; skillId: string; fileId: string }
  | { type: "skill.delete"; id: string }
  | { type: "mcp.upsert"; server: Partial<McpServer> & { name: string } }
  | { type: "mcp.delete"; id: string }
  | { type: "memory.list"; agentId?: string }
  | { type: "memory.upsert"; entry: Partial<AgentMemoryEntry> & { agentId: string; summary: string } }
  | { type: "memory.delete"; id: string }
  | { type: "conversations.prune"; keepConversationId?: string }
  | { type: "composio.status" }
  | { type: "composio.listTools" }
  | { type: "composio.setApiKey"; apiKey: string }
  | { type: "composio.connect"; slug: string }
  | { type: "composio.submitAuth"; slug: string; fields: Record<string, string> }
  | { type: "composio.connectAll"; category?: "design" | "productivity" | "code" | "communication" | "commerce" | "media" | "social" }
  | { type: "composio.disconnect"; slug: string }
  | { type: "composio.toggle"; slug: string; enabled: boolean }
  | { type: "composio.attachToAgents"; slug?: string }
  | { type: "rea.analyze"; agentId: string; target: string; question: string }
  | { type: "keep-working"; messageId: string }
  | {
      type: "team.create";
      input: {
        name: string;
        domain?: TeamDomain;
        description?: string;
        icon?: string;
        color?: string;
        agentIds?: string[];
        principles?: Partial<TeamAiPrinciples>;
        qualityChecklist?: string[];
      };
    }
  | { type: "team.update"; id: string; patch: Partial<AgentTeam> }
  | { type: "team.delete"; id: string }
  | {
      type: "team.addMember";
      teamId: string;
      agentId: string;
      teamRole?: TeamMemberRole;
      responsibility?: string;
      connectors?: string[];
      focusSkillIds?: string[];
    }
  | { type: "team.removeMember"; teamId: string; agentId: string }
  | { type: "team.run"; teamId: string; goal: string; maxRounds?: number }
  | { type: "team.stageDecision"; runId: string; decision: "approve" | "revise" | "submit-performance" | "cancel"; feedback?: string }
  | { type: "team.cancelRun"; runId: string }
  | {
      type: "team.discuss";
      teamId: string;
      problem: string;
      agentIds?: string[];
      mode?: "relevant" | "all";
      triggerAgentId?: string;
    }
  | { type: "team.openMemberChat"; teamId: string; agentId: string }
  | { type: "team.seedBuiltins"; resetExisting?: boolean }
  | { type: "team.installResource"; teamId: string; resourceId: string; agentIds?: string[] }
  | { type: "team.fetchRoleKnowledge"; skillId: string; url: string; teamId?: string }
  | { type: "team.roleCatalog" }
  | {
      type: "skill.importFromUrl";
      url: string;
      /** @deprecated Legacy context only; imports are saved for review and this field is ignored. */
      teamId?: string;
      /** @deprecated Imports never equip teammates; review first, then assign separately in Skills. */
      agentIds?: string[];
      category?: Skill["category"];
    }
  | { type: "online.catalog"; query?: string; category?: TeamOnlineResource["category"] | "all" };

export interface Snapshot {
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  tasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  teams: AgentTeam[];
  teamRuns: TeamRun[];
  members: Member[];
  skills: Skill[];
  mcpServers: McpServer[];
  accounts: ProviderAccount[];
  memories: AgentMemoryEntry[];
  composio: ComposioState;
  settings: AppSettings;
  profile: UserProfile;
  servers: ServerConnection[];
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
  | { type: "team.upsert"; team: AgentTeam }
  | { type: "team.remove"; id: string }
  | { type: "teamRun.upsert"; run: TeamRun }
  | { type: "settings.updated"; settings: AppSettings }
  | { type: "profile.updated"; profile: UserProfile }
  | { type: "servers.updated"; servers: ServerConnection[] }
  | { type: "account.upsert"; account: ProviderAccount }
  | { type: "account.remove"; id: string }
  | { type: "skill.upsert"; skill: Skill }
  | { type: "skill.remove"; id: string }
  | { type: "mcp.upsert"; server: McpServer }
  | { type: "mcp.remove"; id: string }
  | { type: "memory.upsert"; memory: AgentMemoryEntry }
  | { type: "memory.remove"; id: string }
  | { type: "composio.updated"; composio: ComposioState }
  | { type: "member.upsert"; member: Member }
  | { type: "activity"; event: ActivityEvent }
  | { type: "run.started"; agentId: string; runId: string; conversationId: string }
  | { type: "run.finished"; agentId: string; runId: string; conversationId: string; status: "done" | "error" | "stopped" }
  | { type: "cli.progress"; progress: { provider: string; phase: string; message: string; percent: number; version?: string } }
  | { type: "providers.status"; providers: ProviderStatus[] }
  | { type: "browser.status"; status: BrowserStatus }
  | { type: "browser.tabs"; tabs: BrowserTab[] }
  | { type: "browser.frame"; frame: BrowserFrame }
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