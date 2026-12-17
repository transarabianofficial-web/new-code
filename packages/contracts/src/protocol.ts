import type { ProviderId } from "./providers";
import type { BrowserStatus, BrowserTab, BrowserFrame, BrowserViewport } from "./browser";
import type { AgentVmConsoleEntry, AgentVmSpec, AgentVmState } from "./vm";
import type {
  ActivityEvent,
  Agent,
  AgentApprovalPolicy,
  AgentMemoryEntry,
  AgentTask,
  AgentTeam,
  AgentTokenPolicy,
  AppSettings,
  ApprovalCategory,
  Attachment,
  ComposioState,
  ComputerUseFrame,
  Conversation,
  LiveTokenMonitorSnapshot,
  MarketplaceBotCategory,
  McpServer,
  McpToolPinRecord,
  Member,
  Message,
  OpenJevConfig,
  OpenJevQuestion,
  OpenJevState,
  PendingApproval,
  ProviderAccount,
  ReaCraftMode,
  ReaCraftProject,
  RecordedSkillStep,
  SecretLeaseRecord,
  SecurityAuditEntry,
  SecurityConfig,
  SecurityRedTeamReport,
  SecurityTaintRecord,
  ServerConnection,
  SharedBrainEntry,
  SharedBrainSection,
  Skill,
  SkillNeuralNetworkSummary,
  SofaConfig,
  SofaState,
  TaskPriorityLevel,
  TeamAiPrinciples,
  TeamDomain,
  TeamMemberRole,
  TeamOnlineResource,
  TeamRun,
  TeamTokenBudgetConfig,
  UserProfile,
  Workflow,
  WorkflowRun,
  WorkspaceFile,
} from "./domain";

