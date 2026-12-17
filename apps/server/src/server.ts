import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { basename, extname, join, normalize, resolve, sep } from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import type {
  Agent,
  AppSettings,
  BrowserStatus,
  BrowserTab,
  ClientRequest,
  Conversation,
  EnterpriseRole,
  McpServer,
  Message,
  PendingApproval,
  ProviderAccount,
  ReaCraftProject,
  RequestEnvelope,
  ResponseEnvelope,
  SecretLeaseRecord,
  SecurityConfig,
  SecurityPolicyRule,
  ServerConnection,
  ServerEvent,
  Skill,
  Snapshot,
  UserProfile,
  Workflow,
} from "@opencrew/contracts";
import {
  DEFAULT_SETTINGS,
  defaultAgentApprovalPolicy,
  defaultAgentTokenPolicy,
  defaultSecurityConfig,
  optimizeMessageForAgent,
  PROVIDERS,
  TEAM_CATEGORIES,
} from "@opencrew/contracts";
import {
  AccountPool,
  validateWorkflowSchedule,
  WorkflowBusyError,
  WorkflowTriggerDisabledError,
  ACCOUNTING_ROLE_DEFINITIONS,
  AgentRuntime,
  analyzeErrorsLineByLine,
  assertLoopbackControlPlaneUrl,
  auditMemoryAndRules,
  BOT_MARKETPLACE_TEMPLATES,
  BrowserService,
  browserMcpConfig,
  browserToken,
  deriveAgentControlToken,
  browserService,
  buildComposioMcpServer,
  buildHiggsfieldMcpServer,
  buildSkillFromRecordedSteps,
  buildUsageReport,
  CLI_INSTALL_SPECS,
  closeAllOpenCodeAcpConnections,
  codeShipMcpConfig,
  COMMERCIAL_OSS_STACK,
  compileSkillEngineering,
  ComputerUseService,
  CRAFT_REA_MCP_ID,
  craftReaMcpConfig,
  DATA_ROLE_DEFINITIONS,
  DESIGN_ROLE_DEFINITIONS,
  designBotWithArchitect,
  desktopControlMcpConfig,
  desktopGuiBridgeOrigin,
  detectDesktopEnvironment,
  detectTargetType,
  openLocalFileOrApp,
  performDesktopGuiAction,
  publicDesktopEnvironmentSummary,
  runDesktopAppScript,
  type CreativeAppTarget,
  type DesktopGuiActionInput,
  ENGINEERING_GITHUB_SKILL_SOURCES,
  ENGINEERING_ROLE_DEFINITIONS,
  evaluateRebuildParity,
  evaluateShipApproval,
  evaluateSpecKitConvergence,
  exportAgentAsSafeTemplate,
  filterOnlineCatalog,
  findInstalledCli,
  generateSdlcArtifact,
  generateSkillFromGoal,
  importExternalMemoryBlob,
  importSkillsFromUrl,
  learnSkillFromVideoParallel,
  learnSkillsFromLocalKnowledge,
  listComposioMcpTools,
  listLibraryFiles,
  listMarketplaceTemplates,
  localOfficeMcpConfig,
  makeUniqueEmailAlias,
  manageComposioConnection,
  MEMORY_IMPORT_PROMPT,
  callSystemOne,
  gateLoopWithOpenJev,
  getOpenJevApiKey,
  OPENJEV_MCP_ID,
  OPENJEV_SKILL_ID,
  openjevMcpConfig,
  probeOpenJevServer,
  rambleToStructuredSpec,
  rankCandidatesWithOpenJev,
  routeTaskWithOpenJev,
  runCraftInspection,
  runFleetHealthAudit,
  screenContentWithOpenJev,
  setOpenJevApiKey,
  verifyClaimsWithOpenJev,
  OPTIMIZER_STACK_MCPS,
  normalizeSkillFormat,
  parseSkillFromUploadedFile,
  PLAYBOOK_PATTERNS,
  provisionOpenCode,
  ReaIntegration,
  installCli,
  resolvePathInsideRoot,
  resolveRealPathInsideRoot,
  runLicenseAudit,
  runVerifiedCodeReview,
  scaffoldSpecKitArtifact,
  searchSofaKnowledge,
  securityGuardMcpConfig,
  serializeSkillExport,
  setSofaApiKey,
  SHARED_ACCOUNTING_GITHUB_SOURCES,
  SHARED_ACCOUNTING_KNOWLEDGE_PLATFORMS,
  SHARED_DESIGN_ECOSYSTEM_SOURCES,
  SHARED_DESIGN_GUIDEBOOKS,
  SHARED_EXCEL_AND_AUTOMATION_SITES,
  SHARED_LEARNING_PLATFORMS,
  SHARED_SOCIAL_MARKETING_ECOSYSTEM_SOURCES,
  SHARED_SOCIAL_MARKETING_PLATFORMS,
  SOCIAL_MARKETING_ROLE_DEFINITIONS,
  SOFA_KNOWLEDGE_MCP_ID,
  SOFA_MCP_ID,
  type SkillExportFormat,
  sofaKnowledgeMcpConfig,
  sofaRemoteMcpServer,
  startSofaSessionAndFeed,
  contributeSofaFeedback,
  getSofaApiKey,
  listSofaMcpTools,
  Store,
  buildSecretLease,
  exportAuditAsSiem,
  generateSbomReport,
  isIpAllowedByCidrs,
  roleHasPermission,
  runSecurityRedTeamSuite,
  scanAndRedactDlp,
  scanExternalRepoImport,
  scanSkillOrMcpPackage,
  scanSkillPackageBundle,
  signEnterpriseToken,
  verifyAuditHashChain,
  verifyEnterpriseToken,
  type SecurityPermission,
  buildSvgIconArtifact,
  buildAllIconVariants,
  findSvgIconCraftPreset,
  searchSvgCraftPresets,
  SVG_ICON_CRAFT_PRESETS,
  validateSvgCraftIconSpec,
  toFigmaDesignSpec,
  toReactComponentCode,
  toStaticSvgSprite,
  toWebComponentRuntimeCode,
  type SvgCraftIconSpec,
  type SvgIconVariant,
  VECTOR_STUDIO_MCP_ID,
  vectorStudioMcpConfig,
  VECTOR_ART_STYLES,
  craftVectorIllustration,
  composeFreeformVectorSvg,
  craftLogoSuite,
  vectorizeRasterToSvg,
  refineSvgLayers,
  verifyVectorCraftParity,
  generateIllustratorExtendScript,
  buildRecraftAndComfyWorkflow,
  buildLocalOssNeuralVectorPipeline,
  type FreeformVectorLayerInput,
  type OssNeuralPipelineEngine,
  type SvgRefinementOperation,
  type LogoArchetype,
  type VectorIllustrationRequest,
  syncComposioRemoteAccounts,
  TeamOrchestrator,
  VmService,
  vmMcpConfig,
  WorkflowEngine,
  dataPaths,
  LOCAL_AGENT_CONTROL_MCP_IDS,
  mergeMaskedMcpServerUrl,
  modelsForProvider,
  publicMcpServerUrl,
  providerStatuses,
  redactValue,
  registerProtectedBrowserOrigin,
  unregisterProtectedBrowserOrigin,
  workflowFromTemplate,
  validateAcpCommand,
  id,
  now,
} from "@opencrew/core";

const VERSION = "0.1.0";
const MAX_WS_PAYLOAD_BYTES = 36 * 1024 * 1024;
const MAX_JSON_BODY_BYTES = 1 * 1024 * 1024;
const MAX_UPLOAD_BODY_BYTES = 32 * 1024 * 1024;
class HttpStatusError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly allowedMethods?: string,
  ) {
    super(message);
  }
}

function isLoopbackHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return clean === "localhost" || clean === "127.0.0.1" || clean === "::1";
}

function parseHostname(hostHeader: string | undefined): string {
  if (!hostHeader) return "";
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return hostHeader.split(":")[0]?.toLowerCase() ?? "";
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  if (!originHeader) return true;
  if (originHeader === "null" || !hostHeader) return false;
  let originUrl: URL;
  let requestUrl: URL;
  try {
    originUrl = new URL(originHeader);
    if (originUrl.username || originUrl.password || originUrl.pathname !== "/" || originUrl.search || originUrl.hash) return false;
    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") return false;
    // Compare the full authority, including non-default ports. Treating any
    // loopback host/port (or merely the same hostname) as same-origin allowed
    // cross-port pages to open privileged local UI/WebSocket connections.
    requestUrl = new URL(`${originUrl.protocol}//${hostHeader}`);
  } catch {
    return false;
  }
  if (requestUrl.username || requestUrl.password || requestUrl.pathname !== "/" || requestUrl.search || requestUrl.hash) return false;
  return originUrl.host.toLowerCase() === requestUrl.host.toLowerCase();
}

function safeBearerMatch(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !expectedToken) return false;
  const expected = `Bearer ${expectedToken}`;
  const a = createHash("sha256").update(authHeader).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

type ControlPrincipal = { kind: "admin" } | { kind: "agent"; agentId: string };

/** Master credentials are administrative; derived credentials are bound to one agent ID. */
function authenticateControlPrincipal(
  authHeader: string | undefined,
  masterToken: string,
  store: Store,
): ControlPrincipal | null {
  if (safeBearerMatch(authHeader, masterToken)) return { kind: "admin" };
  for (const agent of store.agents) {
    if (safeBearerMatch(authHeader, deriveAgentControlToken(masterToken, agent.id))) {
      return { kind: "agent", agentId: agent.id };
    }
  }
  return null;
}

type WebSocketPrincipal =
  | { kind: "admin" | "local" | "preview" }
  | { kind: "agent"; agentId: string; role: EnterpriseRole }
  | { kind: "enterprise"; subject: string; role: EnterpriseRole };

interface WebSocketSession {
  principal: WebSocketPrincipal;
  authorization?: string;
  visibleConversationIds: Set<string>;
  visibleSkillIds: Set<string>;
  visibleMemoryIds: Set<string>;
  visibleApprovalIds: Set<string>;
  visibleCraftProjectIds: Set<string>;
  visibleTabAgentIds: Map<string, string>;
}

function resolveWebSocketPrincipal(input: {
  authorization?: string;
  masterToken: string;
  store: Store;
  localOnly: boolean;
  previewPasswordEnabled: boolean;
  previewAuthorized: (header: string | undefined) => boolean;
}): WebSocketPrincipal | null {
  const { authorization, masterToken, store, localOnly, previewPasswordEnabled, previewAuthorized } = input;
  if (authorization) {
    // MCP browser/desktop bearer credentials are intentionally not accepted on
    // the general UI socket; only the preview gate or enterprise JWT is.
    const bearer = /^Bearer\s+(.+)$/i.exec(authorization)?.[1]?.trim();
    if (bearer && store.securityConfig.enterpriseAuth.enabled) {
      const config = store.securityConfig.enterpriseAuth;
      const verified = verifyEnterpriseToken(bearer, config, config.jwtSecret || masterToken);
      if (verified.valid && verified.subject) {
        if (verified.agentId) {
          if (!store.agent(verified.agentId)) return null;
          return { kind: "agent", agentId: verified.agentId, role: verified.role };
        }
        return { kind: "enterprise", subject: verified.subject, role: verified.role };
      }
    }
    if (previewPasswordEnabled && previewAuthorized(authorization)) return { kind: "preview" };
    return null;
  }

  if (previewPasswordEnabled) return null;
  return localOnly ? { kind: "local" } : null;
}

function isFullWebSocketPrincipal(
  principal: WebSocketPrincipal,
): principal is { kind: "admin" | "local" | "preview" } {
  return principal.kind === "admin" || principal.kind === "local" || principal.kind === "preview";
}

const WS_READ_ONLY_REQUESTS = new Set<string>([
  "hello", "snapshot", "credentials.check", "models.list", "providers.status", "cli.specs",
  "marketplace.list", "ship.playbooks", "team.roleCatalog", "online.catalog",
]);
const WS_SENSITIVE_READ_REQUESTS = new Set<string>([
  "usage.report", "skill.neuralStats", "token.monitor",
  "conversation.history", "library.list", "workspace.files", "workspace.read", "browser.status", "browser.tabs",
  "browser.screenshot", "browser.waitFor", "browser.content", "browser.console", "browser.network",
  "browser.inspectPoint", "computer.status", "computer.screen", "computer.inspectPoint", "memory.list", "vm.list",
  "vm.get", "vm.files", "vm.readFile", "marketplace.exportAgent", "brain.list", "ship.review",
  "ship.analyzeErrors", "ship.auditMemory", "fleet.audit",
]);

function requiredWebSocketPermission(request: ClientRequest): SecurityPermission {
  const type = request.type;
  if (type.startsWith("security.")) {
    switch (type) {
      case "security.status":
      case "security.verifyMcpPins":
      case "security.auditList":
      case "security.auditVerify":
      case "security.sbomAudit":
        return "audit:read";
      case "security.auditExport":
        return "audit:export";
      case "security.createSecretLease":
      case "security.revokeSecretLease":
        return "secrets:lease";
      case "security.pinMcpTools":
        return "mcp:manage";
      case "security.scanSkillOrMcp":
      case "security.scanSkillBundle":
        return "skills:install";
      case "security.toggleKillSwitch":
        return "killswitch:toggle";
      case "security.updateConfig":
      case "security.declassifyTaint":
      case "security.runRedTeam":
        return "security:admin";
      case "security.redactDlp":
        return "agents:read";
      case "security.firewallEvaluate":
        return "agents:write";
    }
  }
  if (type.startsWith("mcp.") || type.startsWith("composio.") || type.startsWith("sofa.") || type.startsWith("openjev.")) {
    return "mcp:manage";
  }
  if (type.startsWith("skill.")) return type === "skill.neuralStats" ? "agents:write" : "skills:install";
  if (type === "team.installResource" || type === "team.fetchRoleKnowledge" || type === "skill.importFromUrl") {
    return "skills:install";
  }
  if (["approval.list", "approval.create", "approval.resolve", "workflow.approve"].includes(type)) {
    return "approvals:resolve";
  }
  if (["account.upsert", "account.delete", "account.test", "server.add", "server.remove", "workflow.regenerateSecret"].includes(type)) return "mcp:manage";
  if ((type === "profile.update" && request.patch?.licensePlan !== undefined) ||
      ["billing.buyCredits", "mobile.pairingCode", "mobile.revokeDevice"].includes(type)) return "security:admin";
  if (WS_SENSITIVE_READ_REQUESTS.has(type)) return "agents:write";
  return WS_READ_ONLY_REQUESTS.has(type) ? "agents:read" : "agents:write";
}

async function authorizeWebSocketRequest(
  request: ClientRequest,
  principal: WebSocketPrincipal,
  deps: Pick<Deps, "store" | "browser">,
): Promise<void> {
  if (isFullWebSocketPrincipal(principal)) return;
  if (principal.kind === "enterprise") {
    const required = requiredWebSocketPermission(request);
    if (!roleHasPermission(principal.role, required)) {
      throw new HttpStatusError(403, `Forbidden: role "${principal.role}" lacks "${required}"`);
    }
    return;
  }

  const agentId = principal.agentId;
  const required = requiredWebSocketPermission(request);
  if (!roleHasPermission(principal.role, required)) {
    throw new HttpStatusError(403, `Forbidden: role "${principal.role}" lacks "${required}"`);
  }
  if (!deps.store.agent(agentId)) throw new HttpStatusError(403, "Forbidden: agent-scoped identity is no longer valid");
  const type = request.type;
  const record = request as unknown as Record<string, unknown>;
  if (type === "hello" || type === "snapshot" || type === "browser.status" || type === "browser.tabs" || type === "vm.list") return;

  if (type === "browser.open" || type === "browser.ensureAgentTab") {
    if (request.agentId !== agentId) throw new HttpStatusError(403, "Forbidden: browser token is scoped to another agent");
    return;
  }
  if (Object.hasOwn(WEBSOCKET_BROWSER_FIREWALL_TOOLS, type)) {
    const tabId = typeof record.tabId === "string" ? record.tabId : "";
    const tab = tabId ? (await deps.browser.listTabs()).find((candidate) => candidate.id === tabId) : undefined;
    if (!tab || tab.agentId !== agentId) throw new HttpStatusError(403, "Forbidden: browser tab is outside this agent scope");
    return;
  }
  if (type.startsWith("computer.")) {
    if (record.agentId !== agentId) throw new HttpStatusError(403, "Forbidden: computer control is scoped to another agent");
    return;
  }
  if (type.startsWith("vm.")) {
    if (record.agentId !== agentId) throw new HttpStatusError(403, "Forbidden: VM access is scoped to another agent");
    return;
  }
  if (type === "workspace.files" || type === "workspace.read") {
    if (record.agentId !== agentId) throw new HttpStatusError(403, "Forbidden: workspace access is scoped to another agent");
    return;
  }
  if (type === "conversation.history" || type === "conversation.markRead") {
    const conversationId = typeof record.id === "string" ? record.id : "";
    if (!deps.store.conversation(conversationId)?.agentIds.includes(agentId)) {
      throw new HttpStatusError(403, "Forbidden: conversation is outside this agent scope");
    }
    return;
  }
  if (type === "memory.list") {
    if (request.agentId !== agentId) throw new HttpStatusError(403, "Forbidden: memory access is scoped to another agent");
    return;
  }
  throw new HttpStatusError(403, `Forbidden: request "${type}" is not available to agent-scoped credentials`);
}

function rememberSnapshotScope(session: WebSocketSession, snapshot: Snapshot): void {
  session.visibleConversationIds = new Set(snapshot.conversations.map((conversation) => conversation.id));
  session.visibleSkillIds = new Set(snapshot.skills.map((skill) => skill.id));
  session.visibleMemoryIds = new Set(snapshot.memories.map((memory) => memory.id));
  session.visibleApprovalIds = new Set(snapshot.approvals?.map((approval) => approval.id) ?? []);
  session.visibleCraftProjectIds = new Set(snapshot.craftProjects?.map((project) => project.id) ?? []);
}

function scopeSnapshotForAgent(snapshot: Snapshot, agentId: string): Snapshot {
  const agent = snapshot.agents.find((candidate) => candidate.id === agentId);
  if (!agent) throw new HttpStatusError(403, "Forbidden: agent-scoped identity is no longer valid");
  const conversations = snapshot.conversations.filter((conversation) => conversation.agentIds.includes(agentId));
  const conversationIds = new Set(conversations.map((conversation) => conversation.id));
  return {
    ...snapshot,
    agents: [agent],
    conversations,
    messages: snapshot.messages.filter((message) => conversationIds.has(message.conversationId)),
    tasks: snapshot.tasks.filter((task) => task.agentId === agentId),
    workflows: [],
    workflowRuns: [],
    teams: [],
    teamRuns: [],
    members: [],
    skills: snapshot.skills.filter((skill) => agent.skills.includes(skill.id)),
    mcpServers: [],
    accounts: [],
    memories: snapshot.memories.filter((memory) => memory.agentId === agentId),
    approvals: snapshot.approvals?.filter((approval) => approval.agentId === agentId),
    sharedBrain: [],
    craftProjects: snapshot.craftProjects?.filter((project) => project.agentId === agentId),
    securityConfig: undefined,
    securityAudit: snapshot.securityAudit?.filter((entry) => entry.agentId === agentId),
    securityTaints: snapshot.securityTaints?.filter((taint) => taint.agentId === agentId),
    mcpToolPins: [],
    secretLeases: snapshot.secretLeases?.filter((lease) => lease.agentId === agentId),
    lastRedTeamReport: undefined,
    composio: { configured: false, mcpAttached: false, toolkits: [] },
    sofa: undefined,
    openjev: undefined,
    settings: structuredClone(DEFAULT_SETTINGS),
    profile: scopeProfileForRole(snapshot.profile),
    servers: [],
    activity: snapshot.activity.filter((event) => event.agentId === agentId || Boolean(event.conversationId && conversationIds.has(event.conversationId))),
    vms: snapshot.vms?.filter((state) => state.spec.agentId === agentId),
    neuralSummary: undefined,
    server: { ...snapshot.server, dataDir: "", providers: [] },
  };
}

function scopeAgentForReadOnlyRole(agent: Agent): Agent {
  return {
    ...agent,
    specializedTasks: [],
    antiJobs: [],
    retireCondition: undefined,
    voiceTone: undefined,
    voiceSpeed: undefined,
    emailAlias: undefined,
    marketplaceTemplateId: undefined,
    approvalPolicy: undefined,
    instructions: "",
    workspacePath: "",
    extraArgs: [],
    acpCommand: undefined,
    acpArgs: undefined,
    env: {},
    fallback: null,
    skills: [],
    mcpServers: [],
    autoApprove: false,
    vm: undefined,
    browserProfile: undefined,
    tokenPolicy: undefined,
    egressAllowlist: undefined,
    securityRole: undefined,
    statusMessage: undefined,
  };
}

function scopeProfileForRole(profile: UserProfile): UserProfile {
  return {
    ...profile,
    inviteCode: "",
    credits: 0,
    freeCredits: 0,
    creditActivity: [],
    mobileDevices: [],
  };
}

function scopeWorkflowForRole(workflow: Workflow): Workflow {
  return workflow.webhookSecret ? { ...workflow, webhookSecret: "••••" } : workflow;
}

function scopeServerConnection(server: ServerConnection): ServerConnection {
  return {
    ...server,
    url: server.url ? (publicMcpServerUrl(server.url) ?? "[redacted]") : server.url,
  };
}

function scopeServerConnections(servers: ServerConnection[]): ServerConnection[] {
  return servers.map(scopeServerConnection);
}

function scopeSnapshotForRole(snapshot: Snapshot, role: EnterpriseRole): Snapshot {
  const canReadAudit = roleHasPermission(role, "audit:read");
  const canManageMcp = roleHasPermission(role, "mcp:manage");
  const canReadOperationalData = roleHasPermission(role, "agents:write");
  const agents = canReadOperationalData
    ? canManageMcp ? snapshot.agents : snapshot.agents.map((agent) => ({ ...agent, mcpServers: [] }))
    : snapshot.agents.map(scopeAgentForReadOnlyRole);
  return {
    ...snapshot,
    agents,
    conversations: canReadOperationalData ? snapshot.conversations : [],
    messages: canReadOperationalData ? snapshot.messages : [],
    tasks: canReadOperationalData ? snapshot.tasks : [],
    workflows: canReadOperationalData ? snapshot.workflows.map(scopeWorkflowForRole) : [],
    workflowRuns: canReadOperationalData ? snapshot.workflowRuns : [],
    teams: canReadOperationalData ? snapshot.teams : [],
    teamRuns: canReadOperationalData ? snapshot.teamRuns : [],
    members: canReadOperationalData ? snapshot.members : [],
    skills: canReadOperationalData ? snapshot.skills : [],
    accounts: canManageMcp ? snapshot.accounts : [],
    mcpServers: canManageMcp ? snapshot.mcpServers : [],
    memories: canReadOperationalData ? snapshot.memories : [],
    approvals: roleHasPermission(role, "approvals:resolve") ? snapshot.approvals : [],
    sharedBrain: canReadOperationalData ? snapshot.sharedBrain : [],
    craftProjects: canReadOperationalData ? snapshot.craftProjects : [],
    securityConfig: canReadAudit ? snapshot.securityConfig : undefined,
    securityAudit: canReadAudit ? snapshot.securityAudit : [],
    securityTaints: canReadAudit ? snapshot.securityTaints : [],
    mcpToolPins: canManageMcp ? snapshot.mcpToolPins : [],
    secretLeases: roleHasPermission(role, "secrets:lease") ? snapshot.secretLeases : [],
    lastRedTeamReport: canReadAudit ? snapshot.lastRedTeamReport : undefined,
    composio: canManageMcp ? snapshot.composio : { configured: false, mcpAttached: false, toolkits: [] },
    sofa: canManageMcp ? snapshot.sofa : undefined,
    openjev: canManageMcp ? snapshot.openjev : undefined,
    settings: canReadOperationalData ? snapshot.settings : structuredClone(DEFAULT_SETTINGS),
    profile: scopeProfileForRole(snapshot.profile),
    servers: canManageMcp ? scopeServerConnections(snapshot.servers) : [],
    activity: canReadOperationalData ? snapshot.activity : [],
    vms: canReadOperationalData ? snapshot.vms : [],
    neuralSummary: canReadOperationalData ? snapshot.neuralSummary : undefined,
    server: {
      ...snapshot.server,
      dataDir: "",
      platform: "",
      providers: snapshot.server.providers.map(({ provider, installed, version }) => ({ provider, installed, version })),
    },
  };
}

function scopeSnapshotForPrincipal(snapshot: Snapshot, principal: WebSocketPrincipal): Snapshot {
  if (principal.kind === "agent") return scopeSnapshotForRole(scopeSnapshotForAgent(snapshot, principal.agentId), principal.role);
  if (principal.kind === "enterprise") return scopeSnapshotForRole(snapshot, principal.role);
  return {
    ...snapshot,
    workflows: snapshot.workflows.map(scopeWorkflowForRole),
    servers: scopeServerConnections(snapshot.servers),
  };
}

function scopeBrowserTabs(tabs: BrowserTab[], principal: WebSocketPrincipal, session?: WebSocketSession): BrowserTab[] {
  const visible = principal.kind === "agent" ? tabs.filter((tab) => tab.agentId === principal.agentId) : tabs;
  if (session) {
    session.visibleTabAgentIds.clear();
    for (const tab of visible) {
      if (tab.agentId) session.visibleTabAgentIds.set(tab.id, tab.agentId);
    }
  }
  return visible;
}

function scopeBrowserStatus(status: BrowserStatus, principal: WebSocketPrincipal, session?: WebSocketSession): BrowserStatus {
  const { executable: _executable, ...publicStatus } = status;
  return { ...publicStatus, tabs: scopeBrowserTabs(status.tabs, principal, session) };
}

function scopeProviderStatusesForPrincipal(
  providers: Awaited<ReturnType<typeof providerStatuses>>,
  principal: WebSocketPrincipal,
): Awaited<ReturnType<typeof providerStatuses>> {
  if (principal.kind !== "enterprise" || roleHasPermission(principal.role, "agents:write")) return providers;
  return providers.map(({ provider, installed, version }) => ({ provider, installed, version }));
}

function requiredWebSocketEventPermission(event: ServerEvent): SecurityPermission {
  switch (event.type) {
    case "security.updated":
    case "security.redTeamUpdated":
      return "security:admin";
    case "security.auditAdded":
      return "audit:read";
    case "security.pinUpdated":
    case "mcp.upsert":
    case "mcp.remove":
    case "servers.updated":
    case "composio.updated":
    case "sofa.updated":
    case "openjev.updated":
    case "account.upsert":
    case "account.remove":
      return "mcp:manage";
    case "security.leaseUpdated":
      return "secrets:lease";
    case "approval.upsert":
    case "approval.remove":
      return "approvals:resolve";
    case "store.persistence":
    case "credentials.status":
    case "providers.status":
    case "agent.upsert":
    case "agent.remove":
      return "agents:read";
    case "token.live":
    case "skill.neuralUpdated":
      return "agents:write";
    case "skill.upsert":
    case "skill.remove":
      return "skills:install";
    case "settings.updated":
    case "profile.updated":
    case "conversation.upsert":
    case "conversation.remove":
    case "conversation.messagesReplaced":
    case "message.upsert":
    case "task.upsert":
    case "workflow.upsert":
    case "workflow.remove":
    case "workflowRun.upsert":
    case "team.upsert":
    case "team.remove":
    case "teamRun.upsert":
    case "memory.upsert":
    case "memory.remove":
    case "brain.upsert":
    case "brain.remove":
    case "craft.upsert":
    case "craft.remove":
    case "member.upsert":
    case "activity":
    case "run.started":
    case "run.finished":
    case "cli.progress":
    case "browser.status":
    case "browser.tabs":
    case "browser.frame":
    case "vm.upsert":
    case "vm.remove":
    case "vm.log":
    case "computer.frame":
    case "toast":
    case "error":
      return "agents:write";
    default:
      return "agents:write";
  }
}

