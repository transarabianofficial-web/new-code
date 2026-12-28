import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { basename, dirname, extname, join, normalize, resolve } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import {
  AUTH_SESSION_TTL_SECONDS,
  AUTH_TOKEN_MIN_BYTES,
  authCookie,
  clearAuthCookie,
  cookieValue,
  isAuthenticatedRequest,
  isLoopbackBindHost,
  isLoopbackHostname,
  isSecureTransport,
  issueAuthSession,
  parseAllowedHostnames,
  tokenMatches,
} from "./auth";
import { collectSystemResources } from "./system-resources";
import { buildSkillLearningDraft } from "./skill-learning";
import {
  copilotServerStatus,
  copilotVisionModel,
  geminiLiveApiKey,
  geminiLiveModel,
  roboflowApiKey,
  roboflowVisionModel,
  pullCopilotVisionModel,
  COPILOT_PLANNER_INSTRUCTIONS,
  CopilotLiveRelay,
} from "./copilot-live";
import type {
  Agent,
  AppSettings,
  ClientRequest,
  Conversation,
  McpServer,
  Message,
  ProviderAccount,
  RequestEnvelope,
  ResponseEnvelope,
  ServerEvent,
  Skill,
  SkillDraft,
  Snapshot,
  Workflow,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS, findSimilarSkills, PROVIDERS, TEAM_CATEGORIES } from "@opencrew/contracts";
import {
  AccountPool,
  ACCOUNTING_ROLE_DEFINITIONS,
  AgentRuntime,
  BrowserService,
  browserMcpConfig,
  browserToken,
  browserService,
  buildComposioMcpServer,
  buildHiggsfieldMcpServer,
  buildUsageReport,
  CLI_INSTALL_SPECS,
  closeAllOpenCodeAcpConnections,
  detectCli,
  DATA_ROLE_DEFINITIONS,
  DESIGN_ROLE_DEFINITIONS,
  ENGINEERING_GITHUB_SKILL_SOURCES,
  ENGINEERING_ROLE_DEFINITIONS,
  filterOnlineCatalog,
  generateSkillFromGoal,
  importSkillsFromUrl,
  listComposioMcpTools,
  listLibraryFiles,
  manageComposioConnection,
  normalizeSkillFormat,
  parseSkillFromUploadedFile,
  provisionOpenCode,
  ReaIntegration,
  installCli,
  serializeSkillExport,
  SHARED_ACCOUNTING_GITHUB_SOURCES,
  SHARED_ACCOUNTING_KNOWLEDGE_PLATFORMS,
  SHARED_DESIGN_ECOSYSTEM_SOURCES,
  SHARED_DESIGN_GUIDEBOOKS,
  SHARED_EXCEL_AND_AUTOMATION_SITES,
  SHARED_LEARNING_PLATFORMS,
  SHARED_SOCIAL_MARKETING_ECOSYSTEM_SOURCES,
  SHARED_SOCIAL_MARKETING_PLATFORMS,
  SOCIAL_MARKETING_ROLE_DEFINITIONS,
  type SkillExportFormat,
  Store,
  syncComposioRemoteAccounts,
  TeamOrchestrator,
  WorkflowEngine,
  dataPaths,
  modelsForProvider,
  providerStatuses,
  redactValue,
  relativePathWithin,
  secureRoot,
  id,
  now,
} from "@opencrew/core";

const VERSION = "0.1.0";
const DEFAULT_JSON_BODY_LIMIT = 1024 * 1024;
const UPLOAD_JSON_BODY_LIMIT = 28 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_SKILL_FILE_BYTES = 25 * 1024 * 1024;

export class HttpPayloadTooLargeError extends Error {
  constructor() {
    super("Request body exceeds the configured limit");
    this.name = "HttpPayloadTooLargeError";
  }
}

interface RequestAuthority {
  hostname: string;
  authority: string;
}

interface LoginAttemptWindow {
  startedAt: number;
  failures: number;
}

interface ServerAccess {
  required: boolean;
  token?: string;
  allowedHosts: ReadonlySet<string>;
  trustProxy: boolean;
  allowHttpLoopback: boolean;
  loginAttempts: Map<string, LoginAttemptWindow>;
}

function parseRequestAuthority(value: string | undefined): RequestAuthority | null {
  if (!value || /[\r\n]/.test(value)) return null;
  try {
    const parsed = new URL(`http://${value}`);
    if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
    return {
      hostname: parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ""),
      authority: parsed.host.toLowerCase(),
    };
  } catch {
    return null;
  }
}

function isAllowedRequestHostname(hostname: string, allowDevPreview: boolean, allowedHosts: ReadonlySet<string>): boolean {
  return isLoopbackHostname(hostname) || allowedHosts.has(hostname) || (allowDevPreview && hostname.endsWith(".e2b.app"));
}

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase().replace(/^::ffff:/, "");
  return normalized === "::1" || /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

/** Reject cross-origin browser requests and DNS-rebinding Host headers. */
export function isTrustedLocalRequest(
  headers: { host?: string; origin?: string; "sec-fetch-site"?: string },
  remoteAddress?: string,
  allowDevPreview = process.env.NODE_ENV !== "production",
  allowedHosts: ReadonlySet<string> = new Set(),
): boolean {
  const host = parseRequestAuthority(headers.host);
  if (!host || !isAllowedRequestHostname(host.hostname, allowDevPreview, allowedHosts)) return false;
  const fetchSite = headers["sec-fetch-site"]?.toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  if (!headers.origin) return isLoopbackAddress(remoteAddress) || allowedHosts.has(host.hostname);
  if (headers.origin === "null") return false;

  try {
    const originUrl = new URL(headers.origin);
    if ((originUrl.protocol !== "http:" && originUrl.protocol !== "https:") ||
        originUrl.username || originUrl.password || originUrl.origin !== headers.origin) return false;
    const origin = parseRequestAuthority(originUrl.host);
    return Boolean(
      origin &&
      origin.authority === host.authority &&
      isAllowedRequestHostname(origin.hostname, allowDevPreview, allowedHosts),
    );
  } catch {
    return false;
  }
}

function setHttpSecurityHeaders(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "same-origin");
  const host = parseRequestAuthority(req.headers.host);
  const arenaPreview = host?.hostname.endsWith(".e2b.app") ?? false;
  res.setHeader(
    "content-security-policy",
    arenaPreview
      ? "frame-ancestors 'self' https://arena.ai https://*.arena.ai"
      : "frame-ancestors 'self'",
  );
  if (!arenaPreview) res.setHeader("x-frame-options", "SAMEORIGIN");
}