/** Client -> server requests over HTTP/WS. */
export type ClientRequest =
  | { type: "hello"; clientId?: string }
  | { type: "snapshot" }
  | { type: "store.retrySave" }
  | { type: "credentials.check" }
  | { type: "agent.create"; input: Partial<Agent> & { name: string } }
  | { type: "agent.update"; id: string; patch: Partial<Agent> }
  | { type: "agent.delete"; id: string }
  | { type: "agent.start"; id: string }
  | { type: "agent.stop"; id: string }
  | { type: "conversation.create"; input: { kind: "dm" | "channel"; title: string; agentIds: string[]; memberIds?: string[] } }
  | { type: "conversation.update"; id: string; patch: Partial<Conversation> }
  | { type: "conversation.markRead"; id: string }
  | { type: "conversation.history"; id: string; beforeId?: string }
  | { type: "thread.create"; agentId: string; text: string }
  | { type: "usage.report"; days?: number; agentId?: string }
  | { type: "library.list"; category?: string; agentId?: string; query?: string }
  | { type: "library.folder"; agentId: string; name: string }
  | { type: "profile.update"; patch: Partial<Pick<UserProfile, "name" | "handle" | "avatar" | "licensePlan">> }
  | { type: "billing.buyCredits"; credits: number; label: string }
  | { type: "mobile.pairingCode" }
  | { type: "mobile.revokeDevice"; id: string }
  | { type: "server.add"; name: string; url: string; color?: string }
  | { type: "server.remove"; id: string }
  | {
      type: "message.send";
      conversationId: string;
      text: string;
      replyTo?: string;
      attachments?: Attachment[];
      asUserId?: string;
      skipOptimize?: boolean;
    }
  | { type: "message.optimize"; text: string; agentId?: string; conversationId?: string }
  | { type: "message.edit"; messageId: string; text: string }
  | { type: "message.react"; messageId: string; emoji: string; memberId: string }
  | { type: "task.create"; agentId: string; conversationId: string; title: string; prompt: string; priority?: number }
  | { type: "task.cancel"; id: string }
  | { type: "task.retry"; id: string; confirmed?: boolean }
  | { type: "workflow.create"; input: Partial<Workflow> & { name: string } }
  | { type: "workflow.update"; id: string; patch: Partial<Workflow> }
  | { type: "workflow.delete"; id: string }
  | { type: "workflow.run"; id: string }
  | { type: "workflow.approve"; runId: string; approved: boolean }
  | { type: "workflow.cancel"; runId: string }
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
  | { type: "browser.drag"; tabId: string; fromX: number; fromY: number; toX: number; toY: number }
  | { type: "browser.wheel"; tabId: string; x: number; y: number; deltaX: number; deltaY: number }
  | { type: "browser.key"; tabId: string; key: string; text?: string }
  | { type: "browser.type"; tabId: string; selector: string; text: string; submit?: boolean; clear?: boolean }
  | { type: "browser.waitFor"; tabId: string; selector: string; timeoutMs?: number }
  | { type: "browser.content"; tabId: string }
  | { type: "browser.console"; tabId: string; limit?: number }
  | { type: "browser.network"; tabId: string; limit?: number }
  | { type: "browser.humanControl"; tabId: string; humanControlled: boolean }
  | { type: "browser.requestTakeover"; tabId: string; reason?: string; message?: string }
  | { type: "browser.viewport"; tabId: string; viewport: BrowserViewport }
  | { type: "workspace.files"; agentId: string; path?: string }
  | { type: "workspace.read"; agentId: string; path: string }
  | { type: "skill.upsert"; skill: Partial<Skill> & { name: string } }
  | { type: "skill.generate"; goal: string; agentId?: string; agentIds?: string[]; assignToAll?: boolean; targetApps?: string[] }
  | {
      type: "skill.learnFromSteps";
      name: string;
      description?: string;
      source: "browser" | "local" | "computer-use" | "video";
      steps: RecordedSkillStep[];
      agentId?: string;
      agentIds?: string[];
      assignToAll?: boolean;
      targetApps?: string[];
    }
  | {
      type: "skill.learnFromVideo";
      name: string;
      description?: string;
      videoPath?: string;
      subtitlePath?: string;
      dataBase64?: string;
      filename?: string;
      subtitleBase64?: string;
      subtitleText?: string;
      transcriptText?: string;
      agentId?: string;
      agentIds?: string[];
      assignToAll?: boolean;
    }
  | {
      type: "skill.learnFromLocalKnowledge";
      name?: string;
      paths: string[];
      agentId?: string;
      agentIds?: string[];
      assignToAll?: boolean;
    }
  | {
      type: "skill.recordOutcome";
      skillId: string;
      agentId?: string;
      success: boolean;
      tokensUsed: number;
      durationMs: number;
      stepOutcomes?: { order: number; ok: boolean; durationMs?: number }[];
      note?: string;
    }
  | { type: "skill.optimize"; skillId?: string }
  | { type: "skill.neuralStats" }
  | { type: "skill.assign"; skillId: string; agentIds: string[] }
  | { type: "computer.status"; agentId: string }
  | { type: "computer.screen"; agentId: string }
  | {
      type: "computer.action";
      agentId: string;
      action:
        | "click"
        | "double_click"
        | "type"
        | "hotkey"
        | "scroll"
        | "focus_window"
        | "open_app"
        | "command"
        | "read_file";
      x?: number;
      y?: number;
      text?: string;
      keys?: string[];
      windowTitle?: string;
      appName?: string;
      deltaY?: number;
      command?: string;
      path?: string;
    }
  | { type: "computer.inspectPoint"; agentId: string; point: { x: number; y: number } }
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
  | { type: "conversation.compact"; conversationId: string; agentId?: string }
  | {
      type: "chat.sideQuestion";
      conversationId: string;
      agentId: string;
      question: string;
      history?: { role: "user" | "agent"; text: string }[];
    }
  | { type: "browser.inspectPoint"; tabId: string; point: { x: number; y: number } }
  | { type: "composio.status" }
  | { type: "composio.listTools" }
  | { type: "composio.setApiKey"; apiKey: string }
  | { type: "composio.connect"; slug: string }
  | { type: "composio.submitAuth"; slug: string; fields: Record<string, string> }
  | { type: "composio.connectAll"; category?: "design" | "productivity" | "code" | "communication" | "commerce" | "media" | "social" }
  | { type: "composio.disconnect"; slug: string }
  | { type: "composio.toggle"; slug: string; enabled: boolean }
  | { type: "composio.attachToAgents"; slug?: string }
  | { type: "sofa.status" }
  | { type: "sofa.listTools" }
  | { type: "sofa.setApiKey"; apiKey: string }
  | { type: "sofa.updateConfig"; patch: Partial<SofaConfig>; applyNow?: boolean }
  | { type: "sofa.search"; query: string; agentId?: string; limit?: number }
  | { type: "openjev.status" }
  | { type: "openjev.probe" }
  | { type: "openjev.setApiKey"; apiKey: string }
  | { type: "openjev.updateConfig"; patch: Partial<OpenJevConfig>; applyNow?: boolean }
  | {
      type: "openjev.decide";
      state: unknown;
      questions: Record<string, OpenJevQuestion>;
      model?: string;
      images?: string[];
    }
  | {
      type: "sofa.captureSkill";
      title: string;
      problem: string;
      rootCause?: string;
      solution: string;
      sourceUrl?: string;
      tags?: string[];
      agentId?: string;
      agentIds?: string[];
      teamIds?: string[];
      assignToSingleAgents?: boolean;
      assignToTeamAgents?: boolean;
      assignToSeTeam?: boolean;
      assignToAll?: boolean;
    }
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
      teamId?: string;
      agentIds?: string[];
      category?: Skill["category"];
    }
  | { type: "online.catalog"; query?: string; category?: TeamOnlineResource["category"] | "all" }
  | { type: "token.monitor"; windowHours?: number }
  | { type: "agent.tokenPolicy.update"; agentId: string; policy: Partial<AgentTokenPolicy>; attachRecommendedMcps?: boolean }
  | {
      type: "team.tokenBudget.update";
      teamId: string;
      budget: Partial<TeamTokenBudgetConfig>;
      memberPriorities?: Record<string, TaskPriorityLevel>;
      syncSingleModel?: boolean;
    }
  | { type: "team.tokenRebalance"; teamId: string; runId?: string }
  | {
      type: "team.attachOptimizerStack";
      targetType: "agent" | "team";
      targetId: string;
      preset: "single-agent-ide" | "multi-agent-swarm" | "free-ast-commercial";
    }
  | {
      type: "ship.review";
      agentId?: string;
      targetDir?: string;
      level?: "quick" | "standard" | "deep";
      files?: string[];
      maxNits?: number;
    }
  | {
      type: "ship.analyzeErrors";
      agentId?: string;
      targetDir?: string;
      command?: string;
      errorOutput?: string;
      runChecks?: boolean;
    }
  | {
      type: "ship.auditMemory";
      agentId?: string;
      targetDir?: string;
    }
  | {
      type: "ship.artifact";
      agentId?: string;
      targetDir?: string;
      kind: "intent" | "spec" | "plan" | "review";
      title: string;
      summary: string;
      affectedPaths?: string[];
      constraints?: string[];
      questions?: string[];
      dryRun?: boolean;
    }
  | {
      type: "ship.policy";
      agentId?: string;
      targetDir?: string;
      mode?: "observe" | "enforce";
      reviewLevel?: "quick" | "standard" | "deep";
    }
  | { type: "ship.playbooks"; domain?: string }
  | { type: "browser.ensureAgentTab"; agentId: string; url?: string; viewport?: BrowserViewport }
  | { type: "vm.list" }
  | { type: "vm.get"; agentId: string }
  | { type: "vm.boot"; agentId: string }
  | { type: "vm.stop"; agentId: string }
  | { type: "vm.reset"; agentId: string }
  | { type: "vm.exec"; agentId: string; command: string; cwd?: string; timeoutMs?: number }
  | { type: "vm.files"; agentId: string; path?: string }
  | { type: "vm.readFile"; agentId: string; path: string }
  | { type: "vm.writeFile"; agentId: string; path: string; content: string }
  | { type: "vm.snapshot.create"; agentId: string; label?: string }
  | { type: "vm.snapshot.restore"; agentId: string; snapshotId: string }
  | { type: "vm.snapshot.delete"; agentId: string; snapshotId: string; confirmed: boolean }
  | {
      type: "vm.updateSpec";
      agentId: string;
      patch: Partial<Pick<AgentVmSpec, "cpuCores" | "memoryMb" | "diskMb" | "networkPolicy" | "autoBoot">>;
    }
  | { type: "marketplace.list"; category?: MarketplaceBotCategory; query?: string }
  | { type: "marketplace.install"; templateId: string; customName?: string; provider?: ProviderId; model?: string; startStarterRoutine?: boolean }
  | { type: "marketplace.exportAgent"; agentId: string }
  | {
      type: "architect.designBot";
      description: string;
      name?: string;
      voiceTone?: string;
      neverDo?: string[];
      approvalPolicy?: Partial<AgentApprovalPolicy>;
      createNow?: boolean;
      startStarterRoutine?: boolean;
    }
  | { type: "approval.list" }
  | {
      type: "approval.create";
      agentId: string;
      category: ApprovalCategory;
      title: string;
      summary: string;
      payloadPreview: string;
      diffPreview?: string;
      targetAccount?: string;
      costEstimate?: string;
      conversationId?: string;
    }
  | {
      type: "approval.resolve";
      id: string;
      decision: "approved" | "rejected" | "edited";
      editedPayload?: string;
      note?: string;
    }
  | { type: "brain.list"; section?: SharedBrainSection }
  | {
      type: "brain.upsert";
      entry: { id?: string; section: SharedBrainSection; title: string; content: string; source?: SharedBrainEntry["source"] };
    }
  | { type: "brain.remove"; id: string }
  | { type: "brain.importText"; rawText: string; sourceName?: string }
  | { type: "fleet.audit" }
  | { type: "fleet.applyFix"; findingId: string }
  | { type: "workflow.triggerWebhook"; id: string; payload?: unknown }
  | { type: "workflow.regenerateSecret"; id: string }
  | { type: "chat.rambleToSpec"; text: string; agentId?: string }
  | {
      type: "chat.handoff";
      fromAgentId?: string;
      toAgentId: string;
      conversationId?: string;
      summary: string;
      artifactPaths?: string[];
    }
  | { type: "craft.list" }
  | {
      type: "craft.start";
      agentId: string;
      target: string;
      question: string;
      mode?: ReaCraftMode;
      title?: string;
    }
  | { type: "craft.toggleMode"; id: string; mode: ReaCraftMode }
  | { type: "craft.checkParity"; id: string; previewUrl?: string }
  | { type: "craft.delete"; id: string }
  | { type: "security.status" }
  | { type: "security.updateConfig"; patch: Partial<SecurityConfig> }
  | { type: "security.toggleKillSwitch"; enabled: boolean; reason?: string }
  | {
      type: "security.firewallEvaluate";
      agentId?: string;
      sessionId?: string;
      toolName: string;
      serverId?: string;
      arguments?: unknown;
      sourceHint?: string;
      taintSource?: "web" | "file" | "skill" | "mcp";
    }
  | { type: "security.declassifyTaint"; taintId: string }
  | {
      type: "security.scanSkillOrMcp";
      name: string;
      kind?: "skill" | "mcp-server" | "mcp-tools" | "manifest";
      content: string;
      declaredPermissions?: string[];
      tools?: { name: string; description?: string; inputSchema?: unknown }[];
    }
  | {
      type: "security.scanSkillBundle";
      name: string;
      files: { path: string; content: string }[];
      declaredPermissions?: string[];
      omittedFilesCount?: number;
    }
  | {
      type: "security.pinMcpTools";
      serverId: string;
      tools?: { name: string; description?: string; inputSchema?: unknown }[];
    }
  | { type: "security.verifyMcpPins"; serverId?: string }
  | { type: "security.redactDlp"; text: string; action?: "log" | "warn" | "block" | "redact" }
  | {
      type: "security.createSecretLease";
      agentId: string;
      scope: string;
      targetHost: string;
      label: string;
      ttlSeconds?: number;
      requireHumanApproval?: boolean;
    }
  | { type: "security.revokeSecretLease"; id: string }
  | { type: "security.auditList"; limit?: number }
  | { type: "security.auditVerify" }
  | { type: "security.auditExport"; format: "json" | "cef" | "jsonl" }
  | { type: "security.runRedTeam" }
  | { type: "security.sbomAudit" };