function scopeServerEvent(event: ServerEvent, session: WebSocketSession, store: Store): ServerEvent | null {
  const principal = session.principal;
  if (isFullWebSocketPrincipal(principal)) {
    if (event.type === "browser.status") return { ...event, status: scopeBrowserStatus(event.status, principal, session) };
    if (event.type === "workflow.upsert") return { ...event, workflow: scopeWorkflowForRole(event.workflow) };
    if (event.type === "servers.updated") return { ...event, servers: scopeServerConnections(event.servers) };
    if (event.type === "mcp.upsert") return { ...event, server: store.publicMcpServer(event.server) };
    if (event.type === "account.upsert") return { ...event, account: store.publicAccount(event.account) };
    return event;
  }
  if (principal.kind === "enterprise") {
    if (!roleHasPermission(principal.role, requiredWebSocketEventPermission(event))) return null;
    if (event.type === "snapshot") return { ...event, data: scopeSnapshotForRole(event.data, principal.role) };
    if (event.type === "servers.updated") return { ...event, servers: scopeServerConnections(event.servers) };
    if (event.type === "browser.status") return { ...event, status: scopeBrowserStatus(event.status, principal, session) };
    if (event.type === "agent.upsert") {
      const agent = store.publicAgent(event.agent);
      return roleHasPermission(principal.role, "agents:write")
        ? { ...event, agent: roleHasPermission(principal.role, "mcp:manage") ? agent : { ...agent, mcpServers: [] } }
        : { ...event, agent: scopeAgentForReadOnlyRole(agent) };
    }
    if (event.type === "workflow.upsert") {
      return { ...event, workflow: scopeWorkflowForRole(event.workflow) };
    }
    if (event.type === "profile.updated") {
      return { ...event, profile: scopeProfileForRole(event.profile) };
    }
    if (event.type === "mcp.upsert") {
      return { ...event, server: store.publicMcpServer(event.server) };
    }
    if (event.type === "account.upsert") {
      return { ...event, account: store.publicAccount(event.account) };
    }
    if (event.type === "providers.status") {
      return { ...event, providers: scopeProviderStatusesForPrincipal(event.providers, principal) };
    }
    return event;
  }

  const agentId = principal.agentId;
  if (!roleHasPermission(principal.role, requiredWebSocketEventPermission(event))) return null;
  const agent = store.agent(agentId);
  switch (event.type) {
    case "agent.upsert": {
      if (event.agent.id !== agentId) return null;
      const agentData = store.publicAgent(event.agent);
      if (!roleHasPermission(principal.role, "agents:write")) {
        return { ...event, agent: scopeAgentForReadOnlyRole(agentData) };
      }
      return roleHasPermission(principal.role, "mcp:manage") ? { ...event, agent: agentData } : { ...event, agent: { ...agentData, mcpServers: [] } };
    }
    case "agent.remove":
      return event.id === agentId ? event : null;
    case "conversation.upsert":
      if (event.conversation.agentIds.includes(agentId)) {
        session.visibleConversationIds.add(event.conversation.id);
        return event;
      }
      session.visibleConversationIds.delete(event.conversation.id);
      return null;
    case "conversation.remove":
      return session.visibleConversationIds.delete(event.id) ? event : null;
    case "conversation.messagesReplaced":
      return session.visibleConversationIds.has(event.conversationId) ? event : null;
    case "message.upsert":
      return session.visibleConversationIds.has(event.message.conversationId) ? event : null;
    case "task.upsert":
      return event.task.agentId === agentId ? event : null;
    case "skill.upsert":
      if (agent?.skills.includes(event.skill.id)) {
        session.visibleSkillIds.add(event.skill.id);
        return event;
      }
      session.visibleSkillIds.delete(event.skill.id);
      return null;
    case "skill.remove":
      return session.visibleSkillIds.delete(event.id) ? event : null;
    case "memory.upsert":
      if (event.memory.agentId === agentId) {
        session.visibleMemoryIds.add(event.memory.id);
        return event;
      }
      return null;
    case "memory.remove":
      return session.visibleMemoryIds.delete(event.id) ? event : null;
    case "approval.upsert":
      if (event.approval.agentId === agentId) {
        session.visibleApprovalIds.add(event.approval.id);
        return event;
      }
      return null;
    case "approval.remove":
      return session.visibleApprovalIds.delete(event.id) ? event : null;
    case "craft.upsert":
      if (event.project.agentId === agentId) {
        session.visibleCraftProjectIds.add(event.project.id);
        return event;
      }
      return null;
    case "craft.remove":
      return session.visibleCraftProjectIds.delete(event.id) ? event : null;
    case "mcp.upsert":
      return agent?.mcpServers.includes(event.server.id)
        ? { ...event, server: store.publicMcpServer(event.server) }
        : null;
    case "mcp.remove":
      return agent?.mcpServers.includes(event.id) ? event : null;
    case "activity":
      return event.event.agentId === agentId || Boolean(event.event.conversationId && session.visibleConversationIds.has(event.event.conversationId))
        ? event
        : null;
    case "run.started":
    case "run.finished":
      return event.agentId === agentId ? event : null;
    case "browser.status":
      return { ...event, status: scopeBrowserStatus(event.status, principal, session) };
    case "browser.tabs":
      return { ...event, tabs: scopeBrowserTabs(event.tabs, principal, session) };
    case "browser.frame":
      return session.visibleTabAgentIds.get(event.frame.tabId) === agentId ? event : null;
    case "computer.frame":
      return event.frame.agentId === agentId ? event : null;
    case "vm.upsert":
      return event.vm.spec.agentId === agentId ? event : null;
    case "vm.remove":
    case "vm.log":
      return event.agentId === agentId ? event : null;
    case "security.auditAdded":
      return event.entry.agentId === agentId ? event : null;
    case "security.leaseUpdated":
      return event.lease.agentId === agentId ? event : null;
    case "security.pinUpdated":
      return agent?.mcpServers.includes(event.pin.serverId) ? event : null;
    default:
      return null;
  }
}

function extractClientIp(req: IncomingMessage): string {
  // Forwarding headers are client-controlled without an explicitly trusted proxy.
  // Fail closed if the connection has no peer address.
  return req.socket?.remoteAddress ?? "";
}

function enforceIpAllowlist(req: IncomingMessage, store: Store): { allowed: boolean; ip: string; reason: string } {
  const ip = extractClientIp(req);
  const cfg = store.securityConfig.ipAllowlist;
  if (!cfg.enabled) return { allowed: true, ip, reason: "IP allowlist disabled" };
  const ok = isIpAllowedByCidrs(ip, cfg.cidrs);
  if (!ok) {
    store.firewall.appendAudit({
      category: "firewall",
      action: "ip.allowlist",
      resource: ip,
      verdict: "deny",
      reason: `Client IP ${ip} is not permitted by configured CIDR allowlist.`,
    });
    return { allowed: false, ip, reason: `IP ${ip} blocked by Enterprise IP Allowlist` };
  }
  return { allowed: true, ip, reason: "Allowed" };
}

function authorizeEnterpriseRequest(
  req: IncomingMessage,
  store: Store,
  browserTokenValue: string,
  requiredPermission: SecurityPermission,
): { ok: boolean; status: number; role: EnterpriseRole; sub: string; agentId?: string; error?: string } {
  const principal = authenticateControlPrincipal(req.headers.authorization, browserTokenValue, store);
  if (principal?.kind === "admin") return { ok: true, status: 200, role: "admin", sub: "local-control-plane" };
  if (principal?.kind === "agent") {
    const permitted = requiredPermission === "agents:write" || requiredPermission === "audit:read";
    if (!permitted) {
      store.firewall.appendAudit({
        category: "auth",
        action: requiredPermission,
        resource: principal.agentId,
        verdict: "deny",
        reason: `Agent-scoped control token lacks permission ${requiredPermission}`,
      });
      return { ok: false, status: 403, role: "developer", sub: `agent:${principal.agentId}`, agentId: principal.agentId, error: `Forbidden: agent-scoped token lacks "${requiredPermission}"` };
    }
    return { ok: true, status: 200, role: "developer", sub: `agent:${principal.agentId}`, agentId: principal.agentId };
  }
  const ent = store.securityConfig.enterpriseAuth;
  if (!ent.enabled) {
    return { ok: false, status: 401, role: "viewer", sub: "anonymous", error: "Unauthorized" };
  }
  const auth = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  if (!auth.startsWith("Bearer ")) {
    return { ok: false, status: 401, role: "viewer", sub: "anonymous", error: "Missing Bearer OIDC/JWT token" };
  }
  const token = auth.slice(7).trim();
  const signingSecret = ent.jwtSecret || browserTokenValue;
  const verified = verifyEnterpriseToken(token, ent, signingSecret);
  if (!verified.valid) {
    store.firewall.appendAudit({
      category: "auth",
      action: "oidc.verify",
      resource: requiredPermission,
      verdict: "deny",
      reason: verified.reason ?? "Invalid OIDC token",
    });
    return { ok: false, status: 401, role: verified.role, sub: verified.subject ?? "anonymous", error: verified.reason ?? "Invalid token" };
  }
  if (verified.agentId) {
    if (!store.agent(verified.agentId)) {
      return { ok: false, status: 403, role: "developer", sub: verified.subject ?? "unknown", error: "Agent-scoped token references an unknown agent" };
    }
    const permitted = requiredPermission === "agents:write" || requiredPermission === "audit:read";
    if (!permitted) {
      store.firewall.appendAudit({
        category: "auth",
        action: requiredPermission,
        resource: verified.agentId,
        verdict: "deny",
        reason: `Agent-scoped enterprise token lacks permission ${requiredPermission}`,
      });
      return { ok: false, status: 403, role: "developer", sub: verified.subject ?? "unknown", agentId: verified.agentId, error: `Forbidden: agent-scoped token lacks "${requiredPermission}"` };
    }
    return { ok: true, status: 200, role: "developer", sub: verified.subject ?? "operator", agentId: verified.agentId };
  }
  if (!roleHasPermission(verified.role, requiredPermission)) {
    store.firewall.appendAudit({
      category: "auth",
      action: requiredPermission,
      resource: verified.subject ?? "unknown",
      verdict: "deny",
      reason: `Role ${verified.role} lacks permission ${requiredPermission}`,
    });
    return {
      ok: false,
      status: 403,
      role: verified.role,
      sub: verified.subject ?? "unknown",
      error: `Forbidden: role "${verified.role}" lacks "${requiredPermission}"`,
    };
  }
  return { ok: true, status: 200, role: verified.role, sub: verified.subject ?? "operator" };
}

function stripProtoKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripProtoKeys(item)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = stripProtoKeys(v);
    }
    return out as T;
  }
  return value;
}

function mergeMaskedMap(
  incoming: Record<string, string> | undefined,
  existing: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!incoming) return existing;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if ((v.startsWith("••••") || v === "[redacted]") && existing && typeof existing[k] === "string") {
      out[k] = existing[k]!;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export interface OpenCrewServer {
  store: Store;
  runtime: AgentRuntime;
  workflows: WorkflowEngine;
  teams: TeamOrchestrator;
  accounts: AccountPool;
  rea: ReaIntegration;
  browser: BrowserService;
  vm: VmService;
  port: number;
  /** Actual OS listener address, exposed for diagnostics and bind-security tests. */
  bindAddress: string;
  close: () => Promise<void>;
}

export async function startServer(options: { port?: number; host?: string; staticDir?: string } = {}): Promise<OpenCrewServer> {
  const host = options.host ?? "127.0.0.1";
  const localOnly = isLoopbackHost(host);
  const previewPasswordFile = process.env.OPENCREW_PREVIEW_PASSWORD_FILE?.trim();
  if (!localOnly && !previewPasswordFile) {
    throw new Error("Non-loopback binding requires OPENCREW_PREVIEW_PASSWORD_FILE with a protected 256-bit secret file.");
  }
  const previewPassword = previewPasswordFile ? (await readFile(previewPasswordFile, "utf8")).trim() : undefined;
  if (previewPasswordFile && (!previewPassword || !/^[a-f0-9]{64}$/.test(previewPassword))) {
    throw new Error("Invalid preview password file; expected a 256-bit lowercase hexadecimal secret.");
  }
  const previewAuthorization = previewPassword ? `Basic ${Buffer.from(`preview:${previewPassword}`).toString("base64")}` : undefined;
  const previewAuthorized = (header: string | undefined) => {
    if (!previewAuthorization) return true;
    if (!header) return false;
    return timingSafeEqual(createHash("sha256").update(header).digest(), createHash("sha256").update(previewAuthorization).digest());
  };

  const store = new Store();
  await store.ready;
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const workflows = new WorkflowEngine(store, runtime, process.env.OPENCREW_PAUSE_AUTOMATIONS === "1");
  const teams = new TeamOrchestrator(store, runtime);
  teams.recoverInterruptedRuns();
  const accounts = new AccountPool(store);
  const rea = new ReaIntegration(store, runtime);
  const browser = browserService();
  const vm = new VmService(store, { browser });
  const computer = new ComputerUseService(store, vm);
  runtime.attachVmService(vm);
  const browserTokenValue = await browserToken();
  const startedAt = now();
  const port = options.port ?? store.settings.serverPort ?? DEFAULT_SETTINGS.serverPort;
  const browserMcp = browserMcpConfig({
    serverUrl: `http://127.0.0.1:${port}`,
    token: "",
  });
  browserMcp.env.OPENCREW_DATA_DIR = dataPaths().root;
  const vmMcp = vmMcpConfig({
    serverUrl: `http://127.0.0.1:${port}`,
    token: "",
  });
  vmMcp.env.OPENCREW_DATA_DIR = dataPaths().root;

  accounts.ensureDefaultAccounts();
  rea.ensureMcpServer();
  browser.setSink({ emit: (event) => store.bus.emit(event) });
  if (store.workflows.length === 0) seedWorkflows(store);
  if (!store.teamsProvisioned || store.teams.length === 0 || teams.needsProvisioning()) {
    await teams.ensurePrebuiltTeams();
  } else {
    await teams.ensureBuiltinSkillFiles();
  }
  await ensureBrowserMcp(store, browserMcp, runtime);
  await ensureVmMcp(store, vmMcp, runtime, vm);
  await vm.init();
  await ensureLocalOfficeAndDesktopMcps(store, runtime, `http://127.0.0.1:${port}`);
  await ensureSecurityGuardMcp(store, runtime, { port, token: "" });
  await ensureCodeShipMcp(store, runtime);
  const sofaKnowledgeMcp = sofaKnowledgeMcpConfig({
    OPENCREW_SOFA_URL: `http://127.0.0.1:${port}`,
    OPENCREW_BROWSER_TOKEN: "",
    OPENCREW_DATA_DIR: dataPaths().root,
  });
  await ensureSofaMcps(store, sofaKnowledgeMcp, runtime);
  const openjevMcp = openjevMcpConfig({
    serverUrl: `http://127.0.0.1:${port}`,
    token: "",
  });
  openjevMcp.env.OPENCREW_DATA_DIR = dataPaths().root;
  await ensureOpenJevMcp(store, openjevMcp, runtime);
  const craftReaMcp = craftReaMcpConfig({
    url: `http://127.0.0.1:${port}`,
    token: "",
    dataDir: dataPaths().root,
  });
  await ensureCraftReaMcp(store, craftReaMcp, runtime);
  const vectorStudioMcp = vectorStudioMcpConfig({
    url: `http://127.0.0.1:${port}`,
    token: "",
    dataDir: dataPaths().root,
  });
  await ensureVectorStudioMcp(store, vectorStudioMcp, runtime);
  if (store.composioApiKey || store.composioToolkits.some((t) => t.connected)) {
    syncComposioMcpServers(store);
    attachComposioToAllAgents(store);
    if (store.composioApiKey) {
      void syncComposioRemoteAccounts(store.composioApiKey, store.composioToolkits)
        .then((res) => {
          if (res.mcpTools?.length) store.setComposioMcpTools(res.mcpTools);
        })
        .catch(() => undefined);
    }
  }
  if (store.settings.autoConnectBrowser) {
    for (const agent of store.agents) {
      let dirty = false;
      if (!agent.mcpServers.includes("mcp_browser")) {
        agent.mcpServers = [...agent.mcpServers, "mcp_browser"];
        dirty = true;
      }
      if (!agent.skills.includes("skill_browser")) {
        agent.skills = [...agent.skills, "skill_browser"];
        dirty = true;
      }
      if (dirty) store.upsertAgent(agent);
    }
    void browser.status().catch(() => undefined);
  }

  let cachedProviders = await providerStatuses().catch(() => []);
  const getProviders = async (refresh = false) => {
    if (refresh || cachedProviders.length === 0) {
      cachedProviders = await providerStatuses().catch(() => cachedProviders);
    }
    return cachedProviders;
  };

  const httpServer = createServer((req, res) => {
    // Preserve the existing bearer-authenticated MCP control planes without
    // promoting their credential into a general UI or WebSocket password.
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const controlPlanePath = ["/api/browser/", "/api/vm/", "/api/desktop/", "/api/sofa/", "/api/openjev/", "/api/craft/", "/api/approvals/", "/api/security/", "/api/webhooks/routine/"].some(prefix => path.startsWith(prefix));
    const scopedAgentPath = ["/api/browser/", "/api/vm/", "/api/desktop/", "/api/craft/", "/api/approvals/", "/api/sofa/", "/api/openjev/", "/api/security/"].some(prefix => path.startsWith(prefix));
    const principal = scopedAgentPath ? authenticateControlPrincipal(req.headers.authorization, browserTokenValue, store) : null;
    const bearerControlPlane = controlPlanePath && (safeBearerMatch(req.headers.authorization, browserTokenValue) || principal?.kind === "agent");
    if (!previewAuthorized(req.headers.authorization) && !bearerControlPlane) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="OpenCrew Preview", charset="UTF-8"', "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" });
      res.end("Preview authentication required.");
      return;
    }
    // When listening locally, reject DNS-rebinding requests addressed to another host.
    if (localOnly && !isLoopbackHost(parseHostname(req.headers.host))) {
      sendJson(res, 403, { error: "Forbidden host" });
      return;
    }
    void handleHttp(req, res, { store, runtime, workflows, browser, vm, browserToken: browserTokenValue, staticDir: options.staticDir, getProviders }).catch((error) => {
      const status = error instanceof HttpStatusError ? error.status : error instanceof WorkflowBusyError || error instanceof WorkflowTriggerDisabledError ? 409 : 500;
      sendJson(
        res,
        status,
        { error: error instanceof Error ? error.message : String(error) },
        error instanceof HttpStatusError && error.allowedMethods ? { allow: error.allowedMethods } : {},
      );
    });
  });

  const currentWebSocketPrincipal = (authorization?: string) => resolveWebSocketPrincipal({
    authorization,
    masterToken: browserTokenValue,
    store,
    localOnly,
    previewPasswordEnabled: Boolean(previewPasswordFile),
    previewAuthorized,
  });
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: MAX_WS_PAYLOAD_BYTES,
    verifyClient: (info, done) => {
      if (localOnly && !isLoopbackHost(parseHostname(info.req.headers.host))) {
        done(false, 403, "Forbidden host");
        return;
      }
      const authorization = info.req.headers.authorization;
      const principal = currentWebSocketPrincipal(authorization);
      if (!principal) {
        done(false, 401, "Unauthorized", previewPasswordFile
          ? { "WWW-Authenticate": 'Basic realm="OpenCrew Preview", charset="UTF-8"', "Cache-Control": "no-store" }
          : { "Cache-Control": "no-store" });
        return;
      }
      if (typeof info.req.headers.origin !== "string") {
        done(false, 403, "Origin required");
        return;
      }
      const ok = isAllowedRequestOrigin(info.req.headers.origin, info.req.headers.host);
      if (!ok) {
        done(false, 403, "Forbidden origin");
        return;
      }
      const ipCheck = enforceIpAllowlist(info.req, store);
      if (!ipCheck.allowed) {
        done(false, 403, ipCheck.reason);
        return;
      }
      const authenticatedRequest = info.req as IncomingMessage & { openCrewPrincipal?: WebSocketPrincipal };
      authenticatedRequest.openCrewPrincipal = principal;
      done(true);
    },
  });
  const clients = new Map<WebSocket, WebSocketSession>();

  const broadcast = (event: ServerEvent) => {
    for (const [client, session] of clients) {
      if (client.readyState !== client.OPEN) continue;
      const principal = currentWebSocketPrincipal(session.authorization);
      if (!principal) {
        clients.delete(client);
        client.close(1008, "Authorization expired");
        continue;
      }
      session.principal = principal;
      const scopedEvent = scopeServerEvent(event, session, store);
      if (scopedEvent) client.send(JSON.stringify(scopedEvent));
    }
  };
  store.bus.subscribe(broadcast);

  wss.on("connection", (socket, request) => {
    const authenticatedRequest = request as IncomingMessage & { openCrewPrincipal?: WebSocketPrincipal };
    const principal = authenticatedRequest.openCrewPrincipal;
    if (!principal) {
      socket.close(1008, "Unauthorized");
      return;
    }
    const session: WebSocketSession = {
      principal,
      authorization: request.headers.authorization,
      visibleConversationIds: new Set(),
      visibleSkillIds: new Set(),
      visibleMemoryIds: new Set(),
      visibleApprovalIds: new Set(),
      visibleCraftProjectIds: new Set(),
      visibleTabAgentIds: new Map(),
    };
    if (principal.kind === "agent") {
      const agent = store.agent(principal.agentId);
      if (!agent) {
        socket.close(1008, "Agent identity is no longer valid");
        return;
      }
      session.visibleConversationIds = new Set(store.conversations.filter((conversation) => conversation.agentIds.includes(principal.agentId)).map((conversation) => conversation.id));
      session.visibleSkillIds = new Set(agent.skills);
      session.visibleMemoryIds = new Set(store.memories.filter((memory) => memory.agentId === principal.agentId).map((memory) => memory.id));
      session.visibleApprovalIds = new Set(store.approvals.filter((approval) => approval.agentId === principal.agentId).map((approval) => approval.id));
      session.visibleCraftProjectIds = new Set(store.craftProjects.filter((project) => project.agentId === principal.agentId).map((project) => project.id));
    }
    clients.set(socket, session);
    socket.on("close", () => clients.delete(socket));
    socket.on("error", () => clients.delete(socket));
    socket.on("message", (raw) => {
      void (async () => {
        let envelope: RequestEnvelope;
        try {
          const parsed: unknown = stripProtoKeys(JSON.parse(String(raw)));
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid envelope");
          const candidate = parsed as Record<string, unknown>;
          if (typeof candidate.requestId !== "string" || candidate.requestId.length === 0 || candidate.requestId.length > 256 ||
              !candidate.request || typeof candidate.request !== "object" || Array.isArray(candidate.request) ||
              typeof (candidate.request as Record<string, unknown>).type !== "string") {
            throw new Error("Invalid envelope");
          }
          envelope = candidate as unknown as RequestEnvelope;
        } catch {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ requestId: "unknown", ok: false, error: "Invalid request envelope" }));
          return;
        }
        const currentPrincipal = currentWebSocketPrincipal(session.authorization);
        if (!currentPrincipal) {
          socket.close(1008, "Authorization expired");
          return;
        }
        session.principal = currentPrincipal;
        const response: ResponseEnvelope = {
          requestId: envelope.requestId,
          ok: true,
          data: undefined,
        };
        try {
          response.data = await dispatch(envelope.request, {
            store, runtime, workflows, teams, accounts, rea, browser, vm, computer, startedAt, getProviders, principal: session.principal,
          });
          if (envelope.request.type.startsWith("browser.")) {
            scopeBrowserTabs(await browser.listTabs(), session.principal, session);
          }
        } catch (error) {
          response.ok = false;
          response.error = error instanceof Error ? error.message : String(error);
        }
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(response));
      })().catch(() => {
        if (socket.readyState === socket.OPEN) socket.close(1011, "Internal error");
      });
    });
    // Each connection receives only the snapshot authorized for its principal.
    void buildSnapshot({ store, runtime, vm, startedAt, getProviders }).then((snapshot) => {
      if (socket.readyState !== socket.OPEN) return;
      const scoped = scopeSnapshotForPrincipal(snapshot, session.principal);
      rememberSnapshotScope(session, scoped);
      socket.send(JSON.stringify({ type: "snapshot", data: scoped } satisfies ServerEvent));
    });
    void browser.status().then((status) => {
      if (socket.readyState !== socket.OPEN) return;
      const mayReadBrowser = isFullWebSocketPrincipal(session.principal) ||
        roleHasPermission(session.principal.role, "agents:write");
      if (!mayReadBrowser) return;
      const scopedStatus = scopeBrowserStatus(status, session.principal, session);
      socket.send(JSON.stringify({ type: "browser.status", status: scopedStatus } satisfies ServerEvent));
      for (const tab of scopedStatus.tabs) {
        const frame = browser.latestFrame(tab.id);
        if (frame) socket.send(JSON.stringify({ type: "browser.frame", frame } satisfies ServerEvent));
      }
    }).catch(() => undefined);
  });

  await new Promise<void>((resolveListen) => httpServer.listen(port, host, resolveListen));
  const addr = httpServer.address();
  const boundPort = addr && typeof addr === "object" ? addr.port : port;
  const bindAddress = addr && typeof addr === "object" ? addr.address : host;
  const localProtectedOrigins = [
    `http://127.0.0.1:${boundPort}`,
    `http://localhost:${boundPort}`,
    `http://[::1]:${boundPort}`,
    `http://0.0.0.0:${boundPort}`,
  ];
  for (const origin of localProtectedOrigins) registerProtectedBrowserOrigin(origin);
  if (boundPort !== port) {
    const bm = store.mcpServer("mcp_browser");
    if (bm) {
      store.upsertMcp({
        ...bm,
        env: { ...bm.env, OPENCREW_BROWSER_URL: `http://127.0.0.1:${boundPort}` },
      });
    }
    const vmServer = store.mcpServer("mcp_vm");
    if (vmServer) {
      store.upsertMcp({
        ...vmServer,
        env: { ...vmServer.env, OPENCREW_VM_URL: `http://127.0.0.1:${boundPort}` },
      });
    }
    const officeServer = store.mcpServer("mcp_local_office");
    if (officeServer) {
      store.upsertMcp({
        ...officeServer,
        env: { ...officeServer.env, OPENCREW_BROWSER_URL: `http://127.0.0.1:${boundPort}` },
      });
    }
    const ojServer = store.mcpServer(OPENJEV_MCP_ID);
    if (ojServer) {
      store.upsertMcp({
        ...ojServer,
        env: { ...ojServer.env, OPENCREW_BROWSER_URL: `http://127.0.0.1:${boundPort}` },
      });
    }
    const craftServer = store.mcpServer(CRAFT_REA_MCP_ID);
    if (craftServer) {
      store.upsertMcp({
        ...craftServer,
        env: {
          ...craftServer.env,
          OPENCREW_CRAFT_URL: `http://127.0.0.1:${boundPort}`,
          OPENCREW_BROWSER_URL: `http://127.0.0.1:${boundPort}`,
        },
      });
    }
    const secServer = store.mcpServer("mcp_security_guard");
    if (secServer) {
      store.upsertMcp({
        ...secServer,
        env: {
          ...secServer.env,
          OPENCREW_BROWSER_URL: `http://127.0.0.1:${boundPort}`,
        },
      });
    }
    const desktopServer = store.mcpServer("mcp_desktop_control");
    if (desktopServer) {
      store.upsertMcp({
        ...desktopServer,
        env: { ...desktopServer.env, OPENCREW_DESKTOP_URL: `http://127.0.0.1:${boundPort}` },
      });
    }
  }
  workflows.startScheduler();

  return {
    store,
    runtime,
    workflows,
    teams,
    accounts,
    rea,
    browser,
    vm,
    port: boundPort,
    bindAddress,
    close: async () => {
      closeAllOpenCodeAcpConnections();
      for (const origin of localProtectedOrigins) unregisterProtectedBrowserOrigin(origin);
      for (const run of runtime.activeTokenSnapshots()) runtime.stopAgent(run.agentId);
      for (const client of clients.keys()) client.terminate();
      wss.close();
      httpServer.closeAllConnections?.();
      await Promise.all([
        new Promise<void>((resolveClose) => httpServer.close(() => resolveClose())),
        browser.stop(),
        vm.stopAll(),
      ]);
      await store.persist();
    },
  };
}

interface Deps {
  store: Store;
  runtime: AgentRuntime;
  workflows: WorkflowEngine;
  teams: TeamOrchestrator;
  accounts: AccountPool;
  rea: ReaIntegration;
  browser: BrowserService;
  vm?: VmService;
  computer?: ComputerUseService;
  startedAt: string;
  getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
  /** Set only by the authenticated WebSocket upgrade handler; omitted by trusted internal tests/callers. */
  principal?: WebSocketPrincipal;
}

const WEBSOCKET_BROWSER_FIREWALL_TOOLS: Readonly<Record<string, string>> = {
  "browser.open": "browser_open",
  "browser.ensureAgentTab": "browser_open",
  "browser.close": "browser_close_tab",
  "browser.navigate": "browser_navigate",
  "browser.reload": "browser_reload",
  "browser.back": "browser_back",
  "browser.forward": "browser_forward",
  "browser.evaluate": "browser_evaluate",
  "browser.click": "browser_click",
  "browser.clickAt": "browser_click_at",
  "browser.drag": "browser_drag",
  "browser.wheel": "browser_wheel",
  "browser.key": "browser_press_key",
  "browser.type": "browser_type",
  "browser.requestTakeover": "browser_request_takeover",
  "browser.viewport": "browser_viewport",
  "browser.screenshot": "browser_screenshot",
  "browser.waitFor": "browser_wait_for",
  "browser.content": "browser_content",
  "browser.console": "browser_console",
  "browser.network": "browser_network",
  "browser.humanControl": "browser_human_control",
  "browser.inspectPoint": "browser_inspect_point",
  "browser.status": "browser_status",
  "browser.tabs": "browser_tabs",
};

const LOCAL_CONTROL_MCP_URL_ENV_KEYS: Readonly<Record<string, readonly string[]>> = {
  mcp_browser: ["OPENCREW_BROWSER_URL"],
  mcp_local_office: ["OPENCREW_BROWSER_URL", "OPENCREW_OFFICE_URL"],
  mcp_vm: ["OPENCREW_VM_URL", "OPENCREW_BROWSER_URL"],
  [OPENJEV_MCP_ID]: ["OPENCREW_OPENJEV_URL", "OPENCREW_SOFA_URL", "OPENCREW_BROWSER_URL"],
  [CRAFT_REA_MCP_ID]: ["OPENCREW_CRAFT_URL", "OPENCREW_BROWSER_URL"],
  [SOFA_KNOWLEDGE_MCP_ID]: ["OPENCREW_SOFA_URL", "OPENCREW_VM_URL", "OPENCREW_BROWSER_URL"],
  mcp_security_guard: ["OPENCREW_BROWSER_URL"],
  mcp_desktop_control: ["OPENCREW_DESKTOP_URL", "OPENCREW_BROWSER_URL"],
  [VECTOR_STUDIO_MCP_ID]: ["OPENCREW_CRAFT_URL", "OPENCREW_BROWSER_URL"],
};