export interface OpenCrewServer {
  store: Store;
  runtime: AgentRuntime;
  workflows: WorkflowEngine;
  teams: TeamOrchestrator;
  accounts: AccountPool;
  rea: ReaIntegration;
  browser: BrowserService;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(options: { port?: number; host?: string; staticDir?: string } = {}): Promise<OpenCrewServer> {
  const store = new Store();
  await store.ready;
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const workflows = new WorkflowEngine(store, runtime);
  const teams = new TeamOrchestrator(store, runtime);
  const accounts = new AccountPool(store);
  const rea = new ReaIntegration(store, runtime);
  const browser = browserService();
  const browserTokenValue = await browserToken();
  const copilotTokenValue = randomBytes(32).toString("base64url");
  const activeCopilotModelPulls = new Set<AbortController>();
  const startedAt = now();
  const port = options.port ?? store.settings.serverPort ?? DEFAULT_SETTINGS.serverPort;
  const host = options.host ?? "127.0.0.1";
  const allowedHosts = parseAllowedHostnames(process.env.OPENCREW_ALLOWED_HOSTS);
  const authToken = process.env.OPENCREW_AUTH_TOKEN?.trim() || undefined;
  const externallyBound = !isLoopbackBindHost(host);
  if (authToken && Buffer.byteLength(authToken, "utf8") < AUTH_TOKEN_MIN_BYTES) {
    throw new Error(`OPENCREW_AUTH_TOKEN must contain at least ${AUTH_TOKEN_MIN_BYTES} bytes`);
  }
  if (externallyBound && !authToken) {
    throw new Error("Refusing an external bind without OPENCREW_AUTH_TOKEN (use a random secret of at least 32 bytes)");
  }
  if (externallyBound && allowedHosts.size === 0) {
    throw new Error("Refusing an external bind without OPENCREW_ALLOWED_HOSTS (comma-separated exact hostnames)");
  }
  const access: ServerAccess = {
    required: externallyBound || Boolean(authToken),
    token: authToken,
    allowedHosts,
    trustProxy: process.env.OPENCREW_AUTH_TRUST_PROXY === "true",
    allowHttpLoopback: process.env.OPENCREW_AUTH_ALLOW_HTTP_LOOPBACK === "true",
    loginAttempts: new Map(),
  };
  const browserMcp = browserMcpConfig({
    serverUrl: `http://127.0.0.1:${port}`,
    token: browserTokenValue,
  });

  accounts.ensureDefaultAccounts();
  rea.ensureMcpServer();
  await ensureBrowserMcp(store, browserMcp, runtime);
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
  for (const agent of store.agents) {
    const isVideoProductionMember = store.teams.some(
      (team) => team.domain === "video-production" && team.members.some((member) => member.agentId === agent.id),
    );
    const canUseBrowser = !isVideoProductionMember || agent.id === "agent_ytp_research_agent";
    let dirty = false;
    if (isVideoProductionMember && !canUseBrowser) {
      const mcpServers = agent.mcpServers.filter((serverId) => serverId !== "mcp_browser");
      const skills = agent.skills.filter((skillId) => skillId !== "skill_browser");
      if (mcpServers.length !== agent.mcpServers.length) {
        agent.mcpServers = mcpServers;
        dirty = true;
      }
      if (skills.length !== agent.skills.length) {
        agent.skills = skills;
        dirty = true;
      }
    } else if (store.settings.autoConnectBrowser) {
      if (!agent.mcpServers.includes("mcp_browser")) {
        agent.mcpServers = [...agent.mcpServers, "mcp_browser"];
        dirty = true;
      }
      if (!agent.skills.includes("skill_browser")) {
        agent.skills = [...agent.skills, "skill_browser"];
        dirty = true;
      }
    }
    if (dirty) store.upsertAgent(agent);
  }
  if (store.settings.autoConnectBrowser) void browser.status().catch(() => undefined);
  browser.setSink({ emit: (event) => store.bus.emit(event) });
  removeLegacySeededWorkflows(store);
  if (!store.teamsProvisioned || store.teams.length === 0) {
    await teams.ensurePrebuiltTeams({ refreshVideoDefaults: true });
  } else {
    await teams.ensureBuiltinSkillFiles();
  }

  let cachedProviders = await providerStatuses(store.accounts).catch(() => []);
  const getProviders = async (refresh = false) => {
    if (refresh || cachedProviders.length === 0) {
      cachedProviders = await providerStatuses(store.accounts).catch(() => cachedProviders);
    }
    return cachedProviders;
  };

  const httpServer = createServer((req, res) => {
    void handleHttp(req, res, {
      store,
      runtime,
      browser,
      browserToken: browserTokenValue,
      copilotToken: copilotTokenValue,
      access,
      activeCopilotModelPulls,
      staticDir: options.staticDir,
      getProviders,
    }).catch((error) => {
      if (res.writableEnded || res.destroyed) return;
      if (error instanceof HttpPayloadTooLargeError) {
        sendJson(res, 413, { error: error.message });
        return;
      }
      sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
    });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 36 * 1024 * 1024 });
  const copilotWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  httpServer.on("upgrade", (req, socket, head) => {
    let pathname = "";
    try {
      pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (!isTrustedLocalRequest(req.headers, req.socket.remoteAddress, undefined, access.allowedHosts)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    if (access.required && !isAuthenticatedRequest(req, access.token)) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    if (pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (client) => wss.emit("connection", client, req));
      return;
    }
    if (pathname === "/api/copilot/live") {
      // isTrustedLocalRequest already enforces an exact same-origin Origin/Host match
      // (or loopback for native clients); do not require Sec-Fetch-Site because some
      // embedded Chromium clients report "none" for their same-origin WebSocket.
      copilotWss.handleUpgrade(req, socket, head, (client) => {
        const relay = new CopilotLiveRelay(client, {
          apiKey: geminiLiveApiKey(store.accounts),
          model: geminiLiveModel(),
          roboflowApiKey: roboflowApiKey(),
          roboflowModel: roboflowVisionModel(),
          visionModel: copilotVisionModel(),
          ollamaUrl: process.env.OLLAMA_URL,
          sherpaOnnxWsUrl: process.env.OPENCREW_SHERPA_ONNX_WS_URL,
          sessionToken: copilotTokenValue,
          plannerExists: (agentId) => {
            const agent = store.agent(agentId);
            return Boolean(agent && !agent.teamOnly);
          },
          planText: (agentId, prompt, signal) => runtime.runCopilotPlanner({
            agentId,
            prompt,
            instructions: COPILOT_PLANNER_INSTRUCTIONS,
            signal,
          }),
        });
        relay.attach();
      });
      return;
    }
    socket.destroy();
  });
  const clients = new Set<WebSocket>();

  const broadcast = (event: ServerEvent) => {
    const payload = JSON.stringify(event);
    for (const client of clients) {
      if (client.readyState === client.OPEN) client.send(payload);
    }
  };
  store.bus.subscribe(broadcast);

  wss.on("connection", (socket) => {
    clients.add(socket);
    socket.on("close", () => clients.delete(socket));
    socket.on("error", () => clients.delete(socket));
    socket.on("message", (raw) => {
      void (async () => {
        let envelope: RequestEnvelope;
        try {
          envelope = JSON.parse(String(raw)) as RequestEnvelope;
        } catch {
          socket.send(JSON.stringify({ requestId: "unknown", ok: false, error: "Invalid JSON" }));
          return;
        }
        const response: ResponseEnvelope = {
          requestId: envelope.requestId,
          ok: true,
          data: undefined,
        };
        try {
          response.data = await dispatch(envelope.request, { store, runtime, workflows, teams, accounts, rea, browser, startedAt, getProviders });
        } catch (error) {
          response.ok = false;
          response.error = error instanceof Error ? error.message : String(error);
        }
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(response));
      })();
    });
    // Send the initial snapshot immediately using cached provider status so UI paints in <5ms.
    void buildSnapshot({ store, runtime, startedAt, getProviders }).then((snapshot) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: "snapshot", data: snapshot } satisfies ServerEvent));
      }
    });
    void browser.status().then((status) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: "browser.status", status } satisfies ServerEvent));
        for (const tab of status.tabs) {
          const frame = browser.latestFrame(tab.id);
          if (frame) socket.send(JSON.stringify({ type: "browser.frame", frame } satisfies ServerEvent));
        }
      }
    }).catch(() => undefined);
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    httpServer.once("error", rejectListen);
    httpServer.listen(port, host, () => {
      httpServer.off("error", rejectListen);
      resolveListen();
    });
  });
  const address = httpServer.address();
  const listeningPort = typeof address === "object" && address ? address.port : port;
  if (port === 0) {
    await ensureBrowserMcp(
      store,
      browserMcpConfig({ serverUrl: `http://127.0.0.1:${listeningPort}`, token: browserTokenValue }),
      runtime,
    );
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
    port: listeningPort,
    close: async () => {
      closeAllOpenCodeAcpConnections();
      for (const controller of activeCopilotModelPulls) controller.abort();
      for (const client of clients) client.terminate();
      for (const client of copilotWss.clients) client.terminate();
      wss.close();
      copilotWss.close();
      httpServer.closeAllConnections?.();
      await Promise.all([
        new Promise<void>((resolveClose) => httpServer.close(() => resolveClose())),
        browser.stop(),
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
  startedAt: string;
  getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
}

function assertNoDirectYouTubePipelineInvocation(store: Store, agentId: string, conversationId?: string): void {
  const isVideoProductionMember = store.teams.some(
    (team) => team.domain === "video-production" && team.members.some((member) => member.agentId === agentId),
  );
  const conversation = conversationId ? store.conversation(conversationId) : undefined;
  const conversationTeam = (conversation?.teamId ? store.team(conversation.teamId) : undefined)
    ?? store.teams.find((team) => team.conversationId === conversationId);
  if (isVideoProductionMember || conversationTeam?.domain === "video-production") {
    throw new Error("YouTube specialists can only be invoked through the sequential production pipeline and its approval gates.");
  }
}

export async function dispatch(request: ClientRequest, deps: Deps): Promise<unknown> {
  const { store, runtime, workflows, teams, accounts, rea, browser, startedAt, getProviders } = deps;
  switch (request.type) {
    case "hello":
      return { version: VERSION, serverTime: now() };
    case "snapshot":
      return buildSnapshot({ store, runtime, startedAt, getProviders });
    case "agent.create": {
      const created = await runtime.createAgent(request.input);
      if (store.mcpServer("mcp_composio")?.enabled) {
        attachComposioToAllAgents(store);
      }
      return store.agent(created.id) ?? created;
    }
    case "agent.update": {
      const agent = store.agent(request.id);
      if (!agent) throw new Error("Agent not found");
      const previousName = agent.name;
      const { workSchedule, ...patch } = request.patch;
      Object.assign(agent, patch, { updatedAt: now() });
      if ("workSchedule" in request.patch) {
        if (workSchedule === null || workSchedule === undefined) delete agent.workSchedule;
        else agent.workSchedule = workSchedule;
      }
      if (typeof agent.name === "string") agent.name = agent.name.trim() || previousName;
      const member = store.member(`member_${agent.id}`);
      if (member && (request.patch.avatar || request.patch.name)) {
        if (request.patch.avatar) member.avatar = agent.avatar;
        if (request.patch.name) member.name = agent.name;
        store.upsertMember(member);
      }
      if (request.patch.name && agent.name !== previousName) {
        for (const conv of store.conversations) {
          if (conv.kind === "dm" && conv.agentIds[0] === agent.id && conv.title.trim() === previousName.trim()) {
            conv.title = agent.name;
            store.upsertConversation(conv);
          }
        }
      }
      if (request.patch.name || request.patch.instructions || request.patch.skills || request.patch.specializedTasks || request.patch.providerMode) {
        await runtime.ensureWorkspace(agent);
      }
      return store.upsertAgent(agent);
    }
    case "agent.delete": {
      const agent = store.agent(request.id);
      if (!agent) return { ok: false };
      runtime.stopAgent(agent.id);
      store.removeAgent(agent.id);
      const member = store.members.find((m) => m.id === `member_${agent.id}`);
      if (member) member.online = false;
      return { ok: true };
    }
    case "agent.start": {
      const agent = store.agent(request.id);
      if (!agent) throw new Error("Agent not found");
      agent.status = "idle";
      agent.statusMessage = undefined;
      store.upsertAgent(agent);
      void runtime.drain();
      return agent;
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
      if (store.settings.autoPruneSingleTurnChats) {
        store.pruneSingleTurnConversations(created.id);
      }
      return created;
    }
    case "conversation.update": {
      const conversation = store.conversation(request.id);
      if (!conversation) throw new Error("Conversation not found");
      Object.assign(conversation, request.patch);
      return store.upsertConversation(conversation);
    }
    case "conversation.markRead": {
      store.resetUnread(request.id);
      if (store.settings.autoPruneSingleTurnChats) {
        store.pruneSingleTurnConversations(request.id);
      }
      return { ok: true };
    }
    case "thread.create": {
      const result = await runtime.createThread(request.agentId, request.text);
      if (store.settings.autoPruneSingleTurnChats) {
        store.pruneSingleTurnConversations(result.conversation.id);
      }
      return result;
    }
    case "conversations.prune": {
      const removed = store.pruneSingleTurnConversations(request.keepConversationId);
      return { removed };
    }
    case "usage.report": {
      return buildUsageReport(store, { days: request.days, agentId: request.agentId });
    }
    case "system.resources":
      return collectSystemResources();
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
      const safeFolder = normalize(request.name).replace(/^(\.\.[/\\])+/, "").replace(/[/\\]/g, "-").trim();
      const localFolder = relativePathWithin(root, safeFolder);
      const workspaceName = basename(root);
      if (!localFolder || localFolder === "." || !workspaceName || workspaceName === "." || workspaceName === "..") {
        throw new Error("Invalid folder name");
      }
      await secureRoot(dirname(root)).mkdir(join(workspaceName, localFolder));
      return { ok: true, folder: safeFolder };
    }
    case "profile.update": {
      return store.updateProfile(request.patch);
    }
    case "billing.buyCredits": {
      return store.buyCredits(request.credits, request.label);
    }
    case "mobile.pairingCode": {
      const code = randomBytes(4).toString("hex").toUpperCase();
      const pairToken = randomBytes(16).toString("hex");
      const expiresAt = new Date(Date.now() + 60_000).toISOString();
      return { code, pairToken, expiresAt };
    }
    case "mobile.revokeDevice": {
      return store.revokeMobileDevice(request.id);
    }
    case "server.add": {
      return store.addServer({
        name: request.name.trim() || "Remote Server",
        url: request.url.trim(),
        color: request.color ?? "#3b82f6",
        local: false,
        connected: false,
      });
    }
    case "server.remove": {
      return store.removeServer(request.id);
    }
    case "message.send": {
      const teamForConv = store.teams.find((t) => t.conversationId === request.conversationId);
      const trimmed = request.text.trim();
      const huddleMatch = trimmed.match(/^\/(?:discuss|huddle)\s+([\s\S]+)$/i);
      if (teamForConv && huddleMatch) {
        const msg: Message = {
          id: id("msg"),
          conversationId: request.conversationId,
          role: "user",
          authorId: request.asUserId ?? "me",
          authorName: store.member(request.asUserId ?? "me")?.name ?? "You",
          text: request.text,
          steps: [],
          attachments: request.attachments ?? [],
          replyTo: request.replyTo,
          queued: false,
          createdAt: now(),
          reactions: {},
        };
        store.upsertMessage(msg);
        store.resetUnread(request.conversationId);
        teams.startDiscussion({
          teamId: teamForConv.id,
          problem: huddleMatch[1]!.trim(),
        });
        return msg;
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
      assertNoDirectYouTubePipelineInvocation(store, request.agentId, request.conversationId);
      return runtime.enqueueTask(request);
    case "task.cancel":
      await runtime.cancelTask(request.id);
      return { ok: true };
    case "task.retry": {
      const task = store.task(request.id);
      if (!task) throw new Error("Task not found");
      assertNoDirectYouTubePipelineInvocation(store, task.agentId, task.conversationId);
      // Keep the terminal task as history; create a distinct queued attempt instead of
      // reviving an old task that is no longer present in the runtime queue.
      return runtime.enqueueTask({
        agentId: task.agentId,
        conversationId: task.conversationId,
        title: task.title,
        prompt: task.prompt,
        freshContext: task.freshContext,
      });
    }
    case "workflow.create": {
      const workflow: Workflow = {
        id: id("wf"),
        name: request.input.name,
        description: request.input.description ?? "",
        icon: request.input.icon ?? "⚡",
        steps: request.input.steps ?? [],
        schedule: request.input.schedule,
        enabled: request.input.enabled ?? true,
        createdAt: now(),
        updatedAt: now(),
      };
      return store.upsertWorkflow(workflow);
    }
    case "workflow.update": {
      const workflow = store.workflow(request.id);
      if (!workflow) throw new Error("Workflow not found");
      const { schedule, ...patch } = request.patch;
      Object.assign(workflow, patch, { updatedAt: now() });
      if ("schedule" in request.patch) {
        if (schedule === null || schedule === undefined) delete workflow.schedule;
        else workflow.schedule = schedule;
      }
      return store.upsertWorkflow(workflow);
    }
    case "workflow.delete":
      store.removeWorkflow(request.id);
      return { ok: true };
    case "workflow.run":
      return workflows.run(request.id);
    case "workflow.approve":
      return workflows.approve(request.runId, request.approved);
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
        accountId: request.account.accountId?.trim() || existing?.accountId,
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
      const models = await modelsForProvider(provider, accounts.select(provider));
      return { provider, models };
    }
    case "providers.status": {
      const providers = await (getProviders ? getProviders(true) : providerStatuses(store.accounts));
      store.bus.emit({ type: "providers.status", providers });
      return { providers };
    }
    case "workspace.files":
      return { files: await runtime.listWorkspace(request.agentId, request.path) };
    case "workspace.read":
      return runtime.readWorkspaceFile(request.agentId, request.path);
    case "skill.upsert": {
      const existing = request.skill.id ? store.skill(request.skill.id) : undefined;
      const stamp = now();
      const skill: Skill = {
        id: existing?.id ?? id("skill"),
        name: request.skill.name,
        description: request.skill.description ?? "",
        instructions: request.skill.instructions ?? "",
        targets: request.skill.targets ?? ["agents"],
        builtin: existing?.builtin ?? false,
        category: request.skill.category ?? existing?.category,
        tags: request.skill.tags ?? existing?.tags,
        autoGenerated: request.skill.autoGenerated ?? existing?.autoGenerated,
        sourceFormat: request.skill.sourceFormat ?? existing?.sourceFormat,
        files: request.skill.files ?? existing?.files,
        learning: request.skill.learning ?? existing?.learning,
        createdAt: existing?.createdAt ?? stamp,
        updatedAt: stamp,
      };
      const saved = store.upsertSkill(skill);
      for (const agent of store.agents) {
        if (agent.skills.includes(saved.id)) {
          await runtime.ensureWorkspace(agent);
        }
      }
      return saved;
    }
    case "skill.importFile": {
      const rawName = request.name || "imported-skill.md";
      const safeName = basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90) || "imported-skill.md";
      const buf = decodeBase64Payload(request.dataBase64, MAX_SKILL_FILE_BYTES);
      if (!buf) {
        throw new Error("Skill file is invalid, empty, or exceeds 25 MB limit");
      }

      const fileId = id("sfile");
      const format = normalizeSkillFormat(safeName, request.mime);
      const mime = request.mime || contentType(safeName);
      const dataRoot = dataPaths().root;
      const skillFilesDir = resolve(join(dataRoot, "skill-files"));
      const dataFs = secureRoot(dataRoot);
      await dataFs.mkdir("skill-files");
      const storedName = `${fileId}_${safeName}`;
      const storedPath = join(skillFilesDir, storedName);
      await dataFs.writeFile(join("skill-files", storedName), buf, { exclusive: true, mode: 0o600 });

      const attachment: import("@opencrew/contracts").SkillFileAttachment = {
        id: fileId,
        name: rawName,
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

      const parsed = parseSkillFromUploadedFile({
        filename: rawName,
        mime,
        buf,
        categoryHint: request.category,
      });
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
        const dataRoot = resolve(dataPaths().root);
        const skillFilesDir = resolve(join(dataRoot, "skill-files"));
        const localPath = relativePathWithin(skillFilesDir, target.path);
        if (localPath && localPath !== ".") {
          // Unlink the supplied directory entry without following an in-tree symlink.
          await secureRoot(dataRoot).unlink(join("skill-files", localPath)).catch(() => undefined);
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
      const skill = generateSkillFromGoal(request.goal, request.targetApps ?? []);
      const draft: SkillDraft = {
        skill,
        similarSkills: findSimilarSkills(skill, store.skills).map(({ id: skillId, name, description }) => ({
          id: skillId,
          name,
          description,
        })),
      };
      // Generation is deliberately proposal-only. Saving and assigning happen only after
      // the user reviews the draft in Skill Factory or the originating workflow.
      return draft;
    }
    case "skill.learn": {
      return buildSkillLearningDraft(request, { skills: store.skills, runtime });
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
        kind: request.entry.kind ?? existing?.kind,
        taskFingerprint: request.entry.taskFingerprint ?? existing?.taskFingerprint,
        taskSignature: request.entry.taskSignature ?? existing?.taskSignature,
        taskAttachmentProfile: request.entry.taskAttachmentProfile ?? existing?.taskAttachmentProfile,
        sourceTaskId: request.entry.sourceTaskId ?? existing?.sourceTaskId,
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
      store.removeMemory(request.id);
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
    case "mcp.upsert": {
      const existing = request.server.id ? store.mcpServer(request.server.id) : undefined;
      const server: McpServer = {
        id: existing?.id ?? id("mcp"),
        name: request.server.name,
        transport: request.server.transport ?? "stdio",
        command: request.server.command,
        args: request.server.args ?? [],
        url: request.server.url,
        headers: request.server.headers,
        env: request.server.env ?? {},
        enabled: request.server.enabled ?? true,
      };
      return store.upsertMcp(server);
    }
    case "mcp.delete":
      store.removeMcp(request.id);
      return { ok: true };
    case "rea.analyze":
      assertNoDirectYouTubePipelineInvocation(store, request.agentId);
      return rea.analyze(request);
    case "keep-working":
      return runtime.keepWorking(request.messageId);
    case "browser.status":
      return browser.status();
    case "browser.tabs":
      return { tabs: await browser.listTabs() };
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
    case "browser.click":
      await browser.click(request.tabId, request.selector);
      return { ok: true };
    case "browser.clickAt":
      await browser.clickAt(request.tabId, request.x, request.y);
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
    case "browser.viewport":
      await browser.setViewport(request.tabId, request.viewport);
      return { ok: true };
    case "cli.specs":
      return {
        specs: await Promise.all(CLI_INSTALL_SPECS.map(async (spec) => ({
          ...spec,
          installed: (await detectCli(spec.binary)).installed,
        }))),
      };
    case "cli.install": {
      const spec = CLI_INSTALL_SPECS.find((s) => s.provider === request.provider);
      if (!spec) throw new Error(`No CLI installer for ${request.provider}`);
      const result = await installCli(spec, (progress) => store.bus.emit({ type: "cli.progress", progress }));
      const providers = await (getProviders ? getProviders(true) : providerStatuses(store.accounts));
      store.bus.emit({ type: "providers.status", providers });
      return result;
    }
    case "cli.installAll": {
      const results: Record<string, unknown> = {};
      for (const spec of CLI_INSTALL_SPECS) {
        results[spec.provider] = await installCli(spec, (progress) => store.bus.emit({ type: "cli.progress", progress }));
      }
      const providers = await (getProviders ? getProviders(true) : providerStatuses(store.accounts));
      store.bus.emit({ type: "providers.status", providers });
      return { results };
    }
    case "cli.provisionOpenCode": {
      const res = await provisionOpenCode({
        force: request.force,
        version: request.version,
        onProgress: (p) =>
          store.bus.emit({
            type: "cli.progress",
            progress: { provider: "opencode", phase: p.phase, message: p.message, percent: p.percent },
          }),
      });
      const providers = await (getProviders ? getProviders(true) : providerStatuses(store.accounts));
      store.bus.emit({ type: "providers.status", providers });
      return { ok: true, ...res };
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
    case "team.stageDecision":
      return teams.decideVideoStage(request.runId, request.decision, request.feedback);
    case "team.cancelRun": {
      const cancelled = teams.cancelRun(request.runId);
      if (!cancelled) throw new Error("Team run not found");
      return cancelled;
    }
    case "team.discuss":
      return teams.startDiscussion({
        teamId: request.teamId,
        problem: request.problem,
        agentIds: request.agentIds,
        mode: request.mode,
        triggerAgentId: request.triggerAgentId,
      });
    case "team.openMemberChat":
      return teams.openMemberChat(request.teamId, request.agentId);
    case "team.seedBuiltins":
      return { teams: await teams.ensurePrebuiltTeams({ resetExisting: request.resetExisting }) };
    case "team.installResource":
      return teams.installResource({
        teamId: request.teamId,
        resourceId: request.resourceId,
        agentIds: request.agentIds,
      });
    case "skill.importFromUrl": {
      const imported = await importSkillsFromUrl({
        url: request.url,
        category: request.category,
      });
      // Repository instructions are untrusted until a user reviews them in Skill Factory.
      // Legacy teamId/agentIds fields never imply assignment; equipping happens separately after review.
      const savedSkills = imported.skills.map((skill) => store.upsertSkill(skill));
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
    default:
      return { ok: false, error: "Unknown request" };
  }
}

async function buildSnapshot(deps: {
  store: Store;
  runtime: AgentRuntime;
  startedAt: string;
  getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
}): Promise<Snapshot> {
  const { store, startedAt, getProviders } = deps;
  return {
    ...store.snapshotBase(),
    server: {
      version: VERSION,
      startedAt,
      dataDir: dataPaths().root,
      platform: `${process.platform}-${process.arch}`,
      providers: await (getProviders ? getProviders(false) : providerStatuses(store.accounts)),
    },
  };
}

/** Remove only pristine first-run examples from the retired gallery, not user-edited workflows. */
export function removeLegacySeededWorkflows(store: Store): void {
  const retired: Array<{
    name: string;
    description: string;
    icon: string;
    schedule?: string;
    steps: Array<{ kind: Workflow["steps"][number]["kind"]; title: string; prompt?: string }>;
  }> = [
    {
      name: "Weekly report",
      description: "Every Friday at 16:00, sum up the week. You approve it before it is sent.",
      icon: "📊",
      schedule: "16:00",
      steps: [
        { kind: "agent", title: "Summarize last week's activity", prompt: "Summarize what this crew shipped last week from git logs and task history. Write weekly-report.md." },
        { kind: "agent", title: "Collect usage numbers", prompt: "Collect token usage and task counts per agent and append them to weekly-report.md." },
        { kind: "approval", title: "Approve weekly report before sending?" },
        { kind: "agent", title: "Send the weekly report", prompt: "Finalize weekly-report.md into a crisp executive report and publish it." },
      ],
    },
    {
      name: "Review and ship",
      description: "Implement, review, approve, then open a PR.",
      icon: "🚢",
      steps: [
        { kind: "agent", title: "Implement the change", prompt: "Implement the requested change in the workspace and run the tests." },
        { kind: "agent", title: "Review the diff", prompt: "Review the current git diff for bugs and security issues. Report findings." },
        { kind: "approval", title: "Open the pull request?" },
      ],
    },
    {
      name: "Research brief",
      description: "Research with sources, then write a brief.",
      icon: "🔎",
      steps: [
        { kind: "agent", title: "Research the topic", prompt: "Research the topic using web search. Save sources to research.md." },
        { kind: "agent", title: "Write the brief", prompt: "Write a concise sourced brief from research.md." },
      ],
    },
  ];
  for (const workflow of [...store.workflows]) {
    const signature = retired.find((item) => item.name === workflow.name);
    if (!signature || !workflow.id.startsWith("wf_")) continue;
    const unchangedSinceCreation = Math.abs(Date.parse(workflow.updatedAt) - Date.parse(workflow.createdAt)) <= 10;
    const hasRecordedRun = Boolean(workflow.lastRunAt) || store.workflowRuns.some((run) => run.workflowId === workflow.id);
    const exactStarterShape =
      workflow.description === signature.description &&
      workflow.icon === signature.icon &&
      workflow.schedule === signature.schedule &&
      workflow.enabled &&
      workflow.steps.length === signature.steps.length &&
      workflow.steps.every((step, index) => {
        const expected = signature.steps[index];
        if (!expected) return false;
        return step.kind === expected.kind &&
          step.title === expected.title &&
          step.prompt === expected.prompt &&
          step.agentId === undefined &&
          step.condition === undefined &&
          step.delayMinutes === undefined &&
          step.next === (workflow.steps[index + 1]?.id ?? null);
      });
    if (unchangedSinceCreation && !hasRecordedRun && exactStarterShape) store.removeWorkflow(workflow.id);
  }
}

// ---- HTTP -----------------------------------------------------------------

async function handleCopilotVisionPull(
  req: IncomingMessage,
  res: ServerResponse,
  deps: { copilotToken: string; activeCopilotModelPulls: Set<AbortController> },
): Promise<void> {
  res.setHeader("cache-control", "no-store");
  if (req.headers["sec-fetch-site"] !== "same-origin" || !copilotBearerTokenMatches(req.headers.authorization, deps.copilotToken)) {
    sendJson(res, 403, { error: "Local model downloads are available only to the same-origin OpenCrew app." });
    return;
  }
  if (deps.activeCopilotModelPulls.size > 0) {
    sendJson(res, 409, { error: "A local vision model download is already in progress." });
    return;
  }

  const controller = new AbortController();
  deps.activeCopilotModelPulls.add(controller);
  const abortIfDisconnected = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once("close", abortIfDisconnected);
  res.writeHead(200, {
    "content-type": "application/x-ndjson; charset=utf-8",
    "x-content-type-options": "nosniff",
  });

  try {
    for await (const progress of pullCopilotVisionModel({ signal: controller.signal })) {
      if (controller.signal.aborted || res.destroyed) return;
      res.write(`${JSON.stringify(progress)}\n`);
    }
    if (!controller.signal.aborted && !res.destroyed) res.end();
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) return;
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    res.write(`${JSON.stringify({ status: "error", error: message })}\n`);
    res.end();
  } finally {
    res.off("close", abortIfDisconnected);
    deps.activeCopilotModelPulls.delete(controller);
  }
}

function copilotBearerTokenMatches(authorization: string | undefined, expected: string): boolean {
  if (!authorization?.startsWith("Bearer ")) return false;
  const candidate = Buffer.from(authorization.slice(7), "utf8");
  const reference = Buffer.from(expected, "utf8");
  return candidate.length === reference.length && timingSafeEqual(candidate, reference);
}

function authAttemptIsLimited(access: ServerAccess, remoteAddress: string | undefined): boolean {
  const key = remoteAddress ?? "unknown";
  const nowMs = Date.now();
  let window = access.loginAttempts.get(key);
  if (!window || nowMs - window.startedAt >= 60_000) {
    window = { startedAt: nowMs, failures: 0 };
    access.loginAttempts.set(key, window);
  }
  if (access.loginAttempts.size > 1_024) {
    for (const [address, attempt] of access.loginAttempts) {
      if (nowMs - attempt.startedAt >= 60_000) access.loginAttempts.delete(address);
    }
    while (access.loginAttempts.size > 1_024) {
      const oldest = access.loginAttempts.keys().next().value;
      if (oldest === undefined) break;
      access.loginAttempts.delete(oldest);
    }
  }
  return window.failures >= 8;
}

function recordAuthFailure(access: ServerAccess, remoteAddress: string | undefined): void {
  const key = remoteAddress ?? "unknown";
  const current = access.loginAttempts.get(key) ?? { startedAt: Date.now(), failures: 0 };
  current.failures += 1;
  access.loginAttempts.set(key, current);
}

async function handleAuthRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  access: ServerAccess,
): Promise<boolean> {
  if (url.pathname === "/api/auth/status" && req.method === "GET") {
    res.setHeader("cache-control", "no-store");
    sendJson(res, 200, {
      required: access.required,
      authenticated: !access.required || isAuthenticatedRequest(req, access.token),
      sessionTtlSeconds: access.required ? AUTH_SESSION_TTL_SECONDS : 0,
    });
    return true;
  }

  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    res.setHeader("cache-control", "no-store");
    res.setHeader("set-cookie", clearAuthCookie(isSecureTransport(req, access.trustProxy)));
    sendJson(res, 200, { authenticated: false });
    return true;
  }

  if (url.pathname !== "/api/auth/login" || req.method !== "POST") return false;
  res.setHeader("cache-control", "no-store");
  if (!access.required || !access.token) {
    sendJson(res, 404, { error: "Authentication is not enabled" });
    return true;
  }
  const host = parseRequestAuthority(req.headers.host);
  const secure = isSecureTransport(req, access.trustProxy);
  const localHttpAllowed = Boolean(
    host && isLoopbackHostname(host.hostname) &&
    (isLoopbackAddress(req.socket.remoteAddress) || access.allowHttpLoopback),
  );
  if (!secure && !localHttpAllowed) {
    sendJson(res, 400, { error: "Remote authentication requires HTTPS (or a trusted TLS-terminating proxy)." });
    return true;
  }
  if (authAttemptIsLimited(access, req.socket.remoteAddress)) {
    res.setHeader("retry-after", "60");
    sendJson(res, 429, { error: "Too many sign-in attempts; try again in one minute." });
    return true;
  }
  const body = await readJsonBody(req, 4 * 1024);
  const candidate = typeof body.token === "string" ? body.token : "";
  if (!candidate || !tokenMatches(candidate, access.token)) {
    recordAuthFailure(access, req.socket.remoteAddress);
    sendJson(res, 401, { error: "Invalid access token" });
    return true;
  }
  access.loginAttempts.delete(req.socket.remoteAddress ?? "unknown");
  res.setHeader("set-cookie", authCookie(issueAuthSession(access.token), secure));
  sendJson(res, 200, { authenticated: true, expiresInSeconds: AUTH_SESSION_TTL_SECONDS });
  return true;
}

async function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  deps: {
    store: Store;
    runtime: AgentRuntime;
    browser: BrowserService;
    browserToken: string;
    copilotToken: string;
    activeCopilotModelPulls: Set<AbortController>;
    access: ServerAccess;
    staticDir?: string;
    getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
  },
): Promise<void> {
  setHttpSecurityHeaders(req, res);
  if (!isTrustedLocalRequest(req.headers, req.socket.remoteAddress, undefined, deps.access.allowedHosts)) {
    sendJson(res, 403, { error: "OpenCrew rejected this Host or Origin." });
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  if (await handleAuthRoute(req, res, url, deps.access)) return;
  if (deps.access.required && url.pathname.startsWith("/api/") && !isAuthenticatedRequest(req, deps.access.token)) {
    res.setHeader("cache-control", "no-store");
    res.setHeader("www-authenticate", 'Bearer realm="OpenCrew"');
    sendJson(res, 401, { error: "Authentication required" });
    return;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }

  if (url.pathname.startsWith("/api/browser/")) {
    await handleBrowserApi(req, res, url, deps);
    return;
  }
  if (url.pathname === "/api/copilot/status" && req.method === "GET") {
    res.setHeader("cache-control", "no-store");
    if (req.headers["sec-fetch-site"] !== "same-origin") {
      sendJson(res, 403, { error: "Live Copilot status is available only to the same-origin app." });
      return;
    }
    sendJson(res, 200, { ...copilotServerStatus(deps.store.accounts), sessionToken: deps.copilotToken });
    return;
  }
  if (url.pathname === "/api/copilot/local-model/pull" && req.method === "POST") {
    await handleCopilotVisionPull(req, res, deps);
    return;
  }
  if (url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, version: VERSION, agents: deps.store.agents.length });
    return;
  }
  if (url.pathname === "/api/snapshot") {
    const snapshot = await buildSnapshot({ store: deps.store, runtime: deps.runtime, startedAt: now(), getProviders: deps.getProviders });
    sendJson(res, 200, redactValue(snapshot));
    return;
  }
  if (url.pathname === "/api/providers") {
    sendJson(res, 200, { providers: await (deps.getProviders ? deps.getProviders(true) : providerStatuses(deps.store.accounts)) });
    return;
  }
  if (url.pathname === "/api/models") {
    const provider = (url.searchParams.get("provider") ?? deps.store.settings.defaultProvider) as Parameters<typeof modelsForProvider>[0];
    const account = deps.store.accounts.find((entry) => entry.provider === provider && (entry.apiKey || entry.accountId));
    sendJson(res, 200, { provider, models: await modelsForProvider(provider, account) });
    return;
  }
  if (url.pathname === "/api/export") {
    sendJson(res, 200, redactValue(deps.store.snapshotBase()));
    return;
  }
  if (url.pathname.startsWith("/api/skills/files/")) {
    const fileName = decodeURIComponent(url.pathname.slice("/api/skills/files/".length));
    const dataRoot = resolve(dataPaths().root);
    const skillFilesDir = resolve(join(dataRoot, "skill-files"));
    const localPath = relativePathWithin(skillFilesDir, fileName);
    if (!localPath || localPath === ".") {
      res.writeHead(403).end();
      return;
    }
    const target = join(skillFilesDir, localPath);
    try {
      const data = await secureRoot(dataRoot).readBuffer(join("skill-files", localPath), MAX_SKILL_FILE_BYTES);
      res.writeHead(200, { ...userFileResponseHeaders(target), "cache-control": "private, no-store" });
      res.end(data);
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
    res.writeHead(200, {
      "content-type": exported.mime,
      "content-disposition": `attachment; filename="${exported.filename}"`,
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
    const workspace = deps.runtime.workspaceFor(agent);
    const localPath = relativePathWithin(workspace, filePath);
    if (!localPath || localPath === ".") {
      res.writeHead(403).end();
      return;
    }
    const target = resolve(workspace, localPath);
    try {
      const parentFs = secureRoot(dirname(workspace));
      const data = await parentFs.readBuffer(join(basename(workspace), localPath));
      res.writeHead(200, { ...userFileResponseHeaders(target), "cache-control": "private, no-store" });
      res.end(data);
    } catch {
      sendJson(res, 404, { error: "File not found" });
    }
    return;
  }
  if (url.pathname === "/api/upload" && req.method === "POST") {
    const body = await readJsonBody(req, UPLOAD_JSON_BODY_LIMIT);
    const rawName = typeof body.name === "string" ? body.name : "upload.bin";
    const safeBase = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "upload.bin";
    const dataUrl = typeof body.dataBase64 === "string" ? body.dataBase64 : "";
    const buf = decodeBase64Payload(dataUrl, MAX_UPLOAD_BYTES);
    if (!buf) {
      sendJson(res, 400, { error: "Upload data is invalid, empty, or exceeds 20 MB" });
      return;
    }
    const dataRoot = resolve(dataPaths().root);
    const uploadsDir = resolve(join(dataRoot, "uploads"));
    const dataFs = secureRoot(dataRoot);
    await dataFs.mkdir("uploads");
    const fileId = id("att");
    const storedName = `${fileId}_${safeBase}`;
    const storedPath = join(uploadsDir, storedName);
    await dataFs.writeFile(join("uploads", storedName), buf, { exclusive: true, mode: 0o600 });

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
    for (const target of targetAgents) {
      const workspaceRoot = deps.runtime.workspaceFor(target);
      const uploadFolder = relativePathWithin(workspaceRoot, "uploads");
      const workspaceName = basename(workspaceRoot);
      if (!uploadFolder || uploadFolder === "." || !workspaceName || workspaceName === "." || workspaceName === "..") continue;
      const dest = join(workspaceRoot, uploadFolder, safeBase);
      try {
        const workspaceFs = secureRoot(dirname(workspaceRoot));
        const destRelative = join(workspaceName, uploadFolder, safeBase);
        await workspaceFs.mkdir(join(workspaceName, uploadFolder));
        await workspaceFs.writeFile(destRelative, buf, { exclusive: true, mode: 0o600 });
        if (!workspacePath) workspacePath = dest;
      } catch {
        // A same-name upload already exists or the workspace is not writable; retain the global upload.
      }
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
    const dataRoot = resolve(dataPaths().root);
    const uploadsDir = resolve(join(dataRoot, "uploads"));
    const localPath = relativePathWithin(uploadsDir, name);
    if (!localPath || localPath === ".") {
      res.writeHead(403).end();
      return;
    }
    const target = join(uploadsDir, localPath);
    try {
      const data = await secureRoot(dataRoot).readBuffer(join("uploads", localPath), MAX_UPLOAD_BYTES);
      res.writeHead(200, { ...userFileResponseHeaders(target), "cache-control": "private, no-store" });
      res.end(data);
    } catch {
      sendJson(res, 404, { error: "Upload not found" });
    }
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  // Static web app (built preview). openat2 performs each read beneath the bundle root.
  if (deps.staticDir) {
    const staticRoot = resolve(deps.staticDir);
    const staticFs = secureRoot(staticRoot);
    const safePath = normalize(url.pathname);
    const requestedLocal = safePath === "/" ? "index.html" : safePath.replace(/^[/\\]+/, "");
    const localPath = relativePathWithin(staticRoot, requestedLocal);
    if (localPath && localPath !== ".") {
      try {
        const data = await staticFs.readBuffer(localPath);
        const filePath = join(staticRoot, localPath);
        const isHashedAsset = safePath.startsWith("/assets/") || safePath.startsWith("assets/");
        res.writeHead(200, {
          "content-type": contentType(filePath),
          "cache-control": isHashedAsset ? "public, max-age=31536000, immutable" : "no-cache, must-revalidate",
        });
        res.end(data);
        return;
      } catch {
        // Fall through to the SPA entry point for client-side routes.
      }
    }
    try {
      const data = await staticFs.readBuffer("index.html");
      res.writeHead(200, { "content-type": "text/html", "cache-control": "no-cache, must-revalidate" });
      res.end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
    return;
  }
  sendJson(res, 200, { name: "OpenCrew server", version: VERSION, ws: "/ws", api: "/api/snapshot" });
}

async function handleBrowserApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: { browser: BrowserService; browserToken: string },
): Promise<void> {
  if (req.headers.authorization !== `Bearer ${deps.browserToken}`) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }
  const body = req.method === "POST" ? await readJsonBody(req) : {};
  const route = url.pathname.slice("/api/browser/".length);
  const tabId = String(body.tabId ?? "");
  switch (route) {
    case "status":
      return sendJson(res, 200, await deps.browser.status());
    case "tabs":
      return sendJson(res, 200, { tabs: await deps.browser.listTabs() });
    case "open": {
      const tab = await deps.browser.createTab({
        url: typeof body.url === "string" ? body.url : undefined,
        agentId: typeof body.agentId === "string" ? body.agentId : undefined,
        viewport: body.viewport as { width: number; height: number } | undefined,
      });
      return sendJson(res, 200, { tab });
    }
    case "close":
      await deps.browser.closeTab(tabId);
      return sendJson(res, 200, { ok: true });
    case "navigate":
      return sendJson(res, 200, { tab: await deps.browser.navigate(tabId, String(body.url ?? "")) });
    case "reload":
      return sendJson(res, 200, { tab: await deps.browser.reload(tabId) });
    case "back":
      return sendJson(res, 200, { tab: await deps.browser.goBack(tabId) });
    case "forward":
      return sendJson(res, 200, { tab: await deps.browser.goForward(tabId) });
    case "screenshot":
      return sendJson(res, 200, await deps.browser.screenshot(tabId, { fullPage: Boolean(body.fullPage) }));
    case "evaluate":
      return sendJson(res, 200, await deps.browser.evaluate(tabId, String(body.expression ?? "")));
    case "click":
      await deps.browser.click(tabId, String(body.selector ?? ""));
      return sendJson(res, 200, { ok: true });
    case "clickAt":
      await deps.browser.clickAt(tabId, Number(body.x ?? 0), Number(body.y ?? 0));
      return sendJson(res, 200, { ok: true });
    case "wheel":
      await deps.browser.wheel(tabId, Number(body.x ?? 0), Number(body.y ?? 0), Number(body.deltaX ?? 0), Number(body.deltaY ?? 0));
      return sendJson(res, 200, { ok: true });
    case "key":
      await deps.browser.pressKey(tabId, String(body.key ?? ""), typeof body.text === "string" ? body.text : undefined);
      return sendJson(res, 200, { ok: true });
    case "type":
      await deps.browser.type(tabId, String(body.selector ?? ""), String(body.text ?? ""), {
        submit: Boolean(body.submit),
        clear: body.clear !== false,
      });
      return sendJson(res, 200, { ok: true });
    case "waitFor":
      await deps.browser.waitFor(tabId, String(body.selector ?? ""), body.timeoutMs as number | undefined);
      return sendJson(res, 200, { ok: true });
    case "content":
      return sendJson(res, 200, await deps.browser.getContent(tabId));
    case "console":
      return sendJson(res, 200, { entries: await deps.browser.consoleEntries(tabId, body.limit as number | undefined) });
    case "network":
      return sendJson(res, 200, { entries: await deps.browser.networkEntries(tabId, body.limit as number | undefined) });
    case "humanControl":
      return sendJson(res, 200, { tab: await deps.browser.setHumanControlled(tabId, Boolean(body.humanControlled)) });
    case "viewport":
      await deps.browser.setViewport(tabId, body.viewport as { width: number; height: number });
      return sendJson(res, 200, { ok: true });
    default:
      return sendJson(res, 404, { error: `Unknown browser route: ${route}` });
  }
}

export function decodeBase64Payload(value: string, maxBytes: number): Buffer | null {
  const comma = value.indexOf(",");
  const encoded = comma >= 0 ? value.slice(comma + 1) : value;
  const maxEncodedChars = Math.ceil(maxBytes / 3) * 4;
  if (!encoded || encoded.length > maxEncodedChars || encoded.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return null;
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length === 0 || decoded.length > maxBytes || decoded.toString("base64") !== encoded) return null;
  return decoded;
}

export function readJsonBody(
  req: IncomingMessage,
  maxBytes = DEFAULT_JSON_BODY_LIMIT,
): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let exceeded = false;

    req.on("data", (chunk: Buffer | string) => {
      if (exceeded) return;
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += data.length;
      if (received > maxBytes) {
        exceeded = true;
        chunks.length = 0;
        rejectBody(new HttpPayloadTooLargeError());
        return;
      }
      chunks.push(data);
    });
    req.once("end", () => {
      if (exceeded) return;
      if (chunks.length === 0) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>);
      } catch {
        resolveBody({});
      }
    });
    req.once("error", rejectBody);
    req.once("aborted", () => rejectBody(new Error("Request body was interrupted")));
  });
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
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN ||
    existing.env.OPENCREW_BROWSER_URL !== server.env.OPENCREW_BROWSER_URL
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

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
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

const ACTIVE_FILE_EXTENSIONS = new Set([
  ".cjs", ".htm", ".html", ".js", ".mjs", ".svgz", ".xht", ".xhtml", ".xsl", ".xslt",
]);

export function userFileResponseHeaders(path: string): Record<string, string> {
  const ext = extname(path).toLowerCase();
  if (ext === ".svg") {
    return {
      "content-type": "image/svg+xml",
      "content-security-policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    };
  }
  if (!ACTIVE_FILE_EXTENSIONS.has(ext)) return { "content-type": contentType(path) };
  const filename = basename(path).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "download";
  return {
    "content-type": "application/octet-stream",
    "content-disposition": `attachment; filename="${filename}"`,
  };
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