export interface StorePersistenceStatus {
  state: "normal" | "save-failed";
  version: number;
}

export interface CredentialStoreStatus {
  state: "available" | "error";
  version: number;
}

export interface Snapshot {
  /** Server-level pause of scheduled, file-watch and external workflow triggers. */
  automaticTriggersPaused?: boolean;
  credentialStore?: CredentialStoreStatus;
  /** Runtime save failure indicator; normal does not guarantee durability. */
  storePersistence?: StorePersistenceStatus;
  agents: Agent[];
  vms?: AgentVmState[];
  neuralSummary?: SkillNeuralNetworkSummary;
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
  approvals?: PendingApproval[];
  sharedBrain?: SharedBrainEntry[];
  craftProjects?: ReaCraftProject[];
  securityConfig?: SecurityConfig;
  securityAudit?: SecurityAuditEntry[];
  securityTaints?: SecurityTaintRecord[];
  mcpToolPins?: McpToolPinRecord[];
  secretLeases?: SecretLeaseRecord[];
  lastRedTeamReport?: SecurityRedTeamReport;
  composio: ComposioState;
  sofa?: SofaState;
  openjev?: OpenJevState;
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
  | { type: "store.persistence"; status: StorePersistenceStatus }
  | { type: "credentials.status"; status: CredentialStoreStatus }
  | { type: "agent.upsert"; agent: Agent }
  | { type: "agent.remove"; id: string }
  | { type: "conversation.upsert"; conversation: Conversation }
  | { type: "conversation.remove"; id: string }
  | { type: "conversation.messagesReplaced"; conversationId: string; messages: Message[] }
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
  | { type: "approval.upsert"; approval: PendingApproval }
  | { type: "approval.remove"; id: string }
  | { type: "brain.upsert"; entry: SharedBrainEntry }
  | { type: "brain.remove"; id: string }
  | { type: "craft.upsert"; project: ReaCraftProject }
  | { type: "craft.remove"; id: string }
  | { type: "composio.updated"; composio: ComposioState }
  | { type: "sofa.updated"; sofa: SofaState }
  | { type: "openjev.updated"; openjev: OpenJevState }
  | { type: "member.upsert"; member: Member }
  | { type: "activity"; event: ActivityEvent }
  | { type: "run.started"; agentId: string; runId: string; conversationId: string }
  | { type: "run.finished"; agentId: string; runId: string; conversationId: string; status: "done" | "error" | "stopped" }
  | { type: "cli.progress"; progress: { provider: string; phase: string; message: string; percent: number; version?: string } }
  | { type: "providers.status"; providers: ProviderStatus[] }
  | { type: "browser.status"; status: BrowserStatus }
  | { type: "browser.tabs"; tabs: BrowserTab[] }
  | { type: "browser.frame"; frame: BrowserFrame }
  | { type: "vm.upsert"; vm: AgentVmState }
  | { type: "vm.remove"; agentId: string }
  | { type: "vm.log"; agentId: string; entry: AgentVmConsoleEntry }
  | { type: "computer.frame"; frame: ComputerUseFrame }
  | { type: "skill.neuralUpdated"; summary: SkillNeuralNetworkSummary }
  | { type: "token.live"; monitor: LiveTokenMonitorSnapshot }
  | { type: "security.updated"; config: SecurityConfig }
  | { type: "security.auditAdded"; entry: SecurityAuditEntry }
  | { type: "security.pinUpdated"; pin: McpToolPinRecord }
  | { type: "security.leaseUpdated"; lease: SecretLeaseRecord }
  | { type: "security.redTeamUpdated"; report: SecurityRedTeamReport }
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