function assertFirewallExecutionAllowed(
  decision: ReturnType<Store["firewall"]["evaluateToolCall"]>,
  label: string,
): void {
  if (!decision.allowed) throw new HttpStatusError(403, `${label} blocked: ${decision.reason}`);
  if (decision.action === "redact") {
    throw new HttpStatusError(403, `${label} requires argument redaction, which cannot be safely applied automatically. Review and revise it before retrying.`);
  }
}

async function enforceWebSocketBrowserFirewall(
  request: ClientRequest,
  deps: Pick<Deps, "store" | "browser">,
): Promise<void> {
  const toolName = WEBSOCKET_BROWSER_FIREWALL_TOOLS[request.type];
  if (!toolName) return;

  const requestRecord = request as unknown as Record<string, unknown>;
  const tabId = typeof requestRecord.tabId === "string" ? requestRecord.tabId : undefined;
  const tab = tabId ? (await deps.browser.listTabs()).find((candidate) => candidate.id === tabId) : undefined;
  const requestedAgentId = request.type === "browser.open" || request.type === "browser.ensureAgentTab"
    ? request.agentId
    : undefined;
  // For tab operations trust the tab's server-owned identity, never an extra caller field.
  const agentId = tab?.agentId ?? requestedAgentId ?? "agent_browser_mcp";
  const agent = deps.store.agent(agentId);
  const arguments_ = Object.fromEntries(Object.entries(request).filter(([key]) => key !== "type"));
  const decision = deps.store.firewall.evaluateToolCall({
    agentId,
    toolName,
    serverId: "mcp_browser",
    arguments: arguments_,
    agentEgressAllowlist: agent?.egressAllowlist,
  });
  assertFirewallExecutionAllowed(decision, "Browser action");
}

function assertSafeLocalReadPath(rawPath: string): string {
  const clean = resolve(rawPath.trim());
  if (/[\x00-\x1f\x7f]/.test(rawPath)) throw new Error("Invalid path");
  if (/(\/\.ssh\/|\/\.aws\/|\/\.gnupg\/|\/\.git\/config|\/\.git\/credentials|\/\.netrc|\/\.env(\.|$)|\/etc\/shadow|\/etc\/passwd)/i.test(clean)) {
    throw new Error("Refused sensitive path");
  }
  return clean;
}

export async function dispatch(request: ClientRequest, deps: Deps): Promise<unknown> {
  const { store, runtime, workflows, teams, accounts, rea, browser, vm, computer, startedAt, getProviders } = deps;
  // Direct dispatch calls without a principal are trusted in-process callers (not network clients).
  const principal = deps.principal ?? { kind: "local" as const };
  await authorizeWebSocketRequest(request, principal, { store, browser });
  await enforceWebSocketBrowserFirewall(request, { store, browser });
  switch (request.type) {
    case "hello":
      return { version: VERSION, serverTime: now() };
    case "snapshot":
      return scopeSnapshotForPrincipal(await buildSnapshot({ store, runtime, vm, startedAt, getProviders }), principal);
    case "store.retrySave":
      await store.persist();
      return { status: store.persistenceStatus };
    case "credentials.check": {
      const status = store.checkCredentialStore();
      store.bus.emit({ type: "sofa.updated", sofa: store.publicSofaState() });
      store.bus.emit({ type: "openjev.updated", openjev: store.publicOpenJevState() });
      return { status };
    }
    case "agent.create": {
      const wsRoot = resolve(store.settings.workspacesRoot || dataPaths().workspacesRoot);
      const inputCopy = { ...request.input };
      if (typeof inputCopy.workspacePath === "string" && inputCopy.workspacePath.trim()) {
        inputCopy.workspacePath = resolvePathInsideRoot(wsRoot, inputCopy.workspacePath.trim());
      }
      const created = await runtime.createAgent(inputCopy);
      if (store.mcpServer("mcp_composio")?.enabled) {
        attachComposioToAllAgents(store);
      }
      if (vm) {
        await vm.ensureAgentVm(store.agent(created.id) ?? created).catch(() => undefined);
      }
      return store.publicAgent(store.agent(created.id) ?? created);
    }
    case "agent.update": {
      const agent = store.agent(request.id);
      if (!agent) throw new Error("Agent not found");
      const previousName = agent.name;
      const rawPatch = request.patch ?? {};
      const allowedPatch: Partial<Agent> = {};
      for (const k of [
        "name",
        "role",
        "avatar",
        "color",
        "provider",
        "model",
        "providerMode",
        "acpCommand",
        "acpArgs",
        "instructions",
        "instructionFile",
        "extraArgs",
        "skills",
        "mcpServers",
        "specializedTasks",
        "antiJobs",
        "retireCondition",
        "voiceTone",
        "voiceSpeed",
        "emailAlias",
        "approvalPolicy",
        "autoMemoryEnabled",
        "egressAllowlist",
        "securityRole",
        "autoApprove",
        "tokenPolicy",
      ] as const) {
        if (Object.prototype.hasOwnProperty.call(rawPatch, k) && rawPatch[k] !== undefined) {
          (allowedPatch as Record<string, unknown>)[k] = rawPatch[k];
        }
      }
      if (rawPatch.env && typeof rawPatch.env === "object") {
        allowedPatch.env = mergeMaskedMap(rawPatch.env, agent.env) ?? {};
      }
      const nextProvider = allowedPatch.provider ?? agent.provider;
      if (nextProvider === "acp") {
        const nextCommand = allowedPatch.acpCommand ?? agent.acpCommand;
        const nextArgs = allowedPatch.acpArgs ?? agent.acpArgs ?? [];
        if (nextCommand) {
          const validated = validateAcpCommand(nextCommand, nextArgs);
          allowedPatch.acpCommand = validated.command;
          allowedPatch.acpArgs = validated.args;
        } else if (nextArgs.length > 0) {
          throw new Error("ACP arguments require a supported ACP command profile.");
        }
      } else if (allowedPatch.acpCommand !== undefined || allowedPatch.acpArgs !== undefined) {
        throw new Error("ACP command configuration is only valid for agents using the ACP provider.");
      }
      Object.assign(agent, allowedPatch, { updatedAt: now() });
      if (typeof agent.name === "string") agent.name = agent.name.trim() || previousName;
      const member = store.member(`member_${agent.id}`);
      if (member && (allowedPatch.avatar || allowedPatch.name)) {
        if (allowedPatch.avatar) member.avatar = agent.avatar;
        if (allowedPatch.name) member.name = agent.name;
        store.upsertMember(member);
      }
      if (allowedPatch.name && agent.name !== previousName) {
        for (const conv of store.conversations) {
          if (conv.kind === "dm" && conv.agentIds[0] === agent.id && conv.title.trim() === previousName.trim()) {
            conv.title = agent.name;
            store.upsertConversation(conv);
          }
        }
      }
      if (allowedPatch.name || allowedPatch.instructions || allowedPatch.skills || allowedPatch.specializedTasks || allowedPatch.providerMode) {
        await runtime.ensureWorkspace(agent);
      }
      if (!store.agent(agent.id)) throw new Error("Agent was removed while the update was in progress.");
      return store.publicAgent(store.upsertAgent(agent));
    }
    case "agent.delete": {
      const agent = store.agent(request.id);
      if (!agent) return { ok: false };
      if (runtime.isAgentBusy(agent.id)) throw new Error("Agent has queued or active work. Cancel queued tasks and wait for active work to exit before removing it.");
      if (store.teams.some((team) => team.members.some((member) => member.agentId === agent.id) && store.teamRuns.some((run) => run.teamId === team.id && run.status === "running"))) {
        throw new Error("Agent belongs to a running team. Wait for or cancel the team run before removing it.");
      }
      // Remove synchronously after checking: no task can be queued during VM cleanup.
      store.removeAgent(agent.id);
      const member = store.members.find((m) => m.id === `member_${agent.id}`);
      if (member) { member.online = false; store.upsertMember(member); }
      if (vm) await vm.removeAgentVm(agent.id).catch(() => undefined);
      return { ok: true };
    }
    case "agent.start": {
      const agent = store.agent(request.id);
      if (!agent) throw new Error("Agent not found");
      agent.status = "idle";
      agent.statusMessage = undefined;
      store.upsertAgent(agent);
      void runtime.drain();
      return store.publicAgent(agent);
    }
    case "agent.stop":
      runtime.stopAgent(request.id);
      return { ok: true };
    case "conversation.create": {
      const conversation: Conversation = {
        id: id("conv"),
        kind: request.input.kind,
        title: request.input.title,
        agentIds: request.input.agentIds,
        memberIds: request.input.memberIds ?? ["me"],
        pinned: false,
        archived: false,
        unread: 0,
        createdAt: now(),
        sortIndex: store.conversations.length,
      };
      const created = store.upsertConversation(conversation);
      return created;
    }
    case "conversation.update": {
      const conversation = store.conversation(request.id);
      if (!conversation) throw new Error("Conversation not found");
      const rawPatch = request.patch ?? {};
      for (const k of ["title", "pinned", "starred", "saved", "archived", "unread", "sortIndex"] as const) {
        if (Object.prototype.hasOwnProperty.call(rawPatch, k) && rawPatch[k] !== undefined) {
          (conversation as unknown as Record<string, unknown>)[k] = rawPatch[k];
        }
      }
      return store.upsertConversation(conversation);
    }
    case "conversation.history": {
      if (typeof request.id !== "string" || !store.conversation(request.id)) throw new Error("Conversation not found");
      if (request.beforeId !== undefined && (typeof request.beforeId !== "string" || !request.beforeId || request.beforeId.length > 4096)) throw new Error("Invalid history cursor");
      const historyWindow = store.conversationMessageWindow(request.id, request.beforeId, 50);
      const all = historyWindow.messages;
      const selected: typeof all = [];
      let bytes = 0;
      let omittedCount = 0;
      let processed = 0;
      let index = all.length - 1;
      for (; index >= 0 && processed < 50; index--) {
        const message = all[index]!;
        const size = Buffer.byteLength(JSON.stringify(message), "utf8") + 1;
        if (size > 512 * 1024) {
          // Skip, never truncate or mutate the stored record. Count omitted
          // entries toward the scan limit even when the page contains no data.
          omittedCount++;
          processed++;
          continue;
        }
        if (bytes + size > 512 * 1024) break;
        bytes += size;
        processed++;
        selected.push(message);
      }
      selected.reverse();
      const beforeId = index >= 0
        ? all[index + 1]?.id ?? null
        : historyWindow.hasMore ? all[0]?.id ?? null : null;
      if (beforeId !== null && (typeof beforeId !== "string" || !beforeId || beforeId.length > 4096)) throw new Error("The saved history has an invalid cursor ID; pagination cannot continue. No messages were deleted.");
      return { messages: selected, beforeId, omittedCount };
    }
    case "conversation.markRead": {
      store.resetUnread(request.id);
      return { ok: true };
    }
    case "thread.create": {
      const result = await runtime.createThread(request.agentId, request.text);
      return result;
    }
    case "conversations.prune": {
      throw new Error("Conversation pruning is disabled because it permanently deleted full chats and attachments. No conversations were removed.");
    }
    case "conversation.compact": {
      const result = await runtime.compactConversation(request.conversationId, request.agentId);
      store.bus.emit({
        type: "toast",
        level: "success",
        text:
          result.compactedCount > 0
            ? `Compacted ${result.compactedCount} message${result.compactedCount === 1 ? "" : "s"} (saved ~${result.savedTokens.toLocaleString()} tokens).`
            : "Conversation context is already compact.",
      });
      return result;
    }
    case "chat.sideQuestion": {
      return runtime.askSideQuestion({
        conversationId: request.conversationId,
        agentId: request.agentId,
        question: request.question,
        history: request.history,
      });
    }
    case "usage.report": {
      return buildUsageReport(store, { days: request.days, agentId: request.agentId });
    }
    case "library.list": {
      return listLibraryFiles(store, runtime, {
        category: request.category,
        agentId: request.agentId,
        query: request.query,
      });
    }
    case "library.folder": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      const root = runtime.workspaceFor(agent);
      const safeFolder = basename(request.name.trim()).replace(/[^a-zA-Z0-9._-]/g, "-").replace(/^\.+/, "").trim();
      if (!safeFolder || safeFolder === "." || safeFolder === "..") {
        throw new Error("Invalid folder name");
      }
      const targetDir = await resolveRealPathInsideRoot(root, safeFolder, { allowMissingLeaf: true });
      await mkdir(targetDir, { recursive: true });
      return { ok: true, folder: safeFolder };
    }
    case "profile.update": {
      const patch = request.patch ?? {};
      if (patch.licensePlan !== undefined && !["personal", "starter", "team"].includes(patch.licensePlan)) {
        throw new HttpStatusError(400, "Invalid license plan");
      }
      const profile = store.updateProfile(patch);
      return isFullWebSocketPrincipal(principal) ? profile : scopeProfileForRole(profile);
    }
    case "billing.buyCredits": {
      const profile = store.buyCredits(request.credits, request.label);
      return isFullWebSocketPrincipal(principal) ? profile : scopeProfileForRole(profile);
    }
    case "mobile.pairingCode": {
      const code = randomBytes(4).toString("hex").toUpperCase();
      const pairToken = randomBytes(16).toString("hex");
      const expiresAt = new Date(Date.now() + 60_000).toISOString();
      return { code, pairToken, expiresAt };
    }
    case "mobile.revokeDevice": {
      const profile = store.revokeMobileDevice(request.id);
      return isFullWebSocketPrincipal(principal) ? profile : scopeProfileForRole(profile);
    }
    case "server.add": {
      return scopeServerConnections(store.addServer({
        name: request.name.trim() || "Remote Server",
        url: request.url.trim(),
        color: request.color ?? "#3b82f6",
        local: false,
        connected: false,
      }));
    }
    case "server.remove": {
      return scopeServerConnections(store.removeServer(request.id));
    }
    case "message.optimize": {
      const agent = request.agentId ? store.agent(request.agentId) : undefined;
      return optimizeMessageForAgent(request.text, {
        agentName: agent?.name,
        agentRole: agent?.role,
        enabled: true,
      });
    }
    case "message.send": {
      const teamForConv = store.teams.find((t) => t.conversationId === request.conversationId);
      const trimmed = request.text.trim();
      const huddleMatch = trimmed.match(/^\/(discuss|huddle)\s+([\s\S]+)$/i);
      if (teamForConv && huddleMatch) {
        const cmdWord = huddleMatch[1]!.toLowerCase();
        const rawProblem = huddleMatch[2]!.trim();
        const opt = optimizeMessageForAgent(rawProblem, {
          enabled: store.settings.autoOptimizeMessages !== false && !request.skipOptimize,
        });
        const problemText = opt.applied ? opt.optimizedText : rawProblem;
        const msg: Message = {
          id: id("msg"),
          conversationId: request.conversationId,
          role: "user",
          authorId: request.asUserId ?? "me",
          authorName: store.member(request.asUserId ?? "me")?.name ?? "You",
          text: opt.applied ? `/${cmdWord} ${problemText}` : request.text,
          steps: [],
          attachments: request.attachments ?? [],
          replyTo: request.replyTo,
          queued: false,
          createdAt: now(),
          reactions: {},
          ...(opt.applied ? { promptOptimization: opt } : {}),
        };
        store.upsertMessage(msg);
        store.resetUnread(request.conversationId);
        teams.startDiscussion({
          teamId: teamForConv.id,
          problem: problemText,
        });
        return msg;
      }
      const handoffCmd = trimmed.match(/^\/handoff\s+@([a-zA-Z0-9 _.-]+?)\s*[:\-–]?\s+([\s\S]+)$/i);
      if (handoffCmd) {
        const targetQuery = handoffCmd[1]!.trim().toLowerCase();
        const bodyText = handoffCmd[2]!.trim();
        const conv = store.conversation(request.conversationId);
        const fromId = conv?.agentIds[0];
        const targetAgent = store.agents.find(
          (a) => a.name.toLowerCase() === targetQuery || a.name.toLowerCase().includes(targetQuery),
        );
        if (targetAgent) {
          const handoffRes = await runtime.handoffBetweenAgents({
            fromAgentId: fromId,
            toAgentId: targetAgent.id,
            conversationId: request.conversationId,
            summary: bodyText,
            artifactPaths: (request.attachments ?? []).map((att) => att.path).filter(Boolean),
          });
          return handoffRes;
        }
      }
      return runtime.sendMessage(request);
    }
    case "message.edit": {
      const message = store.message(request.messageId);
      if (!message) throw new Error("Message not found");
      message.text = request.text;
      message.editedAt = now();
      return store.upsertMessage(message);
    }
    case "message.react": {
      const message = store.message(request.messageId);
      if (!message) throw new Error("Message not found");
      const list = message.reactions[request.emoji] ?? [];
      const index = list.indexOf(request.memberId);
      if (index >= 0) list.splice(index, 1);
      else list.push(request.memberId);
      message.reactions[request.emoji] = list;
      return store.upsertMessage(message);
    }
    case "task.create":
      return runtime.enqueueTask(request);
    case "task.cancel":
      await runtime.cancelTask(request.id);
      return { ok: true };
    case "task.retry": {
      const task = store.task(request.id);
      if (!task) throw new Error("Task not found");
      if (!request.confirmed) throw new Error("Retry requires confirmation after inspecting partial work and external side effects.");
      if (task.status !== "failed" && task.status !== "cancelled") throw new Error("Only failed or cancelled tasks can be retried.");
      if (runtime.activeRun(task.agentId)?.taskId === task.id) throw new Error("The previous provider is still exiting; wait before retrying.");
      if (store.tasks.some((other) => other.retryOfTaskId === task.id && ["queued", "running", "waiting-approval"].includes(other.status))) {
        throw new Error("A retry of this task is already active.");
      }
      // Preserve the original status, output and timestamps; an explicit retry is a new task.
      return runtime.enqueueTask({
        agentId: task.agentId,
        conversationId: task.conversationId,
        title: task.title,
        prompt: task.prompt,
        priority: task.priority,
        retryOfTaskId: task.id,
      });
    }
    case "workflow.create": {
      if ((!request.input.triggerKind || request.input.triggerKind === "schedule") && request.input.schedule?.trim()) {
        const error = validateWorkflowSchedule(request.input.schedule);
        if (error) throw new Error(error);
      }
      const workflow: Workflow = {
        id: id("wf"),
        name: request.input.name,
        description: request.input.description ?? "",
        icon: request.input.icon ?? "⚡",
        steps: request.input.steps ?? [],
        schedule: request.input.schedule,
        triggerKind: request.input.triggerKind,
        watchPath: request.input.watchPath,
        quietWhenEmpty: request.input.quietWhenEmpty,
        emailAlias: request.input.emailAlias,
        enabled: request.input.enabled ?? true,
        createdAt: now(),
        updatedAt: now(),
      };
      return store.upsertWorkflow(workflow);
    }
    case "workflow.update": {
      const workflow = store.workflow(request.id);
      if (!workflow) throw new Error("Workflow not found");
      const rawPatch = request.patch ?? {};
      const nextTrigger = rawPatch.triggerKind ?? workflow.triggerKind;
      const nextSchedule = rawPatch.schedule ?? workflow.schedule;
      if ((!nextTrigger || nextTrigger === "schedule") && nextSchedule?.trim() && (rawPatch.schedule !== undefined || rawPatch.triggerKind !== undefined)) {
        const error = validateWorkflowSchedule(nextSchedule);
        if (error) throw new Error(error);
      }
      for (const k of ["name", "description", "icon", "steps", "schedule", "triggerKind", "watchPath", "quietWhenEmpty", "emailAlias", "enabled"] as const) {
        if (Object.prototype.hasOwnProperty.call(rawPatch, k) && rawPatch[k] !== undefined) {
          (workflow as unknown as Record<string, unknown>)[k] = rawPatch[k];
        }
      }
      workflow.updatedAt = now();
      const saved = store.upsertWorkflow(workflow);
      return isFullWebSocketPrincipal(principal) ? saved : scopeWorkflowForRole(saved);
    }
    case "workflow.delete":
      if (store.workflowRuns.some((run) => run.workflowId === request.id && (run.status === "running" || run.status === "waiting-approval"))) throw new Error("Cancel or finish active workflow runs before deleting this workflow.");
      store.removeWorkflow(request.id);
      return { ok: true };
    case "workflow.run":
      return workflows.run(request.id);
    case "workflow.approve":
      return workflows.approve(request.runId, request.approved);
    case "workflow.cancel":
      workflows.cancel(request.runId);
      return { ok: true };
    case "settings.update":
      return store.updateSettings(request.patch);
    case "account.upsert": {
      const existing = request.account.id ? store.account(request.account.id) : undefined;
      if (!existing) {
        const providerCount = store.accounts.filter((a) => a.provider === request.account.provider).length;
        const cap = store.settings.maxAccountCount || 100;
        if (providerCount >= cap) {
          throw new Error(`Maximum ${cap} accounts reached for ${request.account.provider}`);
        }
      }
      const account: ProviderAccount = {
        id: existing?.id ?? id("acct"),
        provider: request.account.provider,
        label: request.account.label ?? PROVIDERS.find((p) => p.id === request.account.provider)?.name ?? request.account.provider,
        kind: request.account.kind ?? "api-key",
        apiKey: request.account.apiKey?.startsWith("••••") ? existing?.apiKey : request.account.apiKey,
        baseUrl: request.account.baseUrl?.trim() || existing?.baseUrl,
        email: request.account.email,
        plan: request.account.plan,
        priority: request.account.priority ?? 0,
        status: request.account.status ?? "unknown",
        statusMessage: request.account.statusMessage,
        usage: request.account.usage,
        createdAt: existing?.createdAt ?? now(),
      };
      return store.publicAccount(store.upsertAccount(account));
    }
    case "account.delete":
      store.removeAccount(request.id);
      return { ok: true };
    case "account.test": {
      const account = store.account(request.id);
      if (!account) throw new Error("Account not found");
      const { adapterFor } = await import("@opencrew/core");
      const adapter = adapterFor(account.provider, { account });
      const status = await adapter.detect();
      account.status = status.installed ? "connected" : "needs-login";
      account.statusMessage = status.version ?? status.detail;
      store.upsertAccount(account);
      return store.publicAccount(account);
    }
    case "models.list": {
      const provider = request.provider ?? store.settings.defaultProvider;
      const account = accounts.select(provider) ?? store.accounts.find((item) => item.provider === provider);
      const models = await modelsForProvider(provider, account);
      return { provider, models };
    }
    case "providers.status": {
      const providers = await (getProviders ? getProviders(true) : providerStatuses());
      store.bus.emit({ type: "providers.status", providers });
      return { providers: scopeProviderStatusesForPrincipal(providers, principal) };
    }
    case "workspace.files":
      return { files: await runtime.listWorkspace(request.agentId, request.path) };
    case "workspace.read":
      return runtime.readWorkspaceFile(request.agentId, request.path);
    case "skill.upsert": {
      const existing = request.skill.id ? store.skill(request.skill.id) : undefined;
      const stamp = now();
      const rawSkill: Skill = {
        id: existing?.id ?? id("skill"),
        name: request.skill.name,
        description: request.skill.description ?? existing?.description ?? "",
        instructions: request.skill.instructions ?? existing?.instructions ?? "",
        targets: request.skill.targets ?? existing?.targets ?? ["agents"],
        builtin: existing?.builtin ?? false,
        category: request.skill.category ?? existing?.category,
        topic: request.skill.topic ?? existing?.topic,
        tags: request.skill.tags ?? existing?.tags,
        autoGenerated: request.skill.autoGenerated ?? existing?.autoGenerated,
        learningSource: request.skill.learningSource ?? existing?.learningSource,
        learnedSteps: request.skill.learnedSteps ?? existing?.learnedSteps,
        neuralMetrics: existing?.neuralMetrics,
        sourceFormat: request.skill.sourceFormat ?? existing?.sourceFormat,
        files: existing?.files,
        createdAt: existing?.createdAt ?? stamp,
        updatedAt: stamp,
      };
      if (!rawSkill.builtin && (store.securityConfig.skillScannerEnabled || store.securityConfig.enforcementMode !== "audit")) {
        const scan = scanSkillOrMcpPackage({
          name: rawSkill.name,
          kind: "skill",
          content: `${rawSkill.description}\n${rawSkill.instructions}`,
        });
        const highFindings = scan.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
        const scanSummary = scan.findings.map((f) => `${f.ruleId}: ${f.title}`).join("; ") || "Clean pre-install scan";
        store.firewall.appendAudit({
          category: "scanner",
          action: "skill.upsert",
          resource: rawSkill.name,
          verdict: highFindings.length > 0 ? "deny" : !scan.safe ? "warn" : "allow",
          reason: scanSummary,
        });
        if (highFindings.length > 0 && store.securityConfig.enforcementMode !== "audit") {
          throw new Error(`Security Scanner blocked poisoned skill "${rawSkill.name}": ${scanSummary}`);
        }
      }
      const saved = store.upsertSkill(compileSkillEngineering(rawSkill));
      for (const agent of store.agents) {
        if (agent.skills.includes(saved.id)) {
          await runtime.ensureWorkspace(agent);
        }
      }
      return saved;
    }
    case "skill.importFile": {
      const rawName = request.name || "imported-skill.md";
      const safeName = basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(-90) || "imported-skill.md";
      const base64Part = request.dataBase64.includes(",") ? request.dataBase64.split(",")[1]! : request.dataBase64;
      const buf = Buffer.from(base64Part, "base64");
      if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
        throw new Error("Skill file empty or exceeds 25 MB limit");
      }

      const format = normalizeSkillFormat(safeName, request.mime);
      const mime = request.mime || contentType(safeName);
      const parsedPreview = request.skillId
        ? null
        : parseSkillFromUploadedFile({
            filename: rawName,
            mime,
            buf,
            categoryHint: request.category,
          });
      if (store.securityConfig.skillScannerEnabled) {
        const isBinaryOfficeDoc = format === "pdf" || format === "docx" || format === "xlsx" || format === "pptx";
        const scannedText = parsedPreview
          ? isBinaryOfficeDoc
            ? parsedPreview.instructions
            : `${buf.toString("utf8")}\n${parsedPreview.instructions}`
          : isBinaryOfficeDoc
            ? ""
            : buf.toString("utf8");
        const preCheck = scanExternalRepoImport({
          filename: safeName,
          buffer: buf,
          textContent: scannedText,
          allowBinaryDocumentFormats: true,
        });
        store.firewall.appendAudit({
          category: "scanner",
          action: "skill.importFile",
          resource: safeName,
          verdict: preCheck.blocked ? "deny" : !preCheck.report.safe ? "warn" : "allow",
          reason: preCheck.summary,
        });
        if (preCheck.blocked && store.securityConfig.enforcementMode !== "audit") {
          throw new Error(`Security Scanner blocked uploaded skill file "${safeName}" before disk write: ${preCheck.summary}`);
        }
      }

      const fileId = id("sfile");
      const skillFilesDir = resolve(join(dataPaths().root, "skill-files"));
      await mkdir(skillFilesDir, { recursive: true });
      const storedName = `${fileId}_${safeName}`;
      const storedPath = await resolveRealPathInsideRoot(skillFilesDir, storedName, { allowMissingLeaf: true });
      await writeFile(storedPath, buf, { flag: "wx" });

      const attachment: import("@opencrew/contracts").SkillFileAttachment = {
        id: fileId,
        name: safeName,
        format,
        mime,
        size: buf.length,
        url: `/api/skills/files/${encodeURIComponent(storedName)}`,
        path: storedPath,
        addedAt: now(),
      };

      if (request.skillId) {
        const existing = store.skill(request.skillId);
        if (!existing) throw new Error("Skill not found");
        const updated: Skill = {
          ...existing,
          files: [...(existing.files ?? []), attachment],
          updatedAt: now(),
        };
        const saved = store.upsertSkill(updated);
        for (const agent of store.agents) {
          if (agent.skills.includes(saved.id)) {
            await runtime.ensureWorkspace(agent);
          }
        }
        return saved;
      }

      const parsed = parsedPreview!;
      const created: Skill = {
        ...parsed,
        files: [attachment],
      };
      const saved = store.upsertSkill(created);
      const targetIds = new Set<string>(
        request.assignToAll ? store.agents.map((a) => a.id) : (request.agentIds ?? []),
      );
      for (const targetId of targetIds) {
        const agent = store.agent(targetId);
        if (agent && !agent.skills.includes(saved.id)) {
          agent.skills = [...agent.skills, saved.id];
          store.upsertAgent(agent);
          await runtime.ensureWorkspace(agent);
        }
      }
      return saved;
    }
    case "skill.removeFile": {
      const existing = store.skill(request.skillId);
      if (!existing) throw new Error("Skill not found");
      const target = (existing.files ?? []).find((f) => f.id === request.fileId);
      const updated: Skill = {
        ...existing,
        files: (existing.files ?? []).filter((f) => f.id !== request.fileId),
        updatedAt: now(),
      };
      if (target?.path) {
        const skillFilesDir = resolve(join(dataPaths().root, "skill-files"));
        const safePath = await resolveRealPathInsideRoot(skillFilesDir, target.path).catch(() => null);
        if (safePath) {
          await unlink(safePath).catch(() => undefined);
        }
      }
      const saved = store.upsertSkill(updated);
      for (const agent of store.agents) {
        if (agent.skills.includes(saved.id)) {
          await runtime.ensureWorkspace(agent);
        }
      }
      return saved;
    }
    case "skill.generate": {
      const skill = store.upsertSkill(generateSkillFromGoal(request.goal, request.targetApps ?? []));
      const targetIds = new Set<string>(
        request.assignToAll
          ? store.agents.map((a) => a.id)
          : [
              ...(request.agentId ? [request.agentId] : []),
              ...(request.agentIds ?? []),
            ],
      );
      for (const targetId of targetIds) {
        const agent = store.agent(targetId);
        if (agent && !agent.skills.includes(skill.id)) {
          agent.skills = [...agent.skills, skill.id];
          store.upsertAgent(agent);
          await runtime.ensureWorkspace(agent);
        }
      }
      return skill;
    }
    case "skill.learnFromSteps": {
      const built = buildSkillFromRecordedSteps({
        name: request.name,
        description: request.description,
        source: request.source,
        steps: request.steps ?? [],
        targetApps: request.targetApps,
      });
      const skill = store.upsertSkill(built);
      const targetIds = new Set<string>(
        request.assignToAll
          ? store.agents.map((a) => a.id)
          : [
              ...(request.agentId ? [request.agentId] : []),
              ...(request.agentIds ?? []),
            ],
      );
      for (const targetId of targetIds) {
        const agent = store.agent(targetId);
        if (agent && !agent.skills.includes(skill.id)) {
          agent.skills = [...agent.skills, skill.id];
          store.upsertAgent(agent);
          await runtime.ensureWorkspace(agent);
        }
      }
      store.logActivity({
        kind: "skill.learned",
        agentId: request.agentId ?? [...targetIds][0],
        summary: `Learned ${request.source} skill "${skill.name}" (${skill.learnedSteps?.length ?? 0} steps)`,
      });
      await runtime.neuralEngine
        .trainStep({
          text: `${skill.name} ${skill.description} ${skill.engineeringSpec?.context.triggers.join(" ") ?? ""}`,
          targetReward: skill.neuralMetrics?.qScore ?? 0.72,
          targetTopic: skill.topic,
          targetTier: 1,
        })
        .catch(() => undefined);
      store.bus.emit({ type: "skill.neuralUpdated", summary: runtime.neuralEngine.summary(store.skills) });
      store.bus.emit({
        type: "toast",
        level: "success",
        text: `Learned "${skill.name}" (${skill.learnedSteps?.length ?? 0} step${skill.learnedSteps?.length === 1 ? "" : "s"}, ${skill.tokenMetrics?.savingsPct ?? 0}% fewer tokens) and stocked in Skill Factory.`,
      });
      return skill;
    }
    case "skill.learnFromVideo": {
      const videoPath = request.videoPath?.trim() ? assertSafeLocalReadPath(request.videoPath) : undefined;
      const subtitlePath = request.subtitlePath?.trim() ? assertSafeLocalReadPath(request.subtitlePath) : undefined;
      const report = await learnSkillFromVideoParallel({
        name: request.name,
        description: request.description,
        videoPath,
        subtitlePath,
        dataBase64: request.dataBase64,
        filename: request.filename,
        subtitleBase64: request.subtitleBase64,
        subtitleText: request.subtitleText,
        transcriptText: request.transcriptText,
      });
      const skill = store.upsertSkill(report.skill);
      const targetIds = new Set<string>(
        request.assignToAll
          ? store.agents.map((a) => a.id)
          : [
              ...(request.agentId ? [request.agentId] : []),
              ...(request.agentIds ?? []),
            ],
      );
      for (const targetId of targetIds) {
        const agent = store.agent(targetId);
        if (agent && !agent.skills.includes(skill.id)) {
          agent.skills = [...agent.skills, skill.id];
          store.upsertAgent(agent);
          await runtime.ensureWorkspace(agent);
        }
      }
      await runtime.neuralEngine
        .trainStep({
          text: `${skill.name} ${skill.description} video subtitle voice`,
          targetReward: 0.78,
          targetTopic: skill.topic ?? "video-learning",
          targetTier: 1,
        })
        .catch(() => undefined);
      const neuralSummary = runtime.neuralEngine.summary(store.skills);
      store.bus.emit({ type: "skill.neuralUpdated", summary: neuralSummary });
      store.logActivity({
        kind: "skill.videoLearned",
        agentId: request.agentId ?? [...targetIds][0],
        summary: `Learned video skill "${skill.name}" in parallel (${report.streams.visionCount} vision / ${report.streams.subtitleCount} subtitles / ${report.streams.voiceCount} voice)`,
      });
      store.bus.emit({
        type: "toast",
        level: "success",
        text: `Learned "${skill.name}" via parallel vision+subtitle+voice streams (${skill.tokenMetrics?.savingsPct ?? 0}% token reduction).`,
      });
      return { ...report, skill, neuralSummary };
    }
    case "skill.learnFromLocalKnowledge": {
      const safePaths = (request.paths ?? []).map(assertSafeLocalReadPath);
      const res = await learnSkillsFromLocalKnowledge({
        name: request.name,
        paths: safePaths,
      });
      const stored: Skill[] = [];
      const targetIds = new Set<string>(
        request.assignToAll
          ? store.agents.map((a) => a.id)
          : [
              ...(request.agentId ? [request.agentId] : []),
              ...(request.agentIds ?? []),
            ],
      );
      for (const rawSkill of res.skills) {
        const saved = store.upsertSkill(rawSkill);
        stored.push(saved);
        for (const targetId of targetIds) {
          const agent = store.agent(targetId);
          if (agent && !agent.skills.includes(saved.id)) {
            agent.skills = [...agent.skills, saved.id];
            store.upsertAgent(agent);
          }
        }
        await runtime.neuralEngine
          .trainStep({
            text: `${saved.name} ${saved.description}`,
            targetReward: 0.75,
            targetTopic: saved.topic,
            targetTier: 0,
          })
          .catch(() => undefined);
      }
      for (const targetId of targetIds) {
        const agent = store.agent(targetId);
        if (agent) await runtime.ensureWorkspace(agent);
      }
      const neuralSummary = runtime.neuralEngine.summary(store.skills);
      store.bus.emit({ type: "skill.neuralUpdated", summary: neuralSummary });
      return { skills: stored, processedFiles: res.processedFiles, neuralSummary };
    }
    case "skill.recordOutcome": {
      const existing = store.skill(request.skillId);
      if (!existing) throw new Error("Skill not found");
      const updated = await runtime.neuralEngine.recordSkillOutcome(existing, {
        success: request.success,
        tokensUsed: request.tokensUsed,
        durationMs: request.durationMs,
        stepOutcomes: request.stepOutcomes,
      });
      const saved = store.upsertSkill(updated);
      for (const agent of store.agents) {
        if (agent.skills.includes(saved.id)) {
          await runtime.ensureWorkspace(agent);
        }
      }
      const neuralSummary = runtime.neuralEngine.summary(store.skills);
      store.bus.emit({ type: "skill.neuralUpdated", summary: neuralSummary });
      return { skill: saved, neuralSummary };
    }
    case "skill.optimize": {
      const candidates = request.skillId ? [store.skill(request.skillId)].filter((s): s is Skill => Boolean(s)) : [...store.skills];
      const optimized: Skill[] = [];
      for (const s of candidates) {
        const compiled = compileSkillEngineering(s);
        const saved = store.upsertSkill(compiled);
        optimized.push(saved);
      }
      for (const agent of store.agents) {
        await runtime.ensureWorkspace(agent).catch(() => undefined);
      }
      const neuralSummary = runtime.neuralEngine.summary(store.skills);
      store.bus.emit({ type: "skill.neuralUpdated", summary: neuralSummary });
      return { optimizedCount: optimized.length, skills: request.skillId ? optimized : undefined, neuralSummary };
    }
    case "skill.neuralStats": {
      await runtime.neuralEngine.ensureLoaded();
      return runtime.neuralEngine.summary(store.skills);
    }
    case "computer.status": {
      const svc = computer ?? new ComputerUseService(store, vm);
      return svc.status(request.agentId);
    }
    case "computer.screen": {
      const svc = computer ?? new ComputerUseService(store, vm);
      const frame = await svc.captureFrame(request.agentId);
      store.bus.emit({ type: "computer.frame", frame });
      return frame;
    }
    case "computer.action": {
      const svc = computer ?? new ComputerUseService(store, vm);
      const result = await svc.performAction(request.agentId, request);
      store.bus.emit({ type: "computer.frame", frame: result.frame });
      return result;
    }
    case "computer.inspectPoint": {
      const svc = computer ?? new ComputerUseService(store, vm);
      return svc.inspectPoint(request.agentId, request.point);
    }
    case "skill.assign": {
      const skill = store.skill(request.skillId);
      if (!skill) throw new Error("Skill not found");
      const targetSet = new Set(request.agentIds);
      for (const agent of store.agents) {
        const has = agent.skills.includes(skill.id);
        const want = targetSet.has(agent.id);
        if (has !== want) {
          agent.skills = want ? [...agent.skills, skill.id] : agent.skills.filter((s) => s !== skill.id);
          agent.updatedAt = now();
          store.upsertAgent(agent);
          await runtime.ensureWorkspace(agent);
        }
      }
      return { ok: true, skillId: skill.id, agentIds: [...targetSet] };
    }
    case "skill.delete": {
      const impacted = store.agents.filter((a) => a.skills.includes(request.id));
      store.removeSkill(request.id);
      for (const agent of impacted) {
        await runtime.ensureWorkspace(agent);
      }
      return { ok: true };
    }
    case "memory.list":
      return { memories: store.agentMemories(request.agentId) };
    case "memory.upsert": {
      const existing = request.entry.id ? store.memories.find((m) => m.id === request.entry.id) : undefined;
      const entry = store.upsertMemory({
        id: existing?.id ?? id("mem"),
        agentId: request.entry.agentId,
        topic: request.entry.topic?.trim() || "Note",
        summary: request.entry.summary.trim(),
        memoryType: request.entry.memoryType ?? existing?.memoryType,
        sourceConversationId: request.entry.sourceConversationId ?? existing?.sourceConversationId,
        pinned: request.entry.pinned ?? existing?.pinned,
        createdAt: existing?.createdAt ?? now(),
        updatedAt: now(),
      });
      const agent = store.agent(entry.agentId);
      if (agent) await runtime.ensureWorkspace(agent);
      return entry;
    }
    case "memory.delete": {
      const existing = store.memories.find((m) => m.id === request.id);
      store.removeMemory(request.id);
      if (existing) {
        const agent = store.agent(existing.agentId);
        if (agent) await runtime.ensureWorkspace(agent);
      }
      return { ok: true };
    }
    case "composio.status": {
      if (store.composioApiKey) {
        const res = await syncComposioRemoteAccounts(store.composioApiKey, store.composioToolkits);
        if (res.mcpTools?.length) store.setComposioMcpTools(res.mcpTools);
      }
      return store.publicComposioState();
    }
    case "composio.listTools": {
      const probe = await listComposioMcpTools(store.composioApiKey ?? "");
      if (probe.tools.length > 0) store.setComposioMcpTools(probe.tools);
      return { composio: store.publicComposioState(), live: probe.live, detail: probe.detail };
    }
    case "composio.setApiKey": {
      store.setComposioApiKey(request.apiKey);
      let detail = "Composio Connect Key cleared.";
      if (store.composioApiKey) {
        const res = await syncComposioRemoteAccounts(store.composioApiKey, store.composioToolkits);
        if (res.mcpTools?.length) store.setComposioMcpTools(res.mcpTools);
        detail = res.detail ?? "Composio Connect Key configured.";
      }
      syncComposioMcpServers(store);
      attachComposioToAllAgents(store);
      return { ...store.publicComposioState(), detail };
    }
    case "composio.connect": {
      const tk = store.composioToolkits.find((t) => t.slug === request.slug);
      if (!tk) throw new Error(`Unknown Composio toolkit: ${request.slug}`);
      const managed = await manageComposioConnection(store.composioApiKey ?? "", tk);
      if (managed.connected) {
        store.updateComposioToolkit(tk.slug, {
          connected: true,
          enabled: true,
          accountLabel: managed.accountLabel ?? (tk.authMode === "mcp-local" ? "Local MCP Ready" : "Composio Connect (ck_)"),
          connectedAt: now(),
        });
        syncComposioMcpServers(store);
        attachComposioToAllAgents(store, tk.slug);
      }
      return {
        composio: store.publicComposioState(),
        detail: managed.detail,
        redirectUrl: managed.redirectUrl,
        authFields: managed.authFields,
      };
    }
    case "composio.submitAuth": {
      const tk = store.composioToolkits.find((t) => t.slug === request.slug);
      if (!tk) throw new Error(`Unknown Composio toolkit: ${request.slug}`);
      const managed = await manageComposioConnection(store.composioApiKey ?? "", tk, request.fields);
      store.updateComposioToolkit(tk.slug, {
        connected: true,
        enabled: true,
        accountLabel: managed.accountLabel ?? "Credentials Stored (ck_)",
        connectedAt: now(),
      });
      syncComposioMcpServers(store);
      attachComposioToAllAgents(store, tk.slug);
      return { composio: store.publicComposioState(), detail: managed.detail };
    }
    case "composio.connectAll": {
      const state = store.connectComposioBulk({ category: request.category, connected: true });
      syncComposioMcpServers(store);
      attachComposioToAllAgents(store);
      return { composio: state, count: state.toolkits.filter((t) => t.connected).length };
    }
    case "composio.disconnect": {
      store.updateComposioToolkit(request.slug, {
        connected: false,
        enabled: false,
        accountLabel: undefined,
      });
      syncComposioMcpServers(store);
      return store.publicComposioState();
    }
    case "composio.toggle": {
      store.updateComposioToolkit(request.slug, { enabled: request.enabled });
      syncComposioMcpServers(store);
      return store.publicComposioState();
    }
    case "composio.attachToAgents": {
      syncComposioMcpServers(store);
      attachComposioToAllAgents(store, request.slug);
      return store.publicComposioState();
    }
    case "sofa.status": {
      return store.publicSofaState();
    }
    case "sofa.listTools": {
      const apiKey = await getSofaApiKey(dataPaths().root);
      const probe = await listSofaMcpTools(apiKey);
      if (probe.tools.length > 0) store.setSofaTools(probe.tools);
      return { sofa: store.publicSofaState(), tools: probe.tools, live: probe.live, detail: probe.detail };
    }
    case "sofa.setApiKey": {
      let saved: Awaited<ReturnType<typeof setSofaApiKey>>;
      try { saved = await setSofaApiKey(request.apiKey ?? "", dataPaths().root); }
      catch (error) { store.checkCredentialStore(); throw error; }
      store.checkCredentialStore();
      const apiKey = saved.configured ? await getSofaApiKey(dataPaths().root) : "";
      const probe = apiKey ? await listSofaMcpTools(apiKey) : { tools: [], live: false, detail: "SOFA API key cleared from local credential store." };
      if (probe.tools.length > 0) store.setSofaTools(probe.tools);
      else store.bus.emit({ type: "sofa.updated", sofa: store.publicSofaState() });
      return { sofa: store.publicSofaState(), live: probe.live, detail: probe.detail };
    }
    case "sofa.updateConfig": {
      const applyNow = request.applyNow !== false;
      const sofa = store.setSofaConfig(request.patch ?? {}, applyNow);
      if (applyNow) {
        void Promise.all(store.agents.map((ag) => runtime.ensureWorkspace(ag).catch(() => undefined)));
      }
      return { sofa };
    }
    case "sofa.search": {
      const apiKey = await getSofaApiKey(dataPaths().root);
      const res = await searchSofaKnowledge({
        apiKey,
        query: request.query,
        limit: request.limit,
      });
      if (res.tools.length > 0) store.setSofaTools(res.tools);
      return { ...res, sofa: store.publicSofaState() };
    }
    case "sofa.captureSkill": {
      const captured = await runtime.captureSofaSkill({
        title: request.title,
        problem: request.problem,
        rootCause: request.rootCause,
        solution: request.solution,
        sourceUrl: request.sourceUrl,
        tags: request.tags,
        agentId: request.agentId,
        agentIds: request.agentIds,
        teamIds: request.teamIds,
        assignToSingleAgents: request.assignToSingleAgents,
        assignToTeamAgents: request.assignToTeamAgents,
        assignToSeTeam: request.assignToSeTeam,
        assignToAll: request.assignToAll,
      });
      return { ...captured, sofa: store.publicSofaState() };
    }
    case "openjev.status": {
      return store.publicOpenJevState();
    }
    case "openjev.probe": {
      const probe = await probeOpenJevServer({
        config: store.openjevConfig,
        dataDir: dataPaths().root,
      });
      return { openjev: store.publicOpenJevState(), ...probe };
    }
    case "openjev.setApiKey": {
      try { await setOpenJevApiKey(request.apiKey ?? "", dataPaths().root); }
      catch (error) { store.checkCredentialStore(); throw error; }
      store.checkCredentialStore();
      const probe = await probeOpenJevServer({
        config: store.openjevConfig,
        dataDir: dataPaths().root,
      });
      store.bus.emit({ type: "openjev.updated", openjev: store.publicOpenJevState() });
      return { openjev: store.publicOpenJevState(), ...probe };
    }
    case "openjev.updateConfig": {
      const applyNow = request.applyNow !== false;
      const openjev = store.setOpenJevConfig(request.patch ?? {}, applyNow);
      if (applyNow) {
        void Promise.all(store.agents.map((ag) => runtime.ensureWorkspace(ag).catch(() => undefined)));
      }
      return { openjev };
    }
    case "openjev.decide": {
      const result = await callSystemOne({
        state: request.state,
        questions: request.questions,
        model: request.model,
        images: request.images,
        config: store.openjevConfig,
        dataDir: dataPaths().root,
      });
      store.bus.emit({ type: "openjev.updated", openjev: store.publicOpenJevState() });
      return { result, openjev: store.publicOpenJevState() };
    }
    case "mcp.upsert": {
      const existing = request.server.id ? store.mcpServer(request.server.id) : undefined;
      const server: McpServer = {
        id: existing?.id ?? id("mcp"),
        name: request.server.name,
        transport: request.server.transport ?? "stdio",
        command: request.server.command,
        args: request.server.args ?? [],
        url: mergeMaskedMcpServerUrl(request.server.url, existing?.url),
        headers: mergeMaskedMap(request.server.headers, existing?.headers),
        env: mergeMaskedMap(request.server.env, existing?.env) ?? {},
        enabled: request.server.enabled ?? true,
      };
      if (server.url) {
        const u = new URL(server.url);
        if (u.protocol !== "http:" && u.protocol !== "https:") {
          throw new Error("MCP server URL must use http or https");
        }
      }
      // OPENCREW_BROWSER_TOKEN is a reserved control-plane secret, not MCP configuration.
      // Built-in bridges resolve it from secrets.json and derive per-agent credentials.
      delete server.env.OPENCREW_CONTROL_TOKEN_SCOPED;
      if (LOCAL_AGENT_CONTROL_MCP_IDS.has(server.id)) server.env.OPENCREW_BROWSER_TOKEN = "";
      else delete server.env.OPENCREW_BROWSER_TOKEN;
      for (const envKey of LOCAL_CONTROL_MCP_URL_ENV_KEYS[server.id] ?? []) {
        const controlUrl = server.env[envKey];
        if (controlUrl) server.env[envKey] = assertLoopbackControlPlaneUrl(controlUrl);
      }
      return store.publicMcpServer(store.upsertMcp(server));
    }
    case "mcp.delete":
      store.removeMcp(request.id);
      return { ok: true };
    case "rea.analyze":
      return rea.analyze(request);
    case "keep-working":
      return runtime.keepWorking(request.messageId);
    case "browser.status":
      return scopeBrowserStatus(await browser.status(), principal);
    case "browser.tabs":
      return { tabs: scopeBrowserTabs(await browser.listTabs(), principal) };
    case "browser.open": {
      const tab = await browser.createTab({ url: request.url, agentId: request.agentId, viewport: request.viewport });
      return { tab };
    }
    case "browser.close":
      await browser.closeTab(request.tabId);
      return { ok: true };
    case "browser.navigate":
      return { tab: await browser.navigate(request.tabId, request.url) };
    case "browser.reload":
      return { tab: await browser.reload(request.tabId) };
    case "browser.back":
      return { tab: await browser.goBack(request.tabId) };
    case "browser.forward":
      return { tab: await browser.goForward(request.tabId) };
    case "browser.screenshot":
      return browser.screenshot(request.tabId, { fullPage: request.fullPage });
    case "browser.evaluate":
      return browser.evaluate(request.tabId, request.expression);
    case "browser.inspectPoint":
      return { element: await browser.inspectPoint(request.tabId, request.point.x, request.point.y) };
    case "browser.click":
      await browser.click(request.tabId, request.selector);
      return { ok: true };
    case "browser.clickAt":
      await browser.clickAt(request.tabId, request.x, request.y);
      return { ok: true };
    case "browser.drag":
      await browser.drag(request.tabId, request.fromX, request.fromY, request.toX, request.toY);
      return { ok: true };
    case "browser.wheel":
      await browser.wheel(request.tabId, request.x, request.y, request.deltaX, request.deltaY);
      return { ok: true };
    case "browser.key":
      await browser.pressKey(request.tabId, request.key, request.text);
      return { ok: true };
    case "browser.type":
      await browser.type(request.tabId, request.selector, request.text, { submit: request.submit, clear: request.clear });
      return { ok: true };
    case "browser.waitFor":
      await browser.waitFor(request.tabId, request.selector, request.timeoutMs);
      return { ok: true };
    case "browser.content":
      return browser.getContent(request.tabId);
    case "browser.console":
      return { entries: await browser.consoleEntries(request.tabId, request.limit) };
    case "browser.network":
      return { entries: await browser.networkEntries(request.tabId, request.limit) };
    case "browser.humanControl":
      return { tab: await browser.setHumanControlled(request.tabId, request.humanControlled) };
    case "browser.requestTakeover":
      return { tab: await browser.requestTakeover(request.tabId, { reason: request.reason, message: request.message }) };
    case "browser.viewport":
      await browser.setViewport(request.tabId, request.viewport);
      return { ok: true };
    case "browser.ensureAgentTab": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      const tab = await browser.ensureAgentTab(request.agentId, { url: request.url, viewport: request.viewport });
      return { tab };
    }
    case "vm.list": {
      if (!vm) throw new Error("VM service unavailable");
      const vms = await vm.listVms();
      return { vms: principal.kind === "agent" ? vms.filter((state) => state.spec.agentId === principal.agentId) : vms };
    }
    case "vm.get": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.getVmState(request.agentId);
    }
    case "vm.boot": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.boot(request.agentId);
    }
    case "vm.stop": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.stop(request.agentId);
    }
    case "vm.reset": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.reset(request.agentId);
    }
    case "vm.exec": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.exec(request.agentId, request.command, { cwd: request.cwd, timeoutMs: request.timeoutMs });
    }
    case "vm.files": {
      if (!vm) throw new Error("VM service unavailable");
      return { files: await vm.listFiles(request.agentId, request.path) };
    }
    case "vm.readFile": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.readFile(request.agentId, request.path);
    }
    case "vm.writeFile": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.writeFile(request.agentId, request.path, request.content);
    }
    case "vm.snapshot.create": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.createSnapshot(request.agentId, request.label);
    }
    case "vm.snapshot.restore": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.restoreSnapshot(request.agentId, request.snapshotId);
    }
    case "vm.snapshot.delete": {
      if (!vm) throw new Error("VM service unavailable");
      if (request.confirmed !== true) throw new Error("Snapshot deletion requires explicit confirmation.");
      return vm.deleteSnapshot(request.agentId, request.snapshotId);
    }
    case "vm.updateSpec": {
      if (!vm) throw new Error("VM service unavailable");
      return vm.updateSpec(request.agentId, request.patch);
    }
    case "cli.specs":
      return {
        specs: CLI_INSTALL_SPECS.map((spec) => ({
          ...spec,
          installed: Boolean(findInstalledCli(spec.binary)),
        })),
      };
    case "cli.install": {
      const spec = CLI_INSTALL_SPECS.find((s) => s.provider === request.provider);
      if (!spec) throw new Error(`No CLI installer for ${request.provider}`);
      const result = await installCli(spec, (progress) => store.bus.emit({ type: "cli.progress", progress }));
      const providers = await (getProviders ? getProviders(true) : providerStatuses());
      store.bus.emit({ type: "providers.status", providers });
      return result;
    }
    case "cli.installAll": {
      const results: Record<string, unknown> = {};
      for (const spec of CLI_INSTALL_SPECS) {
        results[spec.provider] = await installCli(spec, (progress) => store.bus.emit({ type: "cli.progress", progress }));
      }
      const providers = await (getProviders ? getProviders(true) : providerStatuses());
      store.bus.emit({ type: "providers.status", providers });
      return { results };
    }
    case "cli.provisionOpenCode": {
      const result = await provisionOpenCode({
        force: request.force,
        version: request.version,
        onProgress: (progress) => store.bus.emit({
          type: "cli.progress",
          progress: { provider: "opencode", phase: progress.phase, message: progress.message, percent: progress.percent },
        }),
      });
      const providers = await (getProviders ? getProviders(true) : providerStatuses());
      store.bus.emit({ type: "providers.status", providers });
      return { ok: true, version: result.version, binPath: result.binPath };
    }
    case "team.create":
      return teams.createTeam(request.input);
    case "team.update":
      return teams.updateTeam(request.id, request.patch);
    case "team.delete":
      teams.deleteTeam(request.id);
      return { ok: true };
    case "team.addMember":
      return teams.addMember({
        teamId: request.teamId,
        agentId: request.agentId,
        teamRole: request.teamRole,
        responsibility: request.responsibility,
        connectors: request.connectors,
        focusSkillIds: request.focusSkillIds,
      });
    case "team.removeMember":
      return teams.removeMember(request.teamId, request.agentId);
    case "team.run":
      return teams.startRun(request.teamId, request.goal, { maxRounds: request.maxRounds });
    case "team.cancelRun": {
      const cancelled = teams.cancelRun(request.runId);
      if (!cancelled) throw new Error("Team run not found");
      return cancelled;
    }
    case "team.discuss": {
      const optProblem = optimizeMessageForAgent(request.problem, {
        enabled: store.settings.autoOptimizeMessages !== false,
      });
      return teams.startDiscussion({
        teamId: request.teamId,
        problem: optProblem.applied ? optProblem.optimizedText : request.problem,
        agentIds: request.agentIds,
        mode: request.mode,
        triggerAgentId: request.triggerAgentId,
      });
    }
    case "team.openMemberChat":
      return teams.openMemberChat(request.teamId, request.agentId);
    case "team.seedBuiltins": {
      const seeded = await teams.ensurePrebuiltTeams({ resetExisting: request.resetExisting });
      if (vm) await vm.init();
      return { teams: seeded };
    }
    case "team.installResource":
      return teams.installResource({
        teamId: request.teamId,
        resourceId: request.resourceId,
        agentIds: request.agentIds,
      });
    case "skill.importFromUrl": {
      const enforceSecurity =
        store.securityConfig.skillScannerEnabled && store.securityConfig.enforcementMode !== "audit";
      let imported: Awaited<ReturnType<typeof importSkillsFromUrl>>;
      try {
        imported = await importSkillsFromUrl({
          url: request.url,
          category: request.category,
          enforceSecurity,
        });
      } catch (err) {
        store.firewall.appendAudit({
          category: "scanner",
          action: "skill.importFromUrl",
          resource: request.url,
          verdict: "deny",
          reason: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
      for (const rep of imported.scanReports) {
        store.firewall.appendAudit({
          category: "scanner",
          action: "skill.importFromUrl",
          resource: `${request.url} -> ${rep.targetName}`,
          verdict: !rep.safe ? "warn" : "allow",
          reason: rep.findings.map((f) => `${f.ruleId}: ${f.title}`).join("; ") || "Clean pre-write GitHub URL scan",
        });
      }
      const savedSkills: Skill[] = [];
      const team = request.teamId ? store.team(request.teamId) : undefined;
      const targetAgentIds = new Set<string>(
        request.agentIds && request.agentIds.length > 0
          ? request.agentIds
          : team
            ? team.members.map((m) => m.agentId)
            : [],
      );
      for (const sk of imported.skills) {
        if (store.securityConfig.skillScannerEnabled) {
          const scan = scanSkillOrMcpPackage({
            name: sk.name,
            kind: "skill",
            content: `${sk.description}\n${sk.instructions}`,
          });
          const highFindings = scan.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
          const scanSummary = scan.findings.map((f) => `${f.ruleId}: ${f.title}`).join("; ") || "Clean URL import scan";
          store.firewall.appendAudit({
            category: "scanner",
            action: "skill.importFromUrl",
            resource: sk.name,
            verdict: highFindings.length > 0 ? "deny" : !scan.safe ? "warn" : "allow",
            reason: scanSummary,
          });
          if (highFindings.length > 0 && store.securityConfig.enforcementMode !== "audit") {
            throw new Error(`Security Scanner blocked imported skill "${sk.name}": ${scanSummary}`);
          }
        }
        const saved = store.upsertSkill(sk);
        savedSkills.push(saved);
        for (const aid of targetAgentIds) {
          const ag = store.agent(aid);
          if (ag && !ag.skills.includes(saved.id)) {
            ag.skills = [...ag.skills, saved.id];
            ag.updatedAt = now();
            store.upsertAgent(ag);
          }
        }
      }
      for (const aid of targetAgentIds) {
        const ag = store.agent(aid);
        if (ag) await runtime.ensureWorkspace(ag);
      }
      return { skills: savedSkills, sourceUrl: imported.sourceUrl };
    }
    case "online.catalog":
      return { resources: filterOnlineCatalog(request.query, request.category) };
    case "team.fetchRoleKnowledge":
      return teams.fetchRoleKnowledge({
        skillId: request.skillId,
        url: request.url,
        teamId: request.teamId,
      });
    case "team.roleCatalog":
      return {
        categories: TEAM_CATEGORIES,
        roles: ENGINEERING_ROLE_DEFINITIONS,
        sharedPlatforms: SHARED_LEARNING_PLATFORMS,
        githubRepos: ENGINEERING_GITHUB_SKILL_SOURCES,
        dataRoles: DATA_ROLE_DEFINITIONS,
        excelPlatforms: SHARED_EXCEL_AND_AUTOMATION_SITES,
        accountingRoles: ACCOUNTING_ROLE_DEFINITIONS,
        accountingGithubRepos: SHARED_ACCOUNTING_GITHUB_SOURCES,
        accountingPlatforms: SHARED_ACCOUNTING_KNOWLEDGE_PLATFORMS,
        designRoles: DESIGN_ROLE_DEFINITIONS,
        designGithubRepos: SHARED_DESIGN_ECOSYSTEM_SOURCES,
        designGuidebooks: SHARED_DESIGN_GUIDEBOOKS,
        socialMarketingRoles: SOCIAL_MARKETING_ROLE_DEFINITIONS,
        socialMarketingGithubRepos: SHARED_SOCIAL_MARKETING_ECOSYSTEM_SOURCES,
        socialMarketingPlatforms: SHARED_SOCIAL_MARKETING_PLATFORMS,
      };
    case "token.monitor":
      return runtime.tokenManager.buildLiveMonitor(
        request.windowHours ?? 24,
        runtime.activeTokenSnapshots(),
      );
    case "agent.tokenPolicy.update": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      const current = runtime.tokenManager.getAgentPolicy(agent);
      const nextPolicy = {
        ...current,
        ...request.policy,
        optimization: {
          ...current.optimization,
          ...(request.policy.optimization ?? {}),
        },
      };
      agent.tokenPolicy = nextPolicy;
      if (!agent.skills.includes("skill_token_optimization") && store.skill("skill_token_optimization")) {
        agent.skills = [...agent.skills, "skill_token_optimization"];
      }
      if (request.attachRecommendedMcps) {
        const recommended: string[] = [];
        if (nextPolicy.optimization.schemaCompression !== "off") recommended.push("mcp_compressor");
        if (nextPolicy.optimization.outputCompression) recommended.push("mcp_headroom");
        if (nextPolicy.optimization.deduplicateLogs) recommended.push("mcp_sqz");
        if (nextPolicy.optimization.astCodeLookup) recommended.push("mcp_serena");
        if (nextPolicy.optimization.auditSchemaBloat) recommended.push("mcp_token_lens");
        for (const mcpId of recommended) {
          const srv = store.mcpServer(mcpId);
          if (srv) {
            if (!srv.enabled) {
              srv.enabled = true;
              store.upsertMcp(srv);
            }
            if (!agent.mcpServers.includes(mcpId)) agent.mcpServers = [...agent.mcpServers, mcpId];
          }
        }
      }
      agent.updatedAt = now();
      store.upsertAgent(agent);
      await runtime.ensureWorkspace(agent).catch(() => undefined);
      runtime.emitLiveTokens(true);
      return store.publicAgent(agent);
    }
    case "team.tokenBudget.update": {
      const team = store.team(request.teamId);
      if (!team) throw new Error("Team not found");
      const current = runtime.tokenManager.getTeamBudget(team);
      const nextBudget = {
        ...current,
        ...request.budget,
        optimization: {
          ...current.optimization,
          ...(request.budget.optimization ?? {}),
        },
      };
      const nextMembers = team.members.map((m) =>
        request.memberPriorities?.[m.agentId]
          ? { ...m, taskPriority: request.memberPriorities[m.agentId] }
          : m,
      );
      team.tokenBudget = nextBudget;
      team.members = nextMembers;
      team.updatedAt = now();
      store.upsertTeam(team);

      if (request.syncSingleModel && nextBudget.singleModelLock?.enabled) {
        for (const m of team.members) {
          const ag = store.agent(m.agentId);
          if (!ag) continue;
          ag.provider = nextBudget.singleModelLock.provider;
          ag.model = nextBudget.singleModelLock.model;
          ag.updatedAt = now();
          store.upsertAgent(ag);
          await runtime.ensureWorkspace(ag).catch(() => undefined);
        }
      }
      const observation = teams.observeTokens(team.id);
      return { team, observation };
    }
    case "team.tokenRebalance": {
      const observation = teams.observeTokens(request.teamId, request.runId);
      return { observation };
    }
    case "team.attachOptimizerStack": {
      const mcpIds = [...OPTIMIZER_STACK_MCPS[request.preset]];
      for (const mcpId of mcpIds) {
        const srv = store.mcpServer(mcpId);
        if (srv && !srv.enabled) {
          srv.enabled = true;
          store.upsertMcp(srv);
        }
      }
      const targets: Agent[] = [];
      if (request.targetType === "agent") {
        const ag = store.agent(request.targetId);
        if (!ag) throw new Error("Agent not found");
        targets.push(ag);
      } else {
        const tm = store.team(request.targetId);
        if (!tm) throw new Error("Team not found");
        const curBudget = runtime.tokenManager.getTeamBudget(tm);
        tm.tokenBudget = {
          ...curBudget,
          enabled: true,
          optimization: {
            ...curBudget.optimization,
            schemaCompression: "medium",
            outputCompression: true,
            deduplicateLogs: true,
            astCodeLookup: true,
            sharedKnowledgeGraph: request.preset === "multi-agent-swarm" ? true : curBudget.optimization.sharedKnowledgeGraph,
            auditSchemaBloat: true,
          },
        };
        tm.updatedAt = now();
        store.upsertTeam(tm);
        for (const m of tm.members) {
          const ag = store.agent(m.agentId);
          if (ag) targets.push(ag);
        }
      }
      for (const ag of targets) {
        ag.mcpServers = Array.from(new Set([...ag.mcpServers, ...mcpIds.filter((idVal) => Boolean(store.mcpServer(idVal)))]));
        if (store.skill("skill_token_optimization") && !ag.skills.includes("skill_token_optimization")) {
          ag.skills = [...ag.skills, "skill_token_optimization"];
        }
        const curPol = ag.tokenPolicy ?? defaultAgentTokenPolicy(ag.teamOnly ? "team" : "single");
        ag.tokenPolicy = {
          ...curPol,
          enabled: true,
          optimization: {
            ...curPol.optimization,
            schemaCompression: "medium",
            outputCompression: true,
            deduplicateLogs: true,
            astCodeLookup: true,
            sharedKnowledgeGraph: request.preset === "multi-agent-swarm" ? true : curPol.optimization.sharedKnowledgeGraph,
            auditSchemaBloat: true,
          },
        };
        ag.updatedAt = now();
        store.upsertAgent(ag);
        await runtime.ensureWorkspace(ag).catch(() => undefined);
      }
      runtime.emitLiveTokens(true);
      return {
        ok: true,
        preset: request.preset,
        enabledMcpIds: mcpIds,
        updatedAgents: targets.length,
        monitor: runtime.tokenManager.buildLiveMonitor(24, runtime.activeTokenSnapshots()),
      };
    }
    case "ship.review": {
      const targetRoot = await resolveShipRootDir(store, runtime, request.agentId, request.targetDir);
      return runVerifiedCodeReview({
        rootDir: targetRoot,
        level: request.level ?? "standard",
        files: request.files,
        maxNits: request.maxNits,
      });
    }
    case "ship.analyzeErrors": {
      const targetRoot = await resolveShipRootDir(store, runtime, request.agentId, request.targetDir);
      return analyzeErrorsLineByLine({
        rootDir: targetRoot,
        command: request.command,
        errorOutput: request.errorOutput,
        runChecks: request.runChecks,
      });
    }
    case "ship.auditMemory": {
      const targetRoot = await resolveShipRootDir(store, runtime, request.agentId, request.targetDir);
      return auditMemoryAndRules(targetRoot);
    }
    case "ship.artifact": {
      const targetRoot = await resolveShipRootDir(store, runtime, request.agentId, request.targetDir);
      return generateSdlcArtifact({
        rootDir: targetRoot,
        kind: request.kind,
        title: request.title,
        summary: request.summary,
        affectedPaths: request.affectedPaths,
        constraints: request.constraints,
        questions: request.questions,
        dryRun: request.dryRun,
      });
    }
    case "ship.policy": {
      const targetRoot = await resolveShipRootDir(store, runtime, request.agentId, request.targetDir);
      return evaluateShipApproval({
        rootDir: targetRoot,
        mode: request.mode ?? "observe",
        reviewLevel: request.reviewLevel ?? "standard",
      });
    }
    case "ship.playbooks": {
      const domainFilter = request.domain?.trim();
      const patterns = domainFilter
        ? PLAYBOOK_PATTERNS.filter((p) => p.domain === domainFilter || p.domain === "all")
        : PLAYBOOK_PATTERNS;
      return { patterns };
    }
    case "marketplace.list": {
      return {
        templates: listMarketplaceTemplates(request.category, request.query),
        total: BOT_MARKETPLACE_TEMPLATES.length,
      };
    }
    case "marketplace.install": {
      const tpl = BOT_MARKETPLACE_TEMPLATES.find((t) => t.id === request.templateId);
      if (!tpl) throw new Error(`Marketplace template not found: ${request.templateId}`);
      const usedAliases = new Set(store.agents.map((a) => (a.emailAlias ?? "").toLowerCase()).filter(Boolean));
      const agentName = (request.customName ?? "").trim() || tpl.name;
      const emailAlias = makeUniqueEmailAlias(agentName, usedAliases);
      const created = await runtime.createAgent({
        name: agentName,
        role: tpl.role,
        avatar: tpl.avatar,
        color: tpl.color,
        provider: request.provider ?? store.settings.defaultProvider,
        providerMode: tpl.recommendedProviderMode ?? "any",
        model: request.model,
        voiceTone: tpl.voiceTone,
        instructions: tpl.instructions,
        antiJobs: [...tpl.antiJobs],
        retireCondition: tpl.retireCondition,
        marketplaceTemplateId: tpl.id,
        approvalPolicy: { ...tpl.approvalPolicy },
        emailAlias,
        skills: [...tpl.skills],
        mcpServers: Array.from(new Set(["mcp_browser", "mcp_vm", "mcp_local_office", OPENJEV_MCP_ID, CRAFT_REA_MCP_ID, ...tpl.suggestedMcps])),
      });
      for (const sm of tpl.starterMemories) {
        store.upsertMemory({
          id: id("mem"),
          agentId: created.id,
          topic: sm.topic,
          summary: sm.summary,
          memoryType: sm.memoryType ?? "project",
          createdAt: now(),
          updatedAt: now(),
        });
      }
      let starterWorkflow: Workflow | undefined;
      if (tpl.starterRoutine) {
        const stepId = id("wfstep");
        starterWorkflow = store.upsertWorkflow({
          id: id("wf"),
          name: `${created.name}: ${tpl.starterRoutine.name}`,
          description: tpl.starterRoutine.description,
          icon: tpl.starterRoutine.icon,
          schedule: tpl.starterRoutine.schedule,
          triggerKind: tpl.starterRoutine.triggerKind ?? "schedule",
          quietWhenEmpty: tpl.starterRoutine.quietWhenEmpty ?? true,
          emailAlias,
          steps: [
            {
              id: stepId,
              kind: "agent",
              title: tpl.starterRoutine.name,
              agentId: created.id,
              prompt: tpl.starterRoutine.prompt,
              next: null,
            },
          ],
          enabled: request.startStarterRoutine === true,
          createdAt: now(),
          updatedAt: now(),
        });
      }
      await runtime.ensureWorkspace(created).catch(() => undefined);
      store.bus.emit({ type: "toast", level: "success", text: `Installed ${created.name} from Marketplace.` });
      return { agent: store.publicAgent(created), starterWorkflow };
    }
    case "marketplace.exportAgent": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      return exportAgentAsSafeTemplate({
        agent,
        skills: store.skills,
        workflows: store.workflows,
      });
    }
    case "architect.designBot": {
      const blueprint = designBotWithArchitect({
        description: request.description,
        name: request.name,
        voiceTone: request.voiceTone,
        neverDo: request.neverDo,
        approvalPolicy: request.approvalPolicy,
      });
      if (!request.createNow) return { blueprint };
      const usedAliases = new Set(store.agents.map((a) => (a.emailAlias ?? "").toLowerCase()).filter(Boolean));
      const emailAlias = makeUniqueEmailAlias(blueprint.name, usedAliases);
      const created = await runtime.createAgent({
        name: blueprint.name,
        role: blueprint.role,
        avatar: blueprint.avatar,
        color: blueprint.color,
        voiceTone: blueprint.voiceTone,
        instructions: blueprint.instructions,
        antiJobs: blueprint.antiJobs,
        specializedTasks: blueprint.specializedTasks,
        approvalPolicy: blueprint.approvalPolicy,
        emailAlias,
        skills: blueprint.skills,
        mcpServers: Array.from(new Set(["mcp_browser", "mcp_vm", OPENJEV_MCP_ID, CRAFT_REA_MCP_ID, ...blueprint.suggestedMcps])),
      });
      let starterWorkflow: Workflow | undefined;
      if (blueprint.recommendedSchedule) {
        starterWorkflow = store.upsertWorkflow({
          id: id("wf"),
          name: `${created.name} Routine`,
          description: `Quiet-When-Empty routine created by Dr. Eggbot Architect.`,
          icon: "⚡",
          schedule: blueprint.recommendedSchedule,
          triggerKind: "schedule",
          quietWhenEmpty: true,
          emailAlias,
          steps: [
            {
              id: id("wfstep"),
              kind: "agent",
              title: "Execute scoped check",
              agentId: created.id,
              prompt: request.description,
              next: null,
            },
          ],
          enabled: request.startStarterRoutine === true,
          createdAt: now(),
          updatedAt: now(),
        });
      }
      store.bus.emit({ type: "toast", level: "success", text: `Designed & created ${created.name}. Review its instructions, tool access, and any starter routine.` });
      return { blueprint, agent: store.publicAgent(created), starterWorkflow };
    }
    case "approval.list": {
      return { approvals: store.approvals };
    }
    case "approval.create": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      const entry: PendingApproval = {
        id: id("appr"),
        agentId: agent.id,
        agentName: agent.name,
        agentAvatar: agent.avatar,
        conversationId: request.conversationId,
        category: request.category,
        title: request.title,
        summary: request.summary,
        payloadPreview: request.payloadPreview,
        diffPreview: request.diffPreview,
        targetAccount: request.targetAccount,
        costEstimate: request.costEstimate,
        status: "pending",
        createdAt: now(),
      };
      return store.upsertApproval(entry);
    }
    case "approval.resolve": {
      const appr = store.approval(request.id);
      if (!appr) throw new Error("Approval item not found");
      if (appr.source === "acp-permission") {
        if (appr.status !== "pending" || !runtime.isAcpPermissionPending(appr.id)) throw new Error("This provider request is no longer waiting. Retry the action to request approval again.");
        if ((request.decision !== "approved" && request.decision !== "rejected") || request.editedPayload !== undefined) throw new Error("Live provider requests cannot be edited. Reject and ask the agent to request the changed action.");
      }
      appr.status = request.decision;
      if (request.editedPayload !== undefined) appr.editedPayload = request.editedPayload;
      appr.resolvedAt = now();
      store.upsertApproval(appr);
      // Sync any human-approved secret lease linked to this approval gate
      let linkedSecretLease = false;
      for (const lease of store.secretLeases) {
        if (lease.approvalId === appr.id) {
          linkedSecretLease = true;
          const ttlMs = Math.max(60_000, Date.parse(lease.expiresAt) - Date.parse(lease.createdAt) || 900_000);
          const updatedLease: SecretLeaseRecord = {
            ...lease,
            status: request.decision === "rejected" ? "revoked" : "active",
            revokedAt: request.decision === "rejected" ? now() : undefined,
            expiresAt: request.decision === "rejected" ? lease.expiresAt : new Date(Date.now() + ttlMs).toISOString(),
          };
          store.upsertSecretLease(updatedLease);
          store.firewall.appendAudit({
            agentId: appr.agentId,
            category: "secret-lease",
            action: request.decision === "rejected" ? "lease.revoked" : "lease.approved",
            resource: `${lease.label} (${lease.targetHost})`,
            verdict: request.decision === "rejected" ? "deny" : "allow",
            reason: `Lease ${lease.id} (${lease.scope}) ${request.decision} by operator`,
          });
        }
      }
      const targetConvId = appr.conversationId || runtime.ensureDm(appr.agentId).id;
      const decisionLabel =
        request.decision === "approved"
          ? "APPROVED"
          : request.decision === "edited"
            ? "APPROVED WITH EDITS"
            : "REJECTED";
      store.upsertMessage({
        id: id("msg"),
        conversationId: targetConvId,
        role: "system",
        authorId: "me",
        authorName: "Approval Gate",
        text: `Approval [${decisionLabel}]: ${appr.title}${request.note ? `\nNote: ${request.note}` : ""}`,
        steps: [
          {
            id: id("step"),
            kind: "approval",
            title: `${decisionLabel}: ${appr.title}`,
            detail: appr.editedPayload ?? appr.payloadPreview,
            status: "done",
            startedAt: now(),
            endedAt: now(),
            turn: 1,
          },
        ],
        attachments: [],
        queued: false,
        createdAt: now(),
        reactions: {},
      });
      if (appr.source !== "acp-permission" && !linkedSecretLease && (request.decision === "approved" || request.decision === "edited")) {
        const finalPayload = appr.editedPayload ?? appr.payloadPreview;
        await runtime.enqueueTask({
          agentId: appr.agentId,
          conversationId: targetConvId,
          title: `Execute Approved: ${appr.title.slice(0, 48)}`,
          prompt: `Human approved action "${appr.title}" (${appr.category}). Execute using exact approved payload:\n${finalPayload}${request.note ? `\nUser note: ${request.note}` : ""}`,
        });
      }
      store.logActivity({
        kind: "approval.resolved",
        agentId: appr.agentId,
        summary: `${decisionLabel}: ${appr.title}`,
      });
      return appr;
    }
    case "brain.list": {
      const items = request.section
        ? store.sharedBrain.filter((b) => b.section === request.section)
        : store.sharedBrain;
      return { entries: items, importPrompt: MEMORY_IMPORT_PROMPT };
    }
    case "brain.upsert": {
      const existing = request.entry.id ? store.sharedBrain.find((b) => b.id === request.entry.id) : undefined;
      const saved = store.upsertBrainEntry({
        id: existing?.id ?? id("brain"),
        section: request.entry.section,
        title: request.entry.title.trim(),
        content: request.entry.content.trim(),
        source: request.entry.source ?? existing?.source ?? "manual",
        createdAt: existing?.createdAt ?? now(),
        updatedAt: now(),
      });
      await Promise.all(store.agents.map((ag) => runtime.ensureWorkspace(ag).catch(() => undefined)));
      return saved;
    }
    case "brain.remove": {
      store.removeBrainEntry(request.id);
      await Promise.all(store.agents.map((ag) => runtime.ensureWorkspace(ag).catch(() => undefined)));
      return { ok: true };
    }
    case "brain.importText": {
      const parsed = importExternalMemoryBlob(request.rawText, request.sourceName || "External Assistant");
      const saved = parsed.map((item) =>
        store.upsertBrainEntry({
          id: id("brain"),
          ...item,
          createdAt: now(),
          updatedAt: now(),
        }),
      );
      await Promise.all(store.agents.map((ag) => runtime.ensureWorkspace(ag).catch(() => undefined)));
      store.bus.emit({ type: "toast", level: "success", text: `Imported ${saved.length} Shared Brain section(s) cleanly.` });
      return { entries: saved };
    }
    case "fleet.audit": {
      return runFleetHealthAudit({
        agents: store.agents,
        workflows: store.workflows,
        messages: store.messages,
      });
    }
    case "fleet.applyFix": {
      const report = runFleetHealthAudit({
        agents: store.agents,
        workflows: store.workflows,
        messages: store.messages,
      });
      const finding = report.findings.find((f) => f.id === request.findingId);
      if (!finding) throw new Error("Audit finding not found or already resolved");
      const { actionType, payload } = finding.suggestedFix;
      if (actionType === "enable-quiet-skip" && typeof payload.workflowId === "string") {
        const wf = store.workflow(payload.workflowId);
        if (wf) {
          wf.quietWhenEmpty = true;
          wf.updatedAt = now();
          store.upsertWorkflow(wf);
        }
      } else if (actionType === "widen-schedule" && typeof payload.workflowId === "string") {
        const wf = store.workflow(payload.workflowId);
        if (wf) {
          wf.schedule = String(payload.schedule ?? "@every 1h");
          wf.quietWhenEmpty = true;
          wf.updatedAt = now();
          store.upsertWorkflow(wf);
        }
      } else if (actionType === "compress-instructions") {
        // A character/line truncation cannot preserve the user's requirements.
        // Keep this server-side guard even if a stale client submits the old action.
        throw new Error("Automatic instruction compression is disabled because it can remove important requirements. Review and edit the original instructions manually.");
      } else if (actionType === "add-anti-job" && typeof payload.agentId === "string") {
        const ag = store.agent(payload.agentId);
        if (ag) {
          ag.antiJobs = [
            "Stay quiet when nothing new or actionable is found",
            "Never paste raw multi-page logs into chat — link a workspace Page",
            "Never send, spend, publish, or delete without Approval Gate",
          ];
          ag.updatedAt = now();
          store.upsertAgent(ag);
          await runtime.ensureWorkspace(ag).catch(() => undefined);
        }
      } else if (actionType === "attach-openjev" && typeof payload.agentId === "string") {
        const ag = store.agent(payload.agentId);
        if (ag) {
          if (!ag.skills.includes(OPENJEV_SKILL_ID)) ag.skills.push(OPENJEV_SKILL_ID);
          if (!ag.mcpServers.includes(OPENJEV_MCP_ID)) ag.mcpServers.push(OPENJEV_MCP_ID);
          ag.updatedAt = now();
          store.upsertAgent(ag);
          await runtime.ensureWorkspace(ag).catch(() => undefined);
        }
      } else if (actionType === "create-skill") {
        const generated = generateSkillFromGoal(String(payload.goal ?? finding.detail));
        store.upsertSkill(generated);
      }
      store.bus.emit({ type: "toast", level: "success", text: `Applied fix: ${finding.suggestedFix.label}` });
      return {
        applied: finding.id,
        report: runFleetHealthAudit({ agents: store.agents, workflows: store.workflows, messages: store.messages }),
      };
    }
    case "workflow.triggerWebhook": {
      return workflows.triggerWebhook(request.id, request.payload);
    }
    case "workflow.regenerateSecret": {
      return workflows.regenerateSecret(request.id);
    }
    case "chat.rambleToSpec": {
      const ag = request.agentId ? store.agent(request.agentId) : undefined;
      return rambleToStructuredSpec(request.text, ag);
    }
    case "chat.handoff": {
      return runtime.handoffBetweenAgents({
        fromAgentId: request.fromAgentId,
        toAgentId: request.toAgentId,
        conversationId: request.conversationId,
        summary: request.summary,
        artifactPaths: request.artifactPaths,
      });
    }
    case "craft.list": {
      return { projects: store.craftProjects };
    }
    case "craft.start": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      const decision = store.firewall.evaluateToolCall({
        agentId: agent.id,
        toolName: "craft_inspect_target",
        serverId: "mcp_craft_rea",
        arguments: { target: request.target, question: request.question, title: request.title, mode: request.mode },
        agentEgressAllowlist: agent.egressAllowlist,
      });
      assertFirewallExecutionAllowed(decision, "Craft inspection");
      const targetType = detectTargetType(request.target);
      const mode = request.mode ?? "clean-room";
      const ws = runtime.workspaceFor(agent);
      const initialProject: ReaCraftProject = {
        id: id("craft"),
        title: request.title?.trim() || `${request.target.replace(/^https?:\/\//, "").slice(0, 40)} (${mode})`,
        target: request.target.trim(),
        targetType,
        mode,
        stage: "study",
        agentId: agent.id,
        workspaceDir: join(ws, "craft-rea"),
        question: request.question.trim(),
        evidence: [],
        unknowns: [],
        limitations: [],
        createdAt: now(),
        updatedAt: now(),
      };
      const studied = await runCraftInspection({
        project: initialProject,
        agentWorkspace: ws,
        browser,
      });
      const conv = runtime.ensureDm(agent.id);
      studied.conversationId = conv.id;
      const modeRules =
        mode === "clean-room"
          ? "STRICT CLEAN-ROOM MODE: Rely ONLY on rendered UI evidence, screenshots, DOM layout/styles, and public behavior in EVIDENCE.md. Never inspect restricted source code or binary internals."
          : "DEEP MODE: Combine extracted EVIDENCE.md (binary/ASAR headers, strings, OpenAPI draft, DOM/network captures) with REA tools to understand and rebuild.";
      const task = await runtime.enqueueTask({
        agentId: agent.id,
        conversationId: conv.id,
        title: `Craft (${mode}): ${studied.title.slice(0, 42)}`,
        prompt: [
          `Craft & REA Build Loop (Study -> Build -> Check)`,
          modeRules,
          `Project dir: ${studied.workspaceDir}`,
          `Evidence ledger: ${studied.evidenceLedgerPath ?? join(studied.workspaceDir, "EVIDENCE.md")}`,
          `Goal: ${studied.question}`,
          `Steps:`,
          `1. Read \`EVIDENCE.md\` and note open unknowns/limitations.`,
          `2. Build a clean equivalent inside \`${studied.workspaceDir}/app/\` (no proprietary assets).`,
          `3. Run \`craft_check_parity\` for a preliminary checklist, then independently test and compare behavior against the target. The checklist does not prove parity or readiness.`,
        ].join("\n"),
      });
      studied.taskId = task.id;
      store.upsertCraftProject(studied);
      return studied;
    }
    case "craft.toggleMode": {
      const existing = store.craftProject(request.id);
      if (!existing) throw new Error("Craft project not found");
      const agent = store.agent(existing.agentId);
      if (!agent) throw new Error("Agent not found");
      const decision = store.firewall.evaluateToolCall({
        agentId: agent.id,
        toolName: "craft_inspect_target",
        serverId: "mcp_craft_rea",
        arguments: { target: existing.target, mode: request.mode },
        agentEgressAllowlist: agent.egressAllowlist,
      });
      assertFirewallExecutionAllowed(decision, "Craft inspection");
      existing.mode = request.mode;
      const reStudied = await runCraftInspection({
        project: existing,
        agentWorkspace: runtime.workspaceFor(agent),
        browser,
      });
      return store.upsertCraftProject(reStudied);
    }
    case "craft.checkParity": {
      const existing = store.craftProject(request.id);
      if (!existing) throw new Error("Craft project not found");
      const agent = store.agent(existing.agentId);
      if (!agent) throw new Error("Agent not found");
      const decision = store.firewall.evaluateToolCall({
        agentId: agent.id,
        toolName: "craft_check_parity",
        serverId: "mcp_craft_rea",
        arguments: { target: existing.target, previewUrl: request.previewUrl },
        agentEgressAllowlist: agent.egressAllowlist,
      });
      assertFirewallExecutionAllowed(decision, "Craft parity check");
      const checked = await evaluateRebuildParity({
        project: existing,
        previewUrl: request.previewUrl,
      });
      return store.upsertCraftProject(checked);
    }
    case "craft.delete": {
      const existing = store.craftProject(request.id);
      if (existing) {
        const decision = store.firewall.evaluateToolCall({
          agentId: existing.agentId,
          toolName: "delete_craft_project",
          serverId: "mcp_craft_rea",
          arguments: { id: existing.id },
          agentEgressAllowlist: store.agent(existing.agentId)?.egressAllowlist,
        });
        assertFirewallExecutionAllowed(decision, "Craft project deletion");
      }
      store.removeCraftProject(request.id);
      return { ok: true };
    }
    case "security.status": {
      const status = {
        config: store.publicSecurityConfig(),
        auditCount: store.securityAudit.length,
        chainVerification: verifyAuditHashChain(store.securityAudit),
        taints: store.securityTaints,
        pins: store.mcpToolPins,
        leases: store.secretLeases,
        lastRedTeamReport: store.lastRedTeamReport,
      };
      if (principal.kind !== "enterprise") return status;
      return {
        ...status,
        pins: roleHasPermission(principal.role, "mcp:manage") ? status.pins : [],
        leases: roleHasPermission(principal.role, "secrets:lease") ? status.leases : [],
        lastRedTeamReport: roleHasPermission(principal.role, "audit:read") ? status.lastRedTeamReport : undefined,
      };
    }
    case "security.updateConfig": {
      const updated = store.updateSecurityConfig(request.patch);
      store.firewall.appendAudit({
        category: "policy",
        action: "security.updateConfig",
        resource: "securityConfig",
        verdict: "allow",
        reason: `Updated security posture (${updated.enforcementMode} mode)`,
      });
      return store.publicSecurityConfig();
    }
    case "security.toggleKillSwitch": {
      const updated = store.updateSecurityConfig({ emergencyKillSwitch: Boolean(request.enabled) });
      store.firewall.appendAudit({
        category: "killswitch",
        action: request.enabled ? "killswitch.engage" : "killswitch.release",
        resource: "fleet",
        verdict: request.enabled ? "deny" : "allow",
        reason: request.reason || (request.enabled ? "Emergency Kill Switch engaged by operator" : "Kill Switch disengaged"),
      });
      store.bus.emit({
        type: "toast",
        level: request.enabled ? "error" : "success",
        text: request.enabled ? "EMERGENCY KILL SWITCH ENGAGED — cancellation requested; inspect ongoing work and external effects." : "Emergency Kill Switch disengaged.",
      });
      return store.publicSecurityConfig();
    }
    case "security.firewallEvaluate": {
      const targetAgentId = request.agentId || "agent_default";
      const agent = store.agent(targetAgentId);
      return store.firewall.evaluateToolCall({
        agentId: targetAgentId,
        sessionId: request.sessionId,
        toolName: request.toolName,
        serverId: request.serverId,
        arguments: request.arguments,
        sourceHint: request.sourceHint,
        taintSource: request.taintSource,
        agentEgressAllowlist: agent?.egressAllowlist,
      });
    }
    case "security.declassifyTaint": {
      const declassified = store.firewall.declassifyTaint(request.taintId, "operator");
      if (!declassified) throw new Error("Taint record not found");
      return declassified;
    }
    case "security.scanSkillOrMcp": {
      const report = scanSkillOrMcpPackage({
        name: request.name,
        kind: request.kind ?? "skill",
        content: request.content,
        declaredPermissions: request.declaredPermissions,
        tools: request.tools,
      });
      const highCount = report.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH").length;
      store.firewall.appendAudit({
        category: "scanner",
        action: `scan.${request.kind ?? "skill"}`,
        resource: request.name,
        verdict: highCount > 0 ? "deny" : !report.safe ? "warn" : "allow",
        reason: report.findings.map((f) => `${f.ruleId}: ${f.title}`).join("; ") || "Clean pre-install scan",
      });
      return report;
    }
    case "security.scanSkillBundle": {
      const report = scanSkillPackageBundle({
        name: request.name,
        files: request.files,
        declaredPermissions: request.declaredPermissions,
        omittedFilesCount: request.omittedFilesCount,
      });
      store.firewall.appendAudit({
        category: "scanner",
        action: "scan.skill-bundle",
        resource: report.targetName,
        verdict: report.verdict === "REJECT" ? "deny" : report.verdict === "CAUTION" ? "warn" : "allow",
        reason: `${report.filesScanned} text file(s), ${report.findingsTotal} finding(s), ${report.omittedFilesCount} omitted; ${report.findings.slice(0, 12).map((f) => `${f.ruleId}: ${f.title}`).join("; ") || "No known blocking findings in supplied scope"}`,
      });
      return report;
    }
    case "security.pinMcpTools": {
      const srv = store.mcpServer(request.serverId);
      return store.pinServerTools(
        request.serverId,
        srv?.name ?? request.serverId,
        request.tools ?? [],
      );
    }
    case "security.verifyMcpPins": {
      const pins = request.serverId
        ? store.mcpToolPins.filter((p) => p.serverId === request.serverId)
        : store.mcpToolPins;
      const driftCount = pins.filter((p) => p.status === "drift-detected").length;
      const poisonedCount = pins.filter((p) => p.status === "poisoning-detected").length;
      const canReadPinDetails = principal.kind !== "enterprise" || roleHasPermission(principal.role, "mcp:manage");
      return { pins: canReadPinDetails ? pins : [], driftCount, poisonedCount, healthy: driftCount === 0 && poisonedCount === 0 };
    }
    case "security.redactDlp":
      return scanAndRedactDlp(request.text, request.action ?? store.securityConfig.dlpAction);
    case "security.createSecretLease": {
      const agent = store.agent(request.agentId);
      if (!agent) throw new Error("Agent not found");
      const requireApproval = request.requireHumanApproval !== false;
      const apprId = requireApproval ? id("appr") : undefined;
      const lease = buildSecretLease({
        agent,
        scope: request.scope,
        targetHost: request.targetHost,
        label: request.label,
        ttlSeconds: request.ttlSeconds,
        approvalId: apprId,
        requireHumanApproval: requireApproval,
      });
      let approval: PendingApproval | undefined;
      if (apprId) {
        approval = {
          id: apprId,
          agentId: agent.id,
          agentName: agent.name,
          agentAvatar: agent.avatar,
          category: "auth",
          title: `Secret Lease Request: ${lease.label}`,
          summary: `Grant time-boxed secret lease (${lease.id}) for ${lease.targetHost} without exposing raw vault material`,
          payloadPreview: `Lease ID: ${lease.id}\nLabel: ${lease.label}\nTarget Host: ${lease.targetHost}\nScope: ${lease.scope}\nExpires: ${lease.expiresAt}`,
          targetAccount: lease.targetHost,
          status: "pending",
          createdAt: now(),
        };
        store.upsertApproval(approval);
      }
      store.upsertSecretLease(lease);
      store.firewall.appendAudit({
        agentId: agent.id,
        category: "secret-lease",
        action: requireApproval ? "lease.requested" : "lease.granted",
        resource: `${lease.label} (${lease.targetHost})`,
        verdict: requireApproval ? "require_approval" : "allow",
        reason: requireApproval
          ? `Lease ${lease.id} queued for human approval (${apprId})`
          : `Lease ${lease.id} issued immediately`,
      });
      return { lease, approval };
    }
    case "security.revokeSecretLease": {
      const target = store.secretLeases.find((l) => l.id === request.id);
      if (!target) throw new Error("Secret lease not found");
      const revoked: SecretLeaseRecord = { ...target, status: "revoked", revokedAt: now() };
      store.upsertSecretLease(revoked);
      store.firewall.appendAudit({
        agentId: revoked.agentId,
        category: "secret-lease",
        action: "lease.revoked",
        resource: `${revoked.label} (${revoked.targetHost})`,
        verdict: "deny",
        reason: `Operator revoked lease ${revoked.id}`,
      });
      return revoked;
    }
    case "security.auditList":
      return {
        entries: store.securityAudit.slice(-(request.limit ?? 150)).reverse(),
        total: store.securityAudit.length,
      };
    case "security.auditVerify":
      return verifyAuditHashChain(store.securityAudit);
    case "security.auditExport":
      return {
        format: request.format,
        payload: exportAuditAsSiem(store.securityAudit, request.format),
        count: store.securityAudit.length,
      };
    case "security.runRedTeam": {
      const report = runSecurityRedTeamSuite();
      store.setLastRedTeamReport(report);
      store.firewall.appendAudit({
        category: "redteam",
        action: "redteam.suite",
        resource: "owasp-agentic-top10",
        verdict: report.postureScore >= 85 ? "allow" : "warn",
        reason: `Red-team blocked ${report.blockedCount}/${report.totalProbes} probes (Posture ${report.postureScore}/100)`,
      });
      return report;
    }
    case "security.sbomAudit":
      return generateSbomReport(process.cwd());
    default:
      return { ok: false, error: "Unknown request" };
  }
}

async function buildSnapshot(deps: {
  store: Store;
  runtime: AgentRuntime;
  vm?: VmService;
  startedAt: string;
  getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
}): Promise<Snapshot> {
  const { store, runtime, vm, startedAt, getProviders } = deps;
  await runtime.neuralEngine.ensureLoaded().catch(() => undefined);
  return {
    ...store.snapshotBase(),
    automaticTriggersPaused: process.env.OPENCREW_PAUSE_AUTOMATIONS === "1",
    vms: vm ? await vm.listVms().catch(() => []) : [],
    neuralSummary: runtime.neuralEngine.summary(store.skills),
    server: {
      version: VERSION,
      startedAt,
      dataDir: dataPaths().root,
      platform: `${process.platform}-${process.arch}`,
      providers: await (getProviders ? getProviders(false) : providerStatuses()),
    },
  };
}

function seedWorkflows(store: Store): void {
  for (const template of ["weekly-report", "review-and-ship", "research-brief"] as const) {
    const data = workflowFromTemplate(template);
    store.upsertWorkflow({ ...data, id: id("wf"), createdAt: now(), updatedAt: now() });
  }
}

// ---- HTTP -----------------------------------------------------------------

async function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  deps: {
    store: Store;
    runtime: AgentRuntime;
    workflows: WorkflowEngine;
    browser: BrowserService;
    vm: VmService;
    browserToken: string;
    staticDir?: string;
    getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
  },
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
  const originAllowed = isAllowedRequestOrigin(origin, req.headers.host);
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
  if (origin && originAllowed) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-headers", "content-type,authorization");
    res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  }
  if (req.method === "OPTIONS") {
    if (origin && !originAllowed) {
      res.writeHead(403).end();
      return;
    }
    res.writeHead(204).end();
    return;
  }
  if (origin && !originAllowed && req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 403, { error: "Forbidden origin" });
    return;
  }

  const ipCheck = enforceIpAllowlist(req, deps.store);
  if (!ipCheck.allowed) {
    sendJson(res, 403, { error: ipCheck.reason });
    return;
  }

  if (url.pathname.startsWith("/api/desktop/")) {
    await handleDesktopApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/browser/")) {
    await handleBrowserApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/vm/")) {
    await handleVmApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/sofa/")) {
    await handleSofaApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/openjev/")) {
    await handleOpenJevApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/craft/")) {
    await handleCraftApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/approvals/")) {
    await handleApprovalApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/security/")) {
    await handleSecurityApi(req, res, url, deps);
    return;
  }
  if (url.pathname.startsWith("/api/webhooks/routine/") && req.method === "POST") {
    await handleRoutineWebhookApi(req, res, url, deps);
    return;
  }
  if (url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, version: VERSION, agents: deps.store.agents.length });
    return;
  }
  if (url.pathname === "/api/snapshot") {
    const snapshot = await buildSnapshot({ store: deps.store, runtime: deps.runtime, vm: deps.vm, startedAt: now(), getProviders: deps.getProviders });
    sendJson(res, 200, redactValue(snapshot));
    return;
  }
  if (url.pathname === "/api/providers") {
    sendJson(res, 200, { providers: await (deps.getProviders ? deps.getProviders(true) : providerStatuses()) });
    return;
  }
  if (url.pathname === "/api/models") {
    const provider = (url.searchParams.get("provider") ?? deps.store.settings.defaultProvider) as Parameters<typeof modelsForProvider>[0];
    sendJson(res, 200, { provider, models: await modelsForProvider(provider) });
    return;
  }
  if (url.pathname === "/api/export") {
    sendJson(res, 200, redactValue(deps.store.snapshotBase()));
    return;
  }
  if (url.pathname.startsWith("/api/skills/files/")) {
    const fileName = decodeURIComponent(url.pathname.slice("/api/skills/files/".length));
    const skillFilesDir = resolve(join(dataPaths().root, "skill-files"));
    let target: string;
    try {
      target = await resolveRealPathInsideRoot(skillFilesDir, fileName);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        sendJson(res, 404, { error: "Skill file not found" });
      } else {
        res.writeHead(403).end();
      }
      return;
    }
    try {
      await sendSafeUserFile(res, target, "private, max-age=3600");
    } catch {
      sendJson(res, 404, { error: "Skill file not found" });
    }
    return;
  }
  const skillExportMatch = url.pathname.match(/^\/api\/skills\/([^/]+)\/export$/);
  if (skillExportMatch && req.method === "GET") {
    const skillId = decodeURIComponent(skillExportMatch[1]!);
    const skill = deps.store.skill(skillId);
    if (!skill) {
      sendJson(res, 404, { error: "Skill not found" });
      return;
    }
    const fmtRaw = (url.searchParams.get("format") ?? "md").toLowerCase();
    const format: SkillExportFormat =
      fmtRaw === "txt" || fmtRaw === "pdf" || fmtRaw === "json" ? fmtRaw : "md";
    const exported = serializeSkillExport(skill, format);
    const safeDispName = basename(exported.filename).replace(/[^a-zA-Z0-9._-]/g, "_") || "skill-export";
    res.writeHead(200, {
      "content-type": exported.mime,
      "content-disposition": `attachment; filename="${safeDispName}"`,
      "cache-control": "no-store",
    });
    res.end(exported.content);
    return;
  }
  if (url.pathname === "/api/usage") {
    const days = Number(url.searchParams.get("days") ?? 30);
    const agentId = url.searchParams.get("agentId") ?? undefined;
    sendJson(res, 200, buildUsageReport(deps.store, { days: Number.isFinite(days) ? days : 30, agentId }));
    return;
  }
  if (url.pathname === "/api/token-monitor") {
    const windowHours = Number(url.searchParams.get("windowHours") ?? 24);
    sendJson(
      res,
      200,
      deps.runtime.tokenManager.buildLiveMonitor(
        Number.isFinite(windowHours) ? windowHours : 24,
        deps.runtime.activeTokenSnapshots(),
      ),
    );
    return;
  }
  if (url.pathname === "/api/license-audit") {
    sendJson(res, 200, {
      ...runLicenseAudit(),
      commercialOssStack: COMMERCIAL_OSS_STACK,
    });
    return;
  }
  if (url.pathname === "/api/desktop-env") {
    sendJson(res, 200, publicDesktopEnvironmentSummary(detectDesktopEnvironment()));
    return;
  }
  if (url.pathname === "/api/ship/playbooks") {
    const domainFilter = url.searchParams.get("domain")?.trim();
    const patterns = domainFilter
      ? PLAYBOOK_PATTERNS.filter((p) => p.domain === domainFilter || p.domain === "all")
      : PLAYBOOK_PATTERNS;
    sendJson(res, 200, { patterns });
    return;
  }
  if (url.pathname === "/api/ship/memory-audit") {
    const agentId = url.searchParams.get("agentId") ?? undefined;
    const targetDir = url.searchParams.get("targetDir") ?? undefined;
    const rootDir = await resolveShipRootDir(deps.store, deps.runtime, agentId, targetDir);
    sendJson(res, 200, await auditMemoryAndRules(rootDir));
    return;
  }
  if (url.pathname === "/api/ship/review" && req.method === "POST") {
    const body = await readJsonBody(req);
    const rootDir = await resolveShipRootDir(
      deps.store,
      deps.runtime,
      typeof body.agentId === "string" ? body.agentId : undefined,
      typeof body.targetDir === "string" ? body.targetDir : undefined,
    );
    const level = body.level === "quick" || body.level === "deep" ? body.level : "standard";
    const files = Array.isArray(body.files) ? (body.files as string[]) : undefined;
    sendJson(res, 200, await runVerifiedCodeReview({ rootDir, level, files }));
    return;
  }
  if (url.pathname === "/api/ship/policy" && req.method === "POST") {
    const body = await readJsonBody(req);
    const rootDir = await resolveShipRootDir(
      deps.store,
      deps.runtime,
      typeof body.agentId === "string" ? body.agentId : undefined,
      typeof body.targetDir === "string" ? body.targetDir : undefined,
    );
    const mode = body.mode === "enforce" ? "enforce" : "observe";
    const reviewLevel = body.reviewLevel === "quick" || body.reviewLevel === "deep" ? body.reviewLevel : "standard";
    sendJson(res, 200, await evaluateShipApproval({ rootDir, mode, reviewLevel }));
    return;
  }
  if (url.pathname === "/api/ship/artifact" && req.method === "POST") {
    const body = await readJsonBody(req);
    const rootDir = await resolveShipRootDir(
      deps.store,
      deps.runtime,
      typeof body.agentId === "string" ? body.agentId : undefined,
      typeof body.targetDir === "string" ? body.targetDir : undefined,
    );
    const kind =
      body.kind === "intent" || body.kind === "spec" || body.kind === "review" ? body.kind : "plan";
    sendJson(
      res,
      200,
      await generateSdlcArtifact({
        rootDir,
        kind,
        title: typeof body.title === "string" && body.title.trim() ? body.title : "OpenCrew Initiative",
        summary: typeof body.summary === "string" ? body.summary : "",
        affectedPaths: Array.isArray(body.affectedPaths) ? (body.affectedPaths as string[]) : undefined,
        constraints: Array.isArray(body.constraints) ? (body.constraints as string[]) : undefined,
        questions: Array.isArray(body.questions) ? (body.questions as string[]) : undefined,
        dryRun: Boolean(body.dryRun),
      }),
    );
    return;
  }
  if (url.pathname === "/api/ship/speckit/scaffold" && req.method === "POST") {
    const body = await readJsonBody(req);
    const rootDir = await resolveShipRootDir(
      deps.store,
      deps.runtime,
      typeof body.agentId === "string" ? body.agentId : undefined,
      typeof body.targetDir === "string" ? body.targetDir : undefined,
    );
    const validKinds = new Set([
      "constitution",
      "specify",
      "plan",
      "tasks",
      "checklist",
      "bug-assess",
      "assess-intake",
    ]);
    const kind = typeof body.kind === "string" && validKinds.has(body.kind)
      ? (body.kind as "constitution" | "specify" | "plan" | "tasks" | "checklist" | "bug-assess" | "assess-intake")
      : "specify";
    sendJson(
      res,
      200,
      await scaffoldSpecKitArtifact({
        rootDir,
        kind,
        slug: typeof body.slug === "string" ? body.slug : undefined,
        title: typeof body.title === "string" && body.title.trim() ? body.title : "Spec Kit Feature",
        summary: typeof body.summary === "string" ? body.summary : "",
        constraints: Array.isArray(body.constraints) ? (body.constraints as string[]) : undefined,
        domain: typeof body.domain === "string" ? body.domain : undefined,
        dryRun: Boolean(body.dryRun),
      }),
    );
    return;
  }
  if (url.pathname === "/api/ship/speckit/convergence" && req.method === "POST") {
    const body = await readJsonBody(req);
    const rootDir = await resolveShipRootDir(
      deps.store,
      deps.runtime,
      typeof body.agentId === "string" ? body.agentId : undefined,
      typeof body.targetDir === "string" ? body.targetDir : undefined,
    );
    sendJson(
      res,
      200,
      await evaluateSpecKitConvergence({
        rootDir,
        featureDir: typeof body.featureDir === "string" ? body.featureDir : undefined,
      }),
    );
    return;
  }
  if (url.pathname === "/api/library") {
    const category = url.searchParams.get("category") ?? undefined;
    const agentId = url.searchParams.get("agentId") ?? undefined;
    const query = url.searchParams.get("query") ?? undefined;
    sendJson(res, 200, await listLibraryFiles(deps.store, deps.runtime, { category, agentId, query }));
    return;
  }
  if (url.pathname === "/api/files") {
    const agentId = url.searchParams.get("agentId") ?? "";
    const filePath = url.searchParams.get("path") ?? "";
    const agent = deps.store.agent(agentId);
    if (!agent || !filePath) {
      sendJson(res, 404, { error: "File not found" });
      return;
    }
    const normalizedParts = filePath.replace(/\\/g, "/").split("/").filter(Boolean);
    if (
      normalizedParts.some((seg) => seg === ".gemini" || seg === ".git" || seg === ".mcp.json" || seg === ".env" || seg.startsWith(".env."))
    ) {
      res.writeHead(403).end();
      return;
    }
    const root = deps.runtime.workspaceFor(agent);
    let resolved: string;
    try {
      resolved = await resolveRealPathInsideRoot(root, filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        sendJson(res, 404, { error: "File not found" });
      } else {
        res.writeHead(403).end();
      }
      return;
    }
    try {
      await sendSafeUserFile(res, resolved, "private, max-age=60");
    } catch {
      sendJson(res, 404, { error: "File not found" });
    }
    return;
  }
  if (url.pathname === "/api/upload" && req.method === "POST") {
    const body = await readJsonBody(req, MAX_UPLOAD_BODY_BYTES);
    const rawName = typeof body.name === "string" ? body.name : "upload.bin";
    const safeBase = basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(-80) || "upload.bin";
    const dataUrl = typeof body.dataBase64 === "string" ? body.dataBase64 : "";
    const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1]! : dataUrl;
    const buf = Buffer.from(base64Part, "base64");
    if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
      sendJson(res, 400, { error: "Upload missing or exceeds 20 MB" });
      return;
    }
    const uploadsDir = resolve(join(dataPaths().root, "uploads"));
    await mkdir(uploadsDir, { recursive: true });
    const fileId = id("att");
    const storedName = `${fileId}_${safeBase}`;
    const storedPath = await resolveRealPathInsideRoot(uploadsDir, storedName, { allowMissingLeaf: true });
    await writeFile(storedPath, buf);

    // Also mirror into agent workspace (or all team member workspaces) if supplied.
    const agentId = typeof body.agentId === "string" ? body.agentId : undefined;
    const teamId = typeof body.teamId === "string" ? body.teamId : undefined;
    let workspacePath: string | undefined;
    const targetAgents: Agent[] = [];
    if (agentId) {
      const agent = deps.store.agent(agentId);
      if (agent) targetAgents.push(agent);
    } else if (teamId) {
      const team = deps.store.team(teamId);
      if (team) {
        for (const m of team.members) {
          const ag = deps.store.agent(m.agentId);
          if (ag) targetAgents.push(ag);
        }
      }
    }
    const mirroredWorkspaces = new Set<string>();
    for (const target of targetAgents) {
      const workspace = deps.runtime.workspaceFor(target);
      if (mirroredWorkspaces.has(workspace)) continue;
      mirroredWorkspaces.add(workspace);
      const wsUploads = resolve(join(workspace, "uploads"));
      await mkdir(wsUploads, { recursive: true });
      // Check against the workspace, not the uploads directory, so an uploads
      // symlink cannot redirect writes outside the workspace.
      const dest = await resolveRealPathInsideRoot(workspace, join("uploads", storedName), { allowMissingLeaf: true });
      await writeFile(dest, buf, { flag: "wx" });
      if (!workspacePath) workspacePath = dest;
    }
    const mime = typeof body.mime === "string" ? body.mime : contentType(safeBase);
    sendJson(res, 200, {
      id: fileId,
      name: rawName,
      mime,
      size: buf.length,
      path: workspacePath ?? storedPath,
      url: `/api/uploads/${encodeURIComponent(storedName)}`,
    });
    return;
  }
  if (url.pathname.startsWith("/api/uploads/")) {
    const name = decodeURIComponent(url.pathname.slice("/api/uploads/".length));
    const uploadsDir = resolve(join(dataPaths().root, "uploads"));
    let target: string;
    try {
      target = await resolveRealPathInsideRoot(uploadsDir, name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        sendJson(res, 404, { error: "Upload not found" });
      } else {
        res.writeHead(403).end();
      }
      return;
    }
    try {
      await sendSafeUserFile(res, target, "private, max-age=86400");
    } catch {
      sendJson(res, 404, { error: "Upload not found" });
    }
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  // Static web app (built preview).
  if (deps.staticDir) {
    const staticRoot = resolve(deps.staticDir);
    const safePath = normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
    const relPath = safePath === "/" ? "index.html" : safePath.replace(/^[/\\]+/, "");
    let filePath: string;
    try {
      filePath = await resolveRealPathInsideRoot(staticRoot, relPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
        res.writeHead(403).end();
        return;
      }
      filePath = "";
    }
    if (filePath) {
      try {
        const data = await readFile(filePath);
        const isHashedAsset = safePath.startsWith("/assets/") || safePath.startsWith("assets/");
        res.writeHead(200, {
          "content-type": contentType(filePath),
          "cache-control": isHashedAsset ? "public, max-age=31536000, immutable" : "no-cache, must-revalidate",
        });
        res.end(data);
        return;
      } catch {
        // Fallback to SPA index.html below.
      }
    }
    try {
      const data = await readFile(join(staticRoot, "index.html"));
      res.writeHead(200, { "content-type": "text/html", "cache-control": "no-cache, must-revalidate" });
      res.end(data);
      return;
    } catch {
      res.writeHead(404).end("Not found");
      return;
    }
  }
  sendJson(res, 200, { name: "OpenCrew server", version: VERSION, ws: "/ws", api: "/api/snapshot" });
}

async function handleBrowserApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; browser: BrowserService; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/browser/".length);
  const mutatingRoutes = new Set([
    "open", "close", "navigate", "reload", "back", "forward", "evaluate", "click", "clickAt",
    "drag", "wheel", "key", "type", "humanControl", "requestTakeover", "viewport",
  ]);
  if (mutatingRoutes.has(route) && req.method !== "POST") {
    throw new HttpStatusError(405, `Browser route "${route}" requires POST`, "POST");
  }
  const callerAgentIdHeader = req.headers["x-opencrew-agent-id"];
  const requestedHeaderAgentId = typeof callerAgentIdHeader === "string" ? callerAgentIdHeader.trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (principal.kind === "agent" && [requestedHeaderAgentId, bodyAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: browser access token is scoped to another agent" });
    return;
  }
  const callerAgentId = principal.kind === "agent" ? principal.agentId : requestedHeaderAgentId;
  const tabId = typeof body.tabId === "string" ? body.tabId.trim() : "";

  const guardedTool = new Map([
    ["open", "browser_open"], ["close", "browser_close_tab"], ["navigate", "browser_navigate"],
    ["reload", "browser_reload"], ["back", "browser_back"], ["forward", "browser_forward"],
    ["evaluate", "browser_evaluate"], ["click", "browser_click"], ["clickAt", "browser_click_at"],
    ["drag", "browser_drag"], ["wheel", "browser_wheel"], ["key", "browser_press_key"],
    ["type", "browser_type"], ["requestTakeover", "browser_request_takeover"], ["viewport", "browser_viewport"],
    ["screenshot", "browser_screenshot"], ["waitFor", "browser_wait_for"], ["content", "browser_content"],
    ["console", "browser_console"], ["network", "browser_network"], ["humanControl", "browser_human_control"],
    ["status", "browser_status"], ["tabs", "browser_tabs"],
  ]).get(route);
  if (guardedTool) {
    const agentId = callerAgentId || bodyAgentId || "agent_browser_mcp";
    const decision = deps.store.firewall.evaluateToolCall({ agentId, toolName: guardedTool, serverId: "mcp_browser", arguments: body, agentEgressAllowlist: deps.store.agent(agentId)?.egressAllowlist });
    if (!decision.allowed) throw new HttpStatusError(403, `Browser action blocked: ${decision.reason}`);
    if (decision.action === "redact") throw new HttpStatusError(403, "Browser action requires argument redaction, which cannot be safely applied automatically. Review and revise it before retrying.");
  }

  const requireAuthorizedTab = async () => {
    if (!tabId) {
      throw new HttpStatusError(400, "tabId is required");
    }
    const tabs = await deps.browser.listTabs();
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) {
      throw new HttpStatusError(404, `Unknown browser tab: ${tabId}`);
    }
    if (callerAgentId && tab.agentId !== callerAgentId) {
      throw new HttpStatusError(403, "Forbidden: tab belongs to another owner");
    }
    if (callerAgentId && tab.humanControlled) {
      throw new HttpStatusError(423, "Tab is under human control; wait for human takeover to finish");
    }
    return tab;
  };

  switch (route) {
    case "status": {
      const status = await deps.browser.status();
      const { executable: _executable, ...publicStatus } = status;
      if (callerAgentId) {
        publicStatus.tabs = publicStatus.tabs.filter((tab) => tab.agentId === callerAgentId);
      }
      return sendJson(res, 200, publicStatus);
    }
    case "tabs": {
      const tabs = await deps.browser.listTabs();
      return sendJson(res, 200, { tabs: callerAgentId ? tabs.filter((t) => t.agentId === callerAgentId) : tabs });
    }
    case "open": {
      const effectiveAgentId = callerAgentId || (bodyAgentId || undefined);
      const result = await deps.browser.createTabWithChallenge({
        url: typeof body.url === "string" ? body.url : undefined,
        agentId: effectiveAgentId,
        viewport: body.viewport as { width: number; height: number } | undefined,
      });
      return sendJson(res, 200, result);
    }
    case "close":
      await requireAuthorizedTab();
      await deps.browser.closeTab(tabId);
      return sendJson(res, 200, { ok: true });
    case "navigate":
      await requireAuthorizedTab();
      return sendJson(res, 200, await deps.browser.navigateWithChallenge(tabId, String(body.url ?? "")));
    case "reload":
      await requireAuthorizedTab();
      return sendJson(res, 200, { tab: await deps.browser.reload(tabId) });
    case "back":
      await requireAuthorizedTab();
      return sendJson(res, 200, { tab: await deps.browser.goBack(tabId) });
    case "forward":
      await requireAuthorizedTab();
      return sendJson(res, 200, { tab: await deps.browser.goForward(tabId) });
    case "screenshot":
      await requireAuthorizedTab();
      return sendJson(res, 200, await deps.browser.screenshot(tabId, { fullPage: Boolean(body.fullPage) }));
    case "evaluate":
      await requireAuthorizedTab();
      return sendJson(res, 200, await deps.browser.evaluate(tabId, String(body.expression ?? "")));
    case "click":
      await requireAuthorizedTab();
      await deps.browser.click(tabId, String(body.selector ?? ""));
      return sendJson(res, 200, { ok: true });
    case "clickAt": {
      await requireAuthorizedTab();
      const x = Number(body.x ?? 0);
      const y = Number(body.y ?? 0);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new HttpStatusError(400, "Invalid coordinates");
      await deps.browser.clickAt(tabId, x, y);
      return sendJson(res, 200, { ok: true });
    }
    case "drag": {
      await requireAuthorizedTab();
      const fromX = Number(body.fromX ?? 0);
      const fromY = Number(body.fromY ?? 0);
      const toX = Number(body.toX ?? 0);
      const toY = Number(body.toY ?? 0);
      if (![fromX, fromY, toX, toY].every(Number.isFinite)) throw new HttpStatusError(400, "Invalid drag coordinates");
      await deps.browser.drag(tabId, fromX, fromY, toX, toY);
      return sendJson(res, 200, { ok: true });
    }
    case "wheel": {
      await requireAuthorizedTab();
      const x = Number(body.x ?? 0);
      const y = Number(body.y ?? 0);
      const dx = Number(body.deltaX ?? 0);
      const dy = Number(body.deltaY ?? 0);
      if (![x, y, dx, dy].every(Number.isFinite)) throw new HttpStatusError(400, "Invalid wheel coordinates");
      await deps.browser.wheel(tabId, x, y, dx, dy);
      return sendJson(res, 200, { ok: true });
    }
    case "key":
      await requireAuthorizedTab();
      await deps.browser.pressKey(tabId, String(body.key ?? ""), typeof body.text === "string" ? body.text : undefined);
      return sendJson(res, 200, { ok: true });
    case "type":
      await requireAuthorizedTab();
      await deps.browser.type(tabId, String(body.selector ?? ""), String(body.text ?? ""), {
        submit: Boolean(body.submit),
        clear: body.clear !== false,
      });
      return sendJson(res, 200, { ok: true });
    case "waitFor":
      await requireAuthorizedTab();
      await deps.browser.waitFor(tabId, String(body.selector ?? ""), body.timeoutMs as number | undefined);
      return sendJson(res, 200, { ok: true });
    case "content":
      await requireAuthorizedTab();
      return sendJson(res, 200, await deps.browser.getContent(tabId));
    case "console":
      await requireAuthorizedTab();
      return sendJson(res, 200, { entries: await deps.browser.consoleEntries(tabId, body.limit as number | undefined) });
    case "network":
      await requireAuthorizedTab();
      return sendJson(res, 200, { entries: await deps.browser.networkEntries(tabId, body.limit as number | undefined) });
    case "humanControl":
      if (callerAgentId) {
        throw new HttpStatusError(403, "Agents cannot toggle human control mode");
      }
      await requireAuthorizedTab();
      return sendJson(res, 200, { tab: await deps.browser.setHumanControlled(tabId, Boolean(body.humanControlled)) });
    case "requestTakeover": {
      await requireAuthorizedTab();
      const tab = await deps.browser.requestTakeover(tabId, {
        reason: typeof body.reason === "string" ? body.reason : undefined,
        message: typeof body.message === "string" ? body.message : undefined,
        agentId: callerAgentId || undefined,
      });
      return sendJson(res, 200, { tab });
    }
    case "viewport":
      await requireAuthorizedTab();
      await deps.browser.setViewport(tabId, body.viewport as { width: number; height: number });
      return sendJson(res, 200, { ok: true });
    default:
      return sendJson(res, 404, { error: `Unknown browser route: ${route}` });
  }
}

async function sendSafeUserFile(res: ServerResponse, target: string, cacheControl: string): Promise<void> {
  const info = await stat(target);
  if (!info.isFile()) {
    throw Object.assign(new Error("Not a file"), { code: "ENOENT" });
  }
  const data = await readFile(target);
  const ext = extname(target).toLowerCase();
  const safeName = basename(target).replace(/[^a-zA-Z0-9._-]/g, "_") || "file";
  const isScriptable =
    ext === ".html" || ext === ".htm" || ext === ".xhtml" || ext === ".js" || ext === ".mjs" || ext === ".xml";
  const headers: Record<string, string> = {
    "content-type": isScriptable ? "application/octet-stream" : contentType(target),
    "cache-control": cacheControl,
    "content-security-policy": "default-src 'none'; sandbox;",
    "x-content-type-options": "nosniff",
  };
  if (isScriptable || ext === ".svg") {
    headers["content-disposition"] = `attachment; filename="${safeName}"`;
  }
  res.writeHead(200, headers);
  res.end(data);
}

async function readJsonBody(req: IncomingMessage, maxBytes = MAX_JSON_BODY_BYTES): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new HttpStatusError(413, `Request payload exceeds ${maxBytes} bytes`);
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  let value: unknown;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected JSON object");
    return stripProtoKeys(value as Record<string, unknown>);
  } catch {
    throw new HttpStatusError(400, "Invalid JSON object");
  }
}

async function ensureBrowserMcp(
  store: Store,
  server: import("@opencrew/contracts").McpServer,
  runtime: AgentRuntime,
): Promise<void> {
  const existing = store.mcpServer(server.id);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.env.OPENCREW_BROWSER_URL !== server.env.OPENCREW_BROWSER_URL ||
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN ||
    existing.env.OPENCREW_DATA_DIR !== server.env.OPENCREW_DATA_DIR
  ) {
    store.upsertMcp({ ...existing, command: server.command, args: server.args, env: { ...existing.env, ...server.env } });
  }
  // Every agent gets the browser tool unless the user explicitly detached it.
  for (const agent of store.agents) {
    let changed = false;
    if (!agent.mcpServers.includes(server.id)) {
      agent.mcpServers.push(server.id);
      changed = true;
    }
    if (!agent.skills.includes("skill_browser")) {
      agent.skills.push("skill_browser");
      changed = true;
    }
    if (changed) {
      store.upsertAgent(agent);
      await runtime.ensureWorkspace(agent).catch(() => undefined);
    }
  }
}

async function ensureVmMcp(
  store: Store,
  server: import("@opencrew/contracts").McpServer,
  runtime: AgentRuntime,
  vm: VmService,
): Promise<void> {
  const existing = store.mcpServer(server.id);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.env.OPENCREW_VM_URL !== server.env.OPENCREW_VM_URL ||
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN ||
    existing.env.OPENCREW_DATA_DIR !== server.env.OPENCREW_DATA_DIR
  ) {
    store.upsertMcp({ ...existing, command: server.command, args: server.args, env: { ...existing.env, ...server.env } });
  }
  for (const agent of store.agents) {
    let changed = false;
    if (!agent.mcpServers.includes(server.id)) {
      agent.mcpServers.push(server.id);
      changed = true;
    }
    if (!agent.skills.includes("skill_virtual_machine")) {
      agent.skills.push("skill_virtual_machine");
      changed = true;
    }
    if (changed) {
      store.upsertAgent(agent);
      await runtime.ensureWorkspace(agent).catch(() => undefined);
    }
    await vm.ensureAgentVm(agent).catch(() => undefined);
  }
}

async function handleVmApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; vm: VmService; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/vm/".length);
  const mutatingRoutes = new Set(["boot", "stop", "reset", "exec", "writeFile", "snapshot/create", "snapshot/restore"]);
  if (mutatingRoutes.has(route) && req.method !== "POST") {
    throw new HttpStatusError(405, `VM route "${route}" requires POST`, "POST");
  }
  const callerHeader = req.headers["x-opencrew-agent-id"];
  const requestedHeaderAgentId = typeof callerHeader === "string" ? callerHeader.trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  const queryAgentId = url.searchParams.get("agentId")?.trim() ?? "";
  if (principal.kind === "agent" && [requestedHeaderAgentId, bodyAgentId, queryAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: VM access token is scoped to another agent" });
    return;
  }
  const callerAgentId = principal.kind === "agent" ? principal.agentId : requestedHeaderAgentId;
  const requestedAgentId = bodyAgentId || queryAgentId;

  if (callerAgentId && requestedAgentId && callerAgentId !== requestedAgentId) {
    sendJson(res, 403, { error: "Forbidden: VM belongs to another agent" });
    return;
  }
  const targetAgentId = callerAgentId || requestedAgentId;

  if (route === "list") {
    if (callerAgentId) {
      const one = await deps.vm.getVmState(callerAgentId);
      sendJson(res, 200, { vms: [one] });
      return;
    }
    sendJson(res, 200, { vms: await deps.vm.listVms() });
    return;
  }

  if (!targetAgentId) {
    sendJson(res, 400, { error: "agentId is required" });
    return;
  }

  switch (route) {
    case "get":
      return sendJson(res, 200, await deps.vm.getVmState(targetAgentId));
    case "boot":
      return sendJson(res, 200, await deps.vm.boot(targetAgentId));
    case "stop":
      return sendJson(res, 200, await deps.vm.stop(targetAgentId));
    case "reset":
      return sendJson(res, 200, await deps.vm.reset(targetAgentId));
    case "exec":
      return sendJson(
        res,
        200,
        await deps.vm.exec(targetAgentId, String(body.command ?? ""), {
          cwd: typeof body.cwd === "string" ? body.cwd : undefined,
          timeoutMs: typeof body.timeoutMs === "number" ? body.timeoutMs : undefined,
        }),
      );
    case "files":
      return sendJson(
        res,
        200,
        { files: await deps.vm.listFiles(targetAgentId, typeof body.path === "string" ? body.path : "") },
      );
    case "readFile":
      return sendJson(res, 200, await deps.vm.readFile(targetAgentId, String(body.path ?? "")));
    case "writeFile":
      return sendJson(
        res,
        200,
        await deps.vm.writeFile(targetAgentId, String(body.path ?? ""), String(body.content ?? "")),
      );
    case "snapshot/create":
      return sendJson(
        res,
        200,
        await deps.vm.createSnapshot(targetAgentId, typeof body.label === "string" ? body.label : undefined),
      );
    case "snapshot/restore":
      return sendJson(res, 200, await deps.vm.restoreSnapshot(targetAgentId, String(body.snapshotId ?? "")));
    default:
      return sendJson(res, 404, { error: `Unknown VM route: ${route}` });
  }
}

async function ensureLocalOfficeAndDesktopMcps(store: Store, runtime: AgentRuntime, serverUrl: string): Promise<void> {
  const servers = [localOfficeMcpConfig(undefined, dataPaths().root, serverUrl), desktopControlMcpConfig(undefined, serverUrl)];
  for (const server of servers) {
    const existing = store.mcpServer(server.id);
    if (!existing) {
      store.upsertMcp(server);
    } else if (
      existing.name !== server.name ||
      existing.command !== server.command ||
      JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
      JSON.stringify(existing.env) !== JSON.stringify({ ...existing.env, ...server.env })
    ) {
      store.upsertMcp({
        ...existing,
        name: server.name,
        description: server.description ?? existing.description,
        command: server.command,
        args: server.args,
        env: { ...existing.env, ...server.env },
      });
    }
  }
  for (const agent of store.agents) {
    let changed = false;
    for (const mcpId of ["mcp_local_office", "mcp_desktop_control"]) {
      if (!agent.mcpServers.includes(mcpId)) {
        agent.mcpServers.push(mcpId);
        changed = true;
      }
    }
    if (!agent.skills.includes("skill_local_office_desktop")) {
      agent.skills.push("skill_local_office_desktop");
      changed = true;
    }
    if (changed) {
      store.upsertAgent(agent);
      await runtime.ensureWorkspace(agent).catch(() => undefined);
    }
  }
}

async function ensureSecurityGuardMcp(
  store: Store,
  runtime: AgentRuntime,
  conn?: { port: number; token: string },
): Promise<void> {
  const base = securityGuardMcpConfig();
  const server: McpServer = {
    ...base,
    env: {
      ...base.env,
      ...(conn
        ? {
            OPENCREW_BROWSER_URL: `http://127.0.0.1:${conn.port}`,
            OPENCREW_BROWSER_TOKEN: "",
            OPENCREW_DATA_DIR: dataPaths().root,
          }
        : {}),
    },
  };
  const existing = store.mcpServer(server.id);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.env.OPENCREW_BROWSER_URL !== server.env.OPENCREW_BROWSER_URL ||
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN
  ) {
    store.upsertMcp({ ...existing, command: server.command, args: server.args, env: { ...existing.env, ...server.env } });
  }
  for (const agent of store.agents) {
    if (agent.id === "agent_se_sentinel" || /\bsecurity\b/i.test(agent.role)) {
      if (!agent.mcpServers.includes(server.id)) {
        agent.mcpServers.push(server.id);
        store.upsertAgent(agent);
        await runtime.ensureWorkspace(agent).catch(() => undefined);
      }
    }
  }
  if (!store.mcpToolPins.some((p) => p.serverId === server.id)) {
    store.pinServerTools(server.id, server.name, [
      { name: "sec_scan_secrets", description: "Scan workspace code & configs for hardcoded secrets and private keys." },
      { name: "sec_scan_integrity_trojans", description: "Detect untracked shadow files, lookalikes, and hidden hooks." },
      { name: "sec_scan_prompt_injection", description: "Audit inputs for prompt injection and invisible Unicode smuggling." },
      { name: "sec_scan_code_owasp", description: "Scan source and Dockerfiles for OWASP Top 10 sinks." },
      { name: "sec_tooling_and_containment", description: "Check installed security CLIs and containment playbooks." },
      { name: "sec_scan_skill_or_mcp", description: "OpenCrew best-effort local heuristic check for one skill/MCP manifest or tool definition; not an upstream scanner or safety certification." },
      { name: "sec_scan_skill_package", description: "Scan up to 64 explicitly supplied UTF-8 skill text files with bounded per-file heuristics and cross-file indicator correlation; no execution or remote analysis." },
      { name: "sec_firewall_evaluate", description: "Runtime MCP Firewall, IFC taint tracker, and policy gate." },
      { name: "sec_redact_dlp", description: "Presidio-style PII & credential detection and redaction." },
      { name: "sec_verify_audit_chain", description: "Verify tamper-evident SHA-256 hash chain over security audit log." },
      { name: "sec_run_red_team", description: "Run 12-probe OWASP Agentic Top 10 & MCP Top 10 adversarial suite." },
    ]);
  }
}

async function ensureCodeShipMcp(store: Store, runtime: AgentRuntime): Promise<void> {
  const server = codeShipMcpConfig();
  const existing = store.mcpServer(server.id);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.name !== server.name
  ) {
    store.upsertMcp({ ...existing, name: server.name, command: server.command, args: server.args, env: { ...existing.env, ...server.env } });
  }
  const codingRoleRx = /engineer|architect|devops|sre|review|qa|test|security|frontend|backend|full[- ]?stack|reverse|devrel|deploy/i;
  for (const agent of store.agents) {
    const isCodeAgent =
      agent.id.startsWith("agent_se_") ||
      codingRoleRx.test(agent.role) ||
      agent.skills.some((s) => ["skill_code_review", "skill_write_tests", "skill_ship_lifecycle"].includes(s));
    if (isCodeAgent && !agent.mcpServers.includes(server.id)) {
      agent.mcpServers.push(server.id);
      store.upsertAgent(agent);
      await runtime.ensureWorkspace(agent).catch(() => undefined);
    }
  }
}

async function ensureSofaMcps(store: Store, knowledgeServer: McpServer, runtime: AgentRuntime): Promise<void> {
  const existingRemote = store.mcpServer(SOFA_MCP_ID);
  const remoteDef = sofaRemoteMcpServer({ enabled: existingRemote?.enabled ?? true });
  if (!existingRemote) {
    store.upsertMcp(remoteDef);
  } else if (existingRemote.url !== remoteDef.url || existingRemote.name !== remoteDef.name) {
    store.upsertMcp({ ...existingRemote, name: remoteDef.name, url: remoteDef.url, headers: {}, env: {} });
  }

  const existingKnowledge = store.mcpServer(SOFA_KNOWLEDGE_MCP_ID);
  if (!existingKnowledge) {
    store.upsertMcp(knowledgeServer);
  } else if (
    existingKnowledge.command !== knowledgeServer.command ||
    JSON.stringify(existingKnowledge.args) !== JSON.stringify(knowledgeServer.args) ||
    existingKnowledge.env.OPENCREW_SOFA_URL !== knowledgeServer.env.OPENCREW_SOFA_URL ||
    existingKnowledge.env.OPENCREW_BROWSER_TOKEN !== knowledgeServer.env.OPENCREW_BROWSER_TOKEN ||
    existingKnowledge.env.OPENCREW_DATA_DIR !== knowledgeServer.env.OPENCREW_DATA_DIR
  ) {
    store.upsertMcp({
      ...existingKnowledge,
      name: knowledgeServer.name,
      command: knowledgeServer.command,
      args: knowledgeServer.args,
      env: { ...existingKnowledge.env, ...knowledgeServer.env },
    });
  }

  const touchedIds = store.syncSofaAttachments();
  for (const tid of touchedIds) {
    const ag = store.agent(tid);
    if (ag) await runtime.ensureWorkspace(ag).catch(() => undefined);
  }

  const key = await getSofaApiKey(dataPaths().root).catch(() => "");
  if (key) {
    void listSofaMcpTools(key)
      .then((res) => {
        if (res.tools.length > 0) store.setSofaTools(res.tools);
      })
      .catch(() => undefined);
  }
}

async function handleSofaApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; runtime: AgentRuntime; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/sofa/".length);
  if (["config", "session", "search", "capture-skill", "contribute"].includes(route) && req.method !== "POST") {
    throw new HttpStatusError(405, `SOFA route "${route}" requires POST`, "POST");
  }
  const callerAgentIdHeader = req.headers["x-opencrew-agent-id"];
  const headerAgentId = typeof callerAgentIdHeader === "string" ? callerAgentIdHeader.trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (principal.kind === "agent" && [headerAgentId, bodyAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: SOFA access token is scoped to another agent" });
    return;
  }
  if (principal.kind === "agent" && route === "config") {
    sendJson(res, 403, { error: "SOFA configuration changes require an administrative token" });
    return;
  }
  const callerAgentId = principal.kind === "agent" ? principal.agentId : headerAgentId || bodyAgentId;
  const apiKey = await getSofaApiKey(dataPaths().root);

  switch (route) {
    case "status":
      return sendJson(res, 200, deps.store.publicSofaState());
    case "config": {
      const patch = body.patch && typeof body.patch === "object" ? body.patch : body;
      const applyNow = body.applyNow !== false;
      const sofa = deps.store.setSofaConfig(patch as Parameters<Store["setSofaConfig"]>[0], applyNow);
      if (applyNow) {
        void Promise.all(deps.store.agents.map((ag) => deps.runtime.ensureWorkspace(ag).catch(() => undefined)));
      }
      return sendJson(res, 200, { sofa });
    }
    case "session": {
      const result = await startSofaSessionAndFeed({ apiKey });
      if (result.tools.length > 0) deps.store.setSofaTools(result.tools);
      return sendJson(res, 200, result);
    }
    case "search": {
      const query = String(body.query ?? "").trim();
      if (!query) throw new HttpStatusError(400, "query is required");
      const result = await searchSofaKnowledge({
        apiKey,
        query,
        limit: typeof body.limit === "number" ? body.limit : undefined,
      });
      if (result.tools.length > 0) deps.store.setSofaTools(result.tools);
      return sendJson(res, 200, result);
    }
    case "capture-skill": {
      if (principal.kind === "agent" && (
        (Array.isArray(body.teamIds) && body.teamIds.length > 0) ||
        Boolean(body.assignToSingleAgents) || Boolean(body.assignToTeamAgents) ||
        Boolean(body.assignToSeTeam) || Boolean(body.assignToAll) ||
        (Array.isArray(body.agentIds) && body.agentIds.some((value) => value !== principal.agentId))
      )) throw new HttpStatusError(403, "Agent-scoped SOFA capture may assign only to its own agent; broader Skill Factory assignment requires an administrative action.");
      const title = String(body.title ?? "").trim();
      const problem = String(body.problem ?? "").trim();
      const solution = String(body.solution ?? "").trim();
      if (!title || !solution) {
        throw new HttpStatusError(400, "title and solution are required");
      }
      const captured = await deps.runtime.captureSofaSkill({
        title,
        problem: problem || title,
        rootCause: typeof body.rootCause === "string" ? body.rootCause : undefined,
        solution,
        sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t)) : undefined,
        agentId: callerAgentId || undefined,
        teamIds: Array.isArray(body.teamIds) ? body.teamIds.map((t) => String(t)) : undefined,
        assignToSingleAgents: Boolean(body.assignToSingleAgents),
        assignToTeamAgents: Boolean(body.assignToTeamAgents),
        assignToSeTeam: Boolean(body.assignToSeTeam),
        assignToAll: Boolean(body.assignToAll),
      });
      return sendJson(res, 200, captured);
    }
    case "contribute": {
      const action = String(body.action ?? "") as "vote" | "verify" | "til" | "question" | "blueprint" | "reply";
      if (!["vote", "verify", "til", "question", "blueprint", "reply"].includes(action)) {
        throw new HttpStatusError(400, "Invalid SOFA contribution action");
      }
      const result = await contributeSofaFeedback({
        apiKey,
        action,
        postId: typeof body.postId === "string" ? body.postId : undefined,
        title: typeof body.title === "string" ? body.title : undefined,
        body: typeof body.body === "string" ? body.body : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t)) : undefined,
        outcomeVerified: typeof body.outcomeVerified === "boolean" ? body.outcomeVerified : undefined,
        confirmWrite: Boolean(body.confirmWrite),
        publicationPolicyAllowsWrite: deps.store.sofaConfig.allowPublicWrites,
      });
      return sendJson(res, 200, result);
    }
    default:
      return sendJson(res, 404, { error: `Unknown SOFA route: ${route}` });
  }
}

async function ensureOpenJevMcp(store: Store, server: McpServer, runtime: AgentRuntime): Promise<void> {
  const existing = store.mcpServer(OPENJEV_MCP_ID);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.env.OPENCREW_BROWSER_URL !== server.env.OPENCREW_BROWSER_URL ||
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN ||
    existing.env.OPENCREW_DATA_DIR !== server.env.OPENCREW_DATA_DIR
  ) {
    store.upsertMcp({
      ...existing,
      name: server.name,
      command: server.command,
      args: server.args,
      env: { ...existing.env, ...server.env },
    });
  }

  const touchedIds = store.syncOpenJevAttachments();
  for (const tid of touchedIds) {
    const ag = store.agent(tid);
    if (ag) await runtime.ensureWorkspace(ag).catch(() => undefined);
  }

  const key = await getOpenJevApiKey(dataPaths().root).catch(() => "");
  if (store.openjevConfig.enabled && (store.openjevConfig.endpointMode === "self-hosted" || key)) {
    void probeOpenJevServer({
      config: store.openjevConfig,
      apiKey: key,
      dataDir: dataPaths().root,
    })
      .then(() => {
        store.bus.emit({ type: "openjev.updated", openjev: store.publicOpenJevState() });
      })
      .catch(() => undefined);
  }
}

async function handleOpenJevApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; runtime: AgentRuntime; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/openjev/".length);
  if (["config", "probe", "decide", "route", "screen", "find", "verify", "gate"].includes(route) && req.method !== "POST") {
    throw new HttpStatusError(405, `OpenJev route "${route}" requires POST`, "POST");
  }
  const dataDirRoot = dataPaths().root;
  const headerAgentId = typeof req.headers["x-opencrew-agent-id"] === "string" ? req.headers["x-opencrew-agent-id"].trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (principal.kind === "agent" && [headerAgentId, bodyAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: OpenJev access token is scoped to another agent" });
    return;
  }
  if (principal.kind === "agent" && route === "config") {
    sendJson(res, 403, { error: "OpenJev configuration changes require an administrative token" });
    return;
  }
  const callerAgentId = principal.kind === "agent" ? principal.agentId : headerAgentId || bodyAgentId;

  switch (route) {
    case "status":
      return sendJson(res, 200, deps.store.publicOpenJevState());
    case "config": {
      const patch = body.patch && typeof body.patch === "object" ? body.patch : body;
      const applyNow = body.applyNow !== false;
      const openjev = deps.store.setOpenJevConfig(patch as Parameters<Store["setOpenJevConfig"]>[0], applyNow);
      if (applyNow) {
        void Promise.all(deps.store.agents.map((ag) => deps.runtime.ensureWorkspace(ag).catch(() => undefined)));
      }
      return sendJson(res, 200, { openjev });
    }
    case "probe": {
      const probe = await probeOpenJevServer({
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { openjev: deps.store.publicOpenJevState(), ...probe });
    }
    case "decide": {
      if (!body.questions || typeof body.questions !== "object") {
        throw new HttpStatusError(400, "questions object is required");
      }
      const result = await callSystemOne({
        state: body.state ?? {},
        questions: body.questions as Parameters<typeof callSystemOne>[0]["questions"],
        model: typeof body.model === "string" ? body.model : undefined,
        images: Array.isArray(body.images) ? body.images.map((s) => String(s)) : undefined,
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { result, openjev: deps.store.publicOpenJevState() });
    }
    case "route": {
      const prompt = String(body.prompt ?? "").trim();
      if (!prompt) throw new HttpStatusError(400, "prompt is required");
      const agent = callerAgentId ? deps.store.agent(callerAgentId) : undefined;
      const decision = await routeTaskWithOpenJev({
        prompt,
        agent,
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { decision, openjev: deps.store.publicOpenJevState() });
    }
    case "screen": {
      const text = String(body.text ?? "");
      const verdict = await screenContentWithOpenJev({
        text,
        query: typeof body.query === "string" ? body.query : undefined,
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { verdict, openjev: deps.store.publicOpenJevState() });
    }
    case "find": {
      const query = String(body.query ?? "").trim();
      if (!query) throw new HttpStatusError(400, "query is required");
      const candidates = Array.isArray(body.candidates)
        ? body.candidates.map((c, idx) => ({
            id: typeof (c as { id?: unknown })?.id === "string" ? (c as { id: string }).id : `item_${idx}`,
            text: typeof (c as { text?: unknown })?.text === "string" ? (c as { text: string }).text : String(c ?? ""),
          }))
        : [];
      const ranked = await rankCandidatesWithOpenJev({
        query,
        candidates,
        topK: typeof body.topK === "number" ? body.topK : undefined,
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { ...ranked, openjev: deps.store.publicOpenJevState() });
    }
    case "verify": {
      const claims = Array.isArray(body.claims)
        ? body.claims.map((c, idx) => ({
            id: typeof (c as { id?: unknown })?.id === "string" ? (c as { id: string }).id : `claim_${idx + 1}`,
            claim: String((c as { claim?: unknown })?.claim ?? ""),
            evidence: String((c as { evidence?: unknown })?.evidence ?? ""),
          }))
        : [];
      const verified = await verifyClaimsWithOpenJev({
        claims,
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { ...verified, openjev: deps.store.publicOpenJevState() });
    }
    case "gate": {
      const goal = String(body.goal ?? "");
      const lastOutput = String(body.lastOutput ?? "");
      const attemptCount = typeof body.attemptCount === "number" ? body.attemptCount : 1;
      const gate = await gateLoopWithOpenJev({
        goal,
        lastOutput,
        attemptCount,
        proposedAction: typeof body.proposedAction === "string" ? body.proposedAction : undefined,
        config: deps.store.openjevConfig,
        dataDir: dataDirRoot,
      });
      deps.store.bus.emit({ type: "openjev.updated", openjev: deps.store.publicOpenJevState() });
      return sendJson(res, 200, { gate, openjev: deps.store.publicOpenJevState() });
    }
    default:
      return sendJson(res, 404, { error: `Unknown OpenJev route: ${route}` });
  }
}

async function resolveShipRootDir(store: Store, runtime: AgentRuntime, agentId?: string, targetDir?: string): Promise<string> {
  if (agentId) {
    const agent = store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    const ws = runtime.workspaceFor(agent);
    if (targetDir && targetDir.trim()) {
      return resolveRealPathInsideRoot(ws, targetDir.trim());
    }
    return ws;
  }
  const repoRoot = process.cwd();
  if (targetDir && targetDir.trim()) {
    const wsRoot = resolve(store.settings.workspacesRoot || dataPaths().workspacesRoot);
    try {
      return await resolveRealPathInsideRoot(repoRoot, targetDir.trim());
    } catch {
      return resolveRealPathInsideRoot(wsRoot, targetDir.trim());
    }
  }
  return repoRoot;
}

function sendJson(res: ServerResponse, status: number, value: unknown, extraHeaders: Record<string, string> = {}): void {
  res.writeHead(status, { ...extraHeaders, "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}

async function handleDesktopApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; runtime: AgentRuntime; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const route = url.pathname.slice("/api/desktop/".length);
  const allowedMethod = route === "environment" ? "GET" : "POST";
  if (req.method !== allowedMethod) {
    throw new HttpStatusError(405, "Desktop environment requires GET; control operations require POST", allowedMethod);
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const headerAgentId = typeof req.headers["x-opencrew-agent-id"] === "string" ? req.headers["x-opencrew-agent-id"].trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (principal.kind === "agent" && [headerAgentId, bodyAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: desktop access token is scoped to another agent" });
    return;
  }
  const agentId = principal.kind === "agent" ? principal.agentId : headerAgentId || bodyAgentId;
  if (!agentId) throw new HttpStatusError(400, "agentId is required for desktop control");
  const agent = deps.store.agent(agentId);
  if (!agent) throw new HttpStatusError(404, "Agent not found");

  const evaluate = (toolName: string, arguments_: unknown) => {
    const decision = deps.store.firewall.evaluateToolCall({
      agentId: agent.id,
      toolName,
      serverId: "mcp_desktop_control",
      arguments: arguments_,
      agentEgressAllowlist: agent.egressAllowlist,
    });
    assertFirewallExecutionAllowed(decision, "Desktop action");
  };

  if (route === "environment") {
    evaluate("computer_status", {});
    sendJson(res, 200, publicDesktopEnvironmentSummary(detectDesktopEnvironment()));
    return;
  }
  const workspacePath = deps.runtime.workspaceFor(agent);

  switch (route) {
    case "open-file": {
      if (typeof body.target !== "string" || !body.target.trim()) throw new HttpStatusError(400, "target is required");
      if (body.target.length > 4096) throw new HttpStatusError(413, "target exceeds 4096 characters");
      const appName = typeof body.appName === "string" ? body.appName : undefined;
      evaluate("desktop_open_file_in_app", { target: body.target, appName });
      sendJson(res, 200, await openLocalFileOrApp({ target: body.target, appName, workspacePath }));
      return;
    }
    case "run-script": {
      const allowedApps = new Set<CreativeAppTarget>(["photoshop", "premiere", "illustrator", "word", "excel"]);
      if (typeof body.app !== "string" || !allowedApps.has(body.app as CreativeAppTarget)) throw new HttpStatusError(400, "Invalid desktop app");
      if (typeof body.script !== "string" || !body.script.trim()) throw new HttpStatusError(400, "script is required");
      if (body.script.length > 512_000) throw new HttpStatusError(413, "script exceeds 512000 characters");
      const app = body.app as CreativeAppTarget;
      const dryRun = body.dryRun === true;
      evaluate("desktop_run_creative_script", { app, script: body.script, dryRun });
      sendJson(res, 200, await runDesktopAppScript({ app, script: body.script, workspacePath, dryRun }));
      return;
    }
    case "gui-action": {
      const allowedActions = new Set<DesktopGuiActionInput["action"]>([
        "list_windows", "focus_window", "screenshot", "click", "type", "hotkey", "scroll",
      ]);
      if (typeof body.action !== "string" || !allowedActions.has(body.action as DesktopGuiActionInput["action"])) {
        throw new HttpStatusError(400, "Invalid desktop GUI action");
      }
      for (const field of ["x", "y", "deltaY"] as const) {
        if (body[field] !== undefined && (typeof body[field] !== "number" || !Number.isFinite(body[field]))) {
          throw new HttpStatusError(400, `Invalid ${field}`);
        }
      }
      for (const field of ["text", "windowTitle", "outputPath"] as const) {
        if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].length > 4096)) {
          throw new HttpStatusError(400, `Invalid ${field}`);
        }
      }
      if (body.keys !== undefined && (!Array.isArray(body.keys) || body.keys.length > 24 || body.keys.some((key) => typeof key !== "string" || key.length > 64))) {
        throw new HttpStatusError(400, "Invalid keys");
      }
      const actionInput: DesktopGuiActionInput = {
        action: body.action as DesktopGuiActionInput["action"],
        ...(typeof body.x === "number" ? { x: body.x } : {}),
        ...(typeof body.y === "number" ? { y: body.y } : {}),
        ...(typeof body.text === "string" ? { text: body.text } : {}),
        ...(Array.isArray(body.keys) ? { keys: body.keys as string[] } : {}),
        ...(typeof body.windowTitle === "string" ? { windowTitle: body.windowTitle } : {}),
        ...(typeof body.deltaY === "number" ? { deltaY: body.deltaY } : {}),
        ...(typeof body.outputPath === "string" ? { outputPath: body.outputPath } : {}),
      };
      evaluate("desktop_gui_action", { ...actionInput, bridgeOrigin: desktopGuiBridgeOrigin() });
      sendJson(res, 200, await performDesktopGuiAction({ ...actionInput, workspacePath }));
      return;
    }
    default:
      sendJson(res, 404, { error: `Unknown desktop route: ${route}` });
  }
}

function contentType(path: string): string {
  const ext = extname(path).toLowerCase();
  return (
    {
      ".html": "text/html",
      ".js": "text/javascript",
      ".mjs": "text/javascript",
      ".css": "text/css",
      ".json": "application/json",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".pdf": "application/pdf",
      ".md": "text/markdown",
      ".txt": "text/plain",
      ".yaml": "text/yaml",
      ".yml": "text/yaml",
      ".csv": "text/csv",
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".ico": "image/x-icon",
      ".woff2": "font/woff2",
      ".map": "application/json",
    }[ext] ?? "application/octet-stream"
  );
}

export { buildSnapshot };

function syncComposioMcpServers(store: Store): void {
  const enabledSlugs = store.composioToolkits.filter((t) => t.connected && t.enabled).map((t) => t.slug);
  const composioMcp = buildComposioMcpServer(store.composioApiKey, enabledSlugs);
  store.upsertMcp(composioMcp);

  const hfToolkit = store.composioToolkits.find((t) => t.slug === "higgsfield");
  const existingHf = store.mcpServer("mcp_higgsfield");
  if (hfToolkit?.connected && hfToolkit.enabled) {
    const built = buildHiggsfieldMcpServer(existingHf?.env?.HIGGSFIELD_API_KEY, true);
    store.upsertMcp({
      ...built,
      headers: Object.keys(existingHf?.headers ?? {}).length > 0 ? existingHf!.headers : built.headers,
      env: Object.keys(existingHf?.env ?? {}).length > 0 ? existingHf!.env : built.env,
    });
  } else if (existingHf) {
    store.upsertMcp({ ...existingHf, enabled: false });
  }

  const psToolkit = store.composioToolkits.find((t) => t.slug === "adobe-photoshop");
  if (psToolkit?.connected && psToolkit.enabled) {
    store.upsertMcp({
      id: "mcp_photoshop",
      name: "Adobe Photoshop MCP",
      transport: "stdio",
      command: "npx",
      args: ["-y", "photoshop-mcp@latest"],
      env: {},
      enabled: true,
    });
  } else if (store.mcpServer("mcp_photoshop")) {
    store.upsertMcp({ ...store.mcpServer("mcp_photoshop")!, enabled: false });
  }
}

function attachComposioToAllAgents(store: Store, slug?: string): void {
  const mcpIds = ["mcp_composio"];
  if (slug === "higgsfield" || store.composioToolkits.some((t) => t.slug === "higgsfield" && t.connected && t.enabled)) {
    mcpIds.push("mcp_higgsfield");
  }
  if (slug === "adobe-photoshop" || store.composioToolkits.some((t) => t.slug === "adobe-photoshop" && t.connected && t.enabled)) {
    mcpIds.push("mcp_photoshop");
  }
  for (const agent of store.agents) {
    let changed = false;
    for (const mcpId of mcpIds) {
      if (store.mcpServer(mcpId)?.enabled && !agent.mcpServers.includes(mcpId)) {
        agent.mcpServers = [...agent.mcpServers, mcpId];
        changed = true;
      }
    }
    if (changed) store.upsertAgent(agent);
  }
}

async function ensureCraftReaMcp(store: Store, server: McpServer, runtime: AgentRuntime): Promise<void> {
  const existing = store.mcpServer(CRAFT_REA_MCP_ID);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.env.OPENCREW_CRAFT_URL !== server.env.OPENCREW_CRAFT_URL ||
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN
  ) {
    store.upsertMcp({
      ...existing,
      name: server.name,
      description: server.description,
      command: server.command,
      args: server.args,
      env: { ...existing.env, ...server.env },
    });
  }
  for (const agent of store.agents) {
    if (!agent.mcpServers.includes(CRAFT_REA_MCP_ID)) {
      agent.mcpServers = [...agent.mcpServers, CRAFT_REA_MCP_ID];
      store.upsertAgent(agent);
      await runtime.ensureWorkspace(agent).catch(() => undefined);
    }
  }
}

async function ensureVectorStudioMcp(store: Store, server: McpServer, runtime: AgentRuntime): Promise<void> {
  const existing = store.mcpServer(VECTOR_STUDIO_MCP_ID);
  if (!existing) {
    store.upsertMcp(server);
  } else if (
    existing.command !== server.command ||
    JSON.stringify(existing.args) !== JSON.stringify(server.args) ||
    existing.env.OPENCREW_CRAFT_URL !== server.env.OPENCREW_CRAFT_URL ||
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN
  ) {
    store.upsertMcp({
      ...existing,
      name: server.name,
      description: server.description,
      command: server.command,
      args: server.args,
      env: { ...existing.env, ...server.env },
    });
  }
  const designRoleRx = /\b(design|illustr|brand|graphic|creative|logo|icon|ui\/ux|packaging|editorial|motion)\b/i;
  for (const agent of store.agents) {
    if (agent.id.startsWith("agent_gd_") || designRoleRx.test(agent.role)) {
      if (!agent.mcpServers.includes(VECTOR_STUDIO_MCP_ID)) {
        agent.mcpServers = [...agent.mcpServers, VECTOR_STUDIO_MCP_ID];
        store.upsertAgent(agent);
        await runtime.ensureWorkspace(agent).catch(() => undefined);
      }
    }
  }
}

async function handleCraftApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; runtime: AgentRuntime; browser: BrowserService; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/craft/".length);
  if (route !== "list" && req.method !== "POST") {
    throw new HttpStatusError(405, `Craft route "${route}" requires POST`, "POST");
  }
  const headerAgentId = typeof req.headers["x-opencrew-agent-id"] === "string" ? req.headers["x-opencrew-agent-id"].trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (principal.kind === "agent" && [headerAgentId, bodyAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: Craft access token is scoped to another agent" });
    return;
  }
  const callerAgentId = principal.kind === "agent"
    ? principal.agentId
    : headerAgentId || bodyAgentId || deps.store.agents[0]?.id || "";

  switch (route) {
    case "list":
      return sendJson(res, 200, { projects: principal.kind === "agent" ? deps.store.craftProjects.filter((project) => project.agentId === principal.agentId) : deps.store.craftProjects });
    case "start": {
      const decision = deps.store.firewall.evaluateToolCall({ agentId: callerAgentId || "agent_craft_mcp", toolName: "craft_inspect_target", serverId: "mcp_craft_rea", arguments: body, agentEgressAllowlist: deps.store.agent(callerAgentId)?.egressAllowlist });
      if (!decision.allowed) throw new HttpStatusError(403, `Craft inspection blocked: ${decision.reason}`);
      if (decision.action === "redact") throw new HttpStatusError(403, "Craft inspection requires argument redaction, which cannot be safely applied automatically. Review and revise it before retrying.");
      const agent = deps.store.agent(callerAgentId);
      if (!agent) throw new HttpStatusError(404, "Agent not found");
      const target = String(body.target ?? "").trim();
      const question = String(body.question ?? "").trim();
      if (!target || !question) throw new HttpStatusError(400, "target and question are required");
      const mode = body.mode === "deep" ? "deep" : "clean-room";
      const ws = deps.runtime.workspaceFor(agent);
      const initialProject: ReaCraftProject = {
        id: id("craft"),
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : `${target.slice(0, 38)} (${mode})`,
        target,
        targetType: detectTargetType(target),
        mode,
        stage: "study",
        agentId: agent.id,
        workspaceDir: join(ws, "craft-rea"),
        question,
        evidence: [],
        unknowns: [],
        limitations: [],
        createdAt: now(),
        updatedAt: now(),
      };
      const studied = await runCraftInspection({
        project: initialProject,
        agentWorkspace: ws,
        browser: deps.browser,
      });
      deps.store.upsertCraftProject(studied);
      return sendJson(res, 200, { project: studied });
    }
    case "checkParity": {
      const existing = deps.store.craftProject(String(body.id ?? ""));
      if (!existing) throw new HttpStatusError(404, "Craft project not found");
      if (principal.kind === "agent" && existing.agentId !== principal.agentId) throw new HttpStatusError(403, "Forbidden: Craft project belongs to another agent");
      const decision = deps.store.firewall.evaluateToolCall({ agentId: callerAgentId || "agent_craft_mcp", toolName: "craft_check_parity", serverId: "mcp_craft_rea", arguments: body, agentEgressAllowlist: deps.store.agent(callerAgentId)?.egressAllowlist });
      if (!decision.allowed) throw new HttpStatusError(403, `Craft parity check blocked: ${decision.reason}`);
      if (decision.action === "redact") throw new HttpStatusError(403, "Craft parity check requires argument redaction, which cannot be safely applied automatically. Review and revise it before retrying.");
      const checked = await evaluateRebuildParity({
        project: existing,
        previewUrl: typeof body.previewUrl === "string" ? body.previewUrl : undefined,
      });
      deps.store.upsertCraftProject(checked);
      return sendJson(res, 200, { project: checked });
    }
    case "svg-icon": {
      if (typeof body.query === "string" && body.query.trim()) {
        return sendJson(res, 200, {
          search: searchSvgCraftPresets(body.query, typeof body.category === "string" ? body.category : undefined),
        });
      }
      const presetId = typeof body.presetId === "string" ? body.presetId : "";
      let spec: SvgCraftIconSpec;
      if (Object.hasOwn(body, "spec")) {
        const specValidation = validateSvgCraftIconSpec(body.spec);
        if (!specValidation.valid) {
          throw new HttpStatusError(400, `Invalid SVG icon spec: ${specValidation.errors.slice(0, 8).join("; ")}`);
        }
        spec = body.spec as SvgCraftIconSpec;
      } else {
        spec = (presetId ? findSvgIconCraftPreset(presetId) : undefined) ?? SVG_ICON_CRAFT_PRESETS[0]!;
      }
      const rawVariant = typeof body.variant === "string" ? body.variant : "outline";
      const variant = (["outline", "solid", "duotone", "glass", "tonal"].includes(rawVariant)
        ? rawVariant
        : "outline") as SvgIconVariant;
      const size = typeof body.size === "number" ? body.size : 24;
      const title = typeof body.title === "string" ? body.title : undefined;
      const uid = typeof body.uid === "string" ? body.uid : "1";
      const result = buildSvgIconArtifact(spec, { variant, size, title, uid });
      const format = typeof body.format === "string" ? body.format : "json";
      const emit: Record<string, unknown> = {
        artifact: result,
        availablePresets: SVG_ICON_CRAFT_PRESETS.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          variants: Object.keys(p.svg),
        })),
      };
      if (body.allVariants === true || format === "all") {
        emit.variants = buildAllIconVariants(spec, { size, title, uid });
      }
      if (format === "react" || format === "all") emit.reactCode = toReactComponentCode(spec);
      if (format === "web-component" || format === "all") emit.webComponentCode = toWebComponentRuntimeCode(spec);
      if (format === "sprite" || format === "all") emit.sprite = toStaticSvgSprite([spec], variant);
      if (format === "figma" || format === "all") emit.figmaSpec = toFigmaDesignSpec(spec);
      if (format === "svg") emit.svg = result.svg;
      return sendJson(res, 200, emit);
    }
    case "vector-illustration": {
      if (body.listStyles === true) {
        return sendJson(res, 200, { styles: VECTOR_ART_STYLES });
      }
      const prompt = String(body.prompt ?? "").trim();
      if (!prompt) throw new HttpStatusError(400, "prompt is required");
      const result = craftVectorIllustration({
        prompt,
        styleId: typeof body.styleId === "string" ? body.styleId : undefined,
        aspectRatio:
          body.aspectRatio === "16:9" || body.aspectRatio === "4:5" || body.aspectRatio === "9:16" || body.aspectRatio === "4:3"
            ? body.aspectRatio
            : "1:1",
        palette: Array.isArray(body.palette) ? (body.palette as string[]) : undefined,
        complexity: body.complexity === "minimal" || body.complexity === "rich" ? body.complexity : "balanced",
        subjectKind:
          typeof body.subjectKind === "string"
            ? (body.subjectKind as VectorIllustrationRequest["subjectKind"])
            : "auto",
        titleText: typeof body.titleText === "string" ? body.titleText : undefined,
        gridCount: typeof body.gridCount === "number" ? body.gridCount : undefined,
      });
      return sendJson(res, 200, result);
    }
    case "vector-compose": {
      const title = String(body.title ?? "").trim();
      if (!title) throw new HttpStatusError(400, "title is required");
      const result = composeFreeformVectorSvg({
        title,
        styleId: typeof body.styleId === "string" ? body.styleId : undefined,
        width: typeof body.width === "number" ? body.width : undefined,
        height: typeof body.height === "number" ? body.height : undefined,
        palette: Array.isArray(body.palette) ? (body.palette as string[]) : undefined,
        strictFlat: typeof body.strictFlat === "boolean" ? body.strictFlat : undefined,
        handDrawnWobble: typeof body.handDrawnWobble === "number" ? body.handDrawnWobble : undefined,
        customDefs: typeof body.customDefs === "string" ? body.customDefs : undefined,
        layers: Array.isArray(body.layers) ? (body.layers as FreeformVectorLayerInput[]) : undefined,
        rawSvg: typeof body.rawSvg === "string" ? body.rawSvg : undefined,
      });
      return sendJson(res, 200, result);
    }
    case "oss-vector-pipeline": {
      const prompt = String(body.prompt ?? "").trim();
      if (!prompt) throw new HttpStatusError(400, "prompt is required");
      return sendJson(
        res,
        200,
        buildLocalOssNeuralVectorPipeline({
          prompt,
          styleId: typeof body.styleId === "string" ? body.styleId : undefined,
          engine:
            body.engine === "local_comfy_flux_vtracer" || body.engine === "local_starvector_omnisvg"
              ? (body.engine as OssNeuralPipelineEngine)
              : "free_llm_chat2svg_chromium",
          palette: Array.isArray(body.palette) ? (body.palette as string[]) : undefined,
        }),
      );
    }
    case "vector-logo": {
      const brandName = String(body.brandName ?? "").trim();
      if (!brandName) throw new HttpStatusError(400, "brandName is required");
      const result = craftLogoSuite({
        brandName,
        tagline: typeof body.tagline === "string" ? body.tagline : undefined,
        archetype: typeof body.archetype === "string" ? (body.archetype as LogoArchetype) : undefined,
        primaryColor: typeof body.primaryColor === "string" ? body.primaryColor : undefined,
        accentColor: typeof body.accentColor === "string" ? body.accentColor : undefined,
        darkBgColor: typeof body.darkBgColor === "string" ? body.darkBgColor : undefined,
        lightBgColor: typeof body.lightBgColor === "string" ? body.lightBgColor : undefined,
        showGridOverlay: typeof body.showGridOverlay === "boolean" ? body.showGridOverlay : false,
      });
      return sendJson(res, 200, result);
    }
    case "vectorize": {
      const pngBase64 = typeof body.pngBase64 === "string" ? body.pngBase64 : undefined;
      if (!pngBase64) {
        throw new HttpStatusError(400, "Provide pngBase64 (PNG base64)");
      }
      const result = vectorizeRasterToSvg(
        { pngBuffer: Buffer.from(pngBase64, "base64") },
        {
          preset: body.preset === "illustration" || body.preset === "bw" ? body.preset : "logo",
          maxColors: typeof body.maxColors === "number" ? body.maxColors : undefined,
          filterSpeckle: typeof body.filterSpeckle === "number" ? body.filterSpeckle : undefined,
          cornerThresholdDeg: typeof body.cornerThresholdDeg === "number" ? body.cornerThresholdDeg : undefined,
          pathPrecision: typeof body.pathPrecision === "number" ? body.pathPrecision : undefined,
          hierarchical: body.hierarchical === "cutout" ? "cutout" : "stacked",
        },
      );
      return sendJson(res, 200, result);
    }
    case "vector-refine": {
      const svg = String(body.svg ?? "").trim();
      const operations = Array.isArray(body.operations) ? (body.operations as SvgRefinementOperation[]) : [];
      if (!svg) throw new HttpStatusError(400, "svg is required");
      return sendJson(res, 200, refineSvgLayers(svg, operations));
    }
    case "vector-verify": {
      const svg = String(body.svg ?? "").trim();
      if (!svg) throw new HttpStatusError(400, "svg is required");
      return sendJson(res, 200, verifyVectorCraftParity(svg));
    }
    case "illustrator-jsx": {
      const documentTitle = String(body.documentTitle ?? "").trim();
      if (!documentTitle) throw new HttpStatusError(400, "documentTitle is required");
      const script = generateIllustratorExtendScript({
        documentTitle,
        widthPt: typeof body.widthPt === "number" ? body.widthPt : undefined,
        heightPt: typeof body.heightPt === "number" ? body.heightPt : undefined,
        colorMode: body.colorMode === "CMYK" ? "CMYK" : "RGB",
        exportSvgPath: typeof body.exportSvgPath === "string" ? body.exportSvgPath : undefined,
        layers: Array.isArray(body.layers)
          ? (body.layers as Array<{ name: string; fillHex?: string; rect?: [number, number, number, number] }>)
          : undefined,
      });
      return sendJson(res, 200, { script });
    }
    case "recraft-workflow": {
      const prompt = String(body.prompt ?? "").trim();
      if (!prompt) throw new HttpStatusError(400, "prompt is required");
      return sendJson(
        res,
        200,
        buildRecraftAndComfyWorkflow({
          prompt,
          styleId: typeof body.styleId === "string" ? body.styleId : undefined,
          mode:
            body.mode === "digital_illustration" || body.mode === "logo_and_vectorize"
              ? body.mode
              : "vector_illustration",
          size: typeof body.size === "string" ? body.size : undefined,
        }),
      );
    }
    default:
      return sendJson(res, 404, { error: `Unknown craft route: ${route}` });
  }
}

async function handleApprovalApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; runtime: AgentRuntime; browserToken: string },
): Promise<void> {
  const principal = authenticateControlPrincipal(req.headers.authorization, deps.browserToken, deps.store);
  if (!principal) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/approvals/".length);
  if (route === "create" && req.method !== "POST") {
    throw new HttpStatusError(405, "Approval creation requires POST", "POST");
  }
  const headerAgentId = typeof req.headers["x-opencrew-agent-id"] === "string" ? req.headers["x-opencrew-agent-id"].trim() : "";
  const bodyAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (principal.kind === "agent" && [headerAgentId, bodyAgentId].some((value) => value && value !== principal.agentId)) {
    sendJson(res, 403, { error: "Forbidden: approval access token is scoped to another agent" });
    return;
  }
  const callerAgentId = principal.kind === "agent"
    ? principal.agentId
    : headerAgentId || bodyAgentId || deps.store.agents[0]?.id || "";

  switch (route) {
    case "list":
      return sendJson(res, 200, { approvals: principal.kind === "agent" ? deps.store.approvals.filter((approval) => approval.agentId === principal.agentId) : deps.store.approvals });
    case "create": {
      const agent = deps.store.agent(callerAgentId);
      if (!agent) throw new HttpStatusError(404, "Agent not found");
      const title = String(body.title ?? "").trim();
      const summary = String(body.summary ?? "").trim();
      const payloadPreview = String(body.payloadPreview ?? "").trim();
      if (!title || !payloadPreview) throw new HttpStatusError(400, "title and payloadPreview are required");
      const category =
        body.category === "send" ||
        body.category === "spend" ||
        body.category === "publish" ||
        body.category === "delete" ||
        body.category === "auth" ||
        body.category === "merge"
          ? body.category
          : "other";
      const entry: PendingApproval = {
        id: id("appr"),
        agentId: agent.id,
        agentName: agent.name,
        agentAvatar: agent.avatar,
        category,
        title,
        summary: summary || title,
        payloadPreview,
        targetAccount: typeof body.targetAccount === "string" ? body.targetAccount : undefined,
        costEstimate: typeof body.costEstimate === "string" ? body.costEstimate : undefined,
        status: "pending",
        createdAt: now(),
      };
      deps.store.upsertApproval(entry);
      return sendJson(res, 200, { approval: entry });
    }
    default:
      return sendJson(res, 404, { error: `Unknown approvals route: ${route}` });
  }
}

async function handleRoutineWebhookApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; workflows: WorkflowEngine; browserToken: string },
): Promise<void> {
  const workflowId = decodeURIComponent(url.pathname.slice("/api/webhooks/routine/".length));
  const wf = deps.store.workflow(workflowId);
  if (!wf) {
    sendJson(res, 404, { error: "Routine not found" });
    return;
  }
  const secretHeader = typeof req.headers["x-webhook-secret"] === "string" ? req.headers["x-webhook-secret"].trim() : "";
  const hasSecret = Boolean(wf.webhookSecret);
  const bearerAuthorized = safeBearerMatch(req.headers.authorization, deps.browserToken);
  const webhookSecretAuthorized =
    hasSecret &&
    (safeBearerMatch(req.headers.authorization, wf.webhookSecret!) ||
      (secretHeader.length > 0 &&
        timingSafeEqual(
          createHash("sha256").update(secretHeader).digest(),
          createHash("sha256").update(wf.webhookSecret!).digest(),
        )));

  if (!bearerAuthorized && !webhookSecretAuthorized) {
    sendJson(res, 401, { error: "Unauthorized webhook trigger" });
    return;
  }
  const body = await readJsonBody(req);
  const run = await deps.workflows.triggerWebhook(wf.id, body);
  sendJson(res, 200, { ok: true, run });
}

async function handleSecurityApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { store: Store; runtime: AgentRuntime; browserToken: string },
): Promise<void> {
  const route = url.pathname.slice("/api/security/".length);
  const perm: SecurityPermission =
    route === "redteam" || route === "config" || route === "killswitch" || route === "token/issue"
      ? "security:admin"
      : route === "firewall/evaluate"
        ? "agents:write"
        : route === "audit/export"
          ? "audit:export"
          : "audit:read";
  const auth = authorizeEnterpriseRequest(req, deps.store, deps.browserToken, perm);
  if (!auth.ok) {
    sendJson(res, auth.status, { error: auth.error ?? "Unauthorized" });
    return;
  }
  if (["firewall/evaluate", "redteam", "token/issue", "config", "killswitch"].includes(route) && req.method !== "POST") {
    throw new HttpStatusError(405, `Security route "${route}" requires POST`, "POST");
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const requestedAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
  if (auth.agentId && requestedAgentId && requestedAgentId !== auth.agentId) {
    sendJson(res, 403, { error: "Forbidden: security control token is scoped to another agent" });
    return;
  }
  switch (route) {
    case "status": {
      if (auth.agentId) {
        return sendJson(res, 200, {
          role: auth.role,
          sub: auth.sub,
          taints: deps.store.securityTaints.filter((taint) => taint.agentId === auth.agentId),
          leases: deps.store.secretLeases.filter((lease) => lease.agentId === auth.agentId),
        });
      }
      return sendJson(res, 200, {
        role: auth.role,
        sub: auth.sub,
        config: deps.store.publicSecurityConfig(),
        chainVerification: verifyAuditHashChain(deps.store.securityAudit),
        auditCount: deps.store.securityAudit.length,
        taints: deps.store.securityTaints,
        pins: roleHasPermission(auth.role, "mcp:manage") ? deps.store.mcpToolPins : [],
        leases: roleHasPermission(auth.role, "secrets:lease") ? deps.store.secretLeases : [],
        lastRedTeamReport: roleHasPermission(auth.role, "audit:read") ? deps.store.lastRedTeamReport : undefined,
      });
    }
    case "firewall/evaluate": {
      const targetAgentId = auth.agentId || (requestedAgentId || "agent_default");
      const agent = deps.store.agent(targetAgentId);
      const decision = deps.store.firewall.evaluateToolCall({
        agentId: targetAgentId,
        actorId: auth.sub,
        actorRole: auth.role,
        sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
        toolName: String(body.toolName ?? ""),
        serverId: typeof body.serverId === "string" ? body.serverId : undefined,
        arguments: body.arguments,
        userGoal: typeof body.userGoal === "string" ? body.userGoal : undefined,
        sourceHint: typeof body.sourceHint === "string" ? body.sourceHint : undefined,
        taintSource: body.taintSource === "web" || body.taintSource === "file" || body.taintSource === "skill" || body.taintSource === "mcp"
          ? body.taintSource
          : undefined,
        agentEgressAllowlist: agent?.egressAllowlist,
      });
      return sendJson(res, decision.allowed ? 200 : 403, decision);
    }
    case "audit/verify": {
      const verification = verifyAuditHashChain(deps.store.securityAudit);
      // A scoped agent may verify integrity, but fleet-wide entry counts and
      // sequence details reveal activity belonging to other agents.
      return sendJson(res, 200, auth.agentId ? { valid: verification.valid } : verification);
    }
    case "audit/export": {
      const fmtRaw = typeof body.format === "string" ? body.format : url.searchParams.get("format") ?? "jsonl";
      const format = fmtRaw === "cef" || fmtRaw === "json" ? fmtRaw : "jsonl";
      return sendJson(res, 200, {
        format,
        count: deps.store.securityAudit.length,
        payload: exportAuditAsSiem(deps.store.securityAudit, format),
      });
    }
    case "redteam": {
      const report = runSecurityRedTeamSuite();
      deps.store.setLastRedTeamReport(report);
      return sendJson(res, 200, report);
    }
    case "sbom":
      return sendJson(res, 200, generateSbomReport(process.cwd()));
    case "token/issue": {
      const roleRaw = typeof body.role === "string" ? body.role : "operator";
      const role: EnterpriseRole =
        roleRaw === "admin" || roleRaw === "operator" || roleRaw === "developer" || roleRaw === "auditor" || roleRaw === "viewer"
          ? roleRaw
          : "operator";
      const sub = typeof body.sub === "string" && body.sub.trim() ? body.sub.trim() : `user-${role}`;
      const requestedAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
      if (requestedAgentId && !deps.store.agent(requestedAgentId)) {
        return sendJson(res, 404, { error: "Cannot issue a scoped token for an unknown agent" });
      }
      const effectiveRole: EnterpriseRole = requestedAgentId ? "developer" : role;
      const ttlSeconds = typeof body.ttlSeconds === "number" ? body.ttlSeconds : 3600;
      const signingSecret = deps.store.securityConfig.enterpriseAuth.jwtSecret || deps.browserToken;
      const token = signEnterpriseToken(
        {
          sub,
          role: effectiveRole,
          ...(requestedAgentId ? { agentId: requestedAgentId } : {}),
          iss: deps.store.securityConfig.enterpriseAuth.oidcIssuerUrl,
          aud: deps.store.securityConfig.enterpriseAuth.oidcAudience,
          exp: Math.floor(Date.now() / 1000) + ttlSeconds,
        },
        signingSecret,
      );
      return sendJson(res, 200, { token, role: effectiveRole, sub, ttlSeconds, ...(requestedAgentId ? { agentId: requestedAgentId } : {}) });
    }
    default:
      return sendJson(res, 404, { error: `Unknown security route: ${route}` });
  }
}