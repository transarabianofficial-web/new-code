import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { basename, extname, join, normalize, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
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
  Snapshot,
  Workflow,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS, PROVIDERS, TEAM_CATEGORIES } from "@opencrew/contracts";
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
  DATA_ROLE_DEFINITIONS,
  DESIGN_ROLE_DEFINITIONS,
  ENGINEERING_GITHUB_SKILL_SOURCES,
  ENGINEERING_ROLE_DEFINITIONS,
  filterOnlineCatalog,
  findInstalledCli,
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
  workflowFromTemplate,
  id,
  now,
} from "@opencrew/core";

const VERSION = "0.1.0";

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
  const startedAt = now();
  const port = options.port ?? store.settings.serverPort ?? DEFAULT_SETTINGS.serverPort;
  const host = options.host ?? "0.0.0.0";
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
  browser.setSink({ emit: (event) => store.bus.emit(event) });
  if (store.workflows.length === 0) seedWorkflows(store);
  if (!store.teamsProvisioned || store.teams.length === 0) {
    await teams.ensurePrebuiltTeams();
  } else {
    await teams.ensureBuiltinSkillFiles();
  }

  let cachedProviders = await providerStatuses().catch(() => []);
  const getProviders = async (refresh = false) => {
    if (refresh || cachedProviders.length === 0) {
      cachedProviders = await providerStatuses().catch(() => cachedProviders);
    }
    return cachedProviders;
  };

  const httpServer = createServer((req, res) => {
    void handleHttp(req, res, { store, runtime, browser, browserToken: browserTokenValue, staticDir: options.staticDir, getProviders }).catch((error) => {
      sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
    });
  });

  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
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

  await new Promise<void>((resolveListen) => httpServer.listen(port, host, resolveListen));
  workflows.startScheduler();

  return {
    store,
    runtime,
    workflows,
    teams,
    accounts,
    rea,
    browser,
    port,
    close: async () => {
      closeAllOpenCodeAcpConnections();
      for (const client of clients) client.terminate();
      wss.close();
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
      Object.assign(agent, request.patch, { updatedAt: now() });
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
      if (!safeFolder) throw new Error("Invalid folder name");
      await mkdir(join(root, safeFolder), { recursive: true });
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
      return runtime.enqueueTask(request);
    case "task.cancel":
      await runtime.cancelTask(request.id);
      return { ok: true };
    case "task.retry": {
      const task = store.task(request.id);
      if (!task) throw new Error("Task not found");
      task.status = "queued";
      task.error = undefined;
      task.continuations = 0;
      task.noProgressTurns = 0;
      store.upsertTask(task);
      await runtime.enqueueTask({
        agentId: task.agentId,
        conversationId: task.conversationId,
        title: task.title,
        prompt: task.prompt,
      });
      return task;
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
      Object.assign(workflow, request.patch, { updatedAt: now() });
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
      const models = await modelsForProvider(provider);
      return { provider, models };
    }
    case "providers.status": {
      const providers = await (getProviders ? getProviders(true) : providerStatuses());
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
      const base64Part = request.dataBase64.includes(",") ? request.dataBase64.split(",")[1]! : request.dataBase64;
      const buf = Buffer.from(base64Part, "base64");
      if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
        throw new Error("Skill file empty or exceeds 25 MB limit");
      }

      const fileId = id("sfile");
      const format = normalizeSkillFormat(safeName, request.mime);
      const mime = request.mime || contentType(safeName);
      const skillFilesDir = join(dataPaths().root, "skill-files");
      await mkdir(skillFilesDir, { recursive: true });
      const storedName = `${fileId}_${safeName}`;
      const storedPath = join(skillFilesDir, storedName);
      await writeFile(storedPath, buf);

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
        await unlink(target.path).catch(() => undefined);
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
      const res = await provisionOpenCode({
        force: request.force,
        version: request.version,
        onProgress: (p) =>
          store.bus.emit({
            type: "cli.progress",
            progress: { provider: "opencode", phase: p.phase, message: p.message, percent: p.percent },
          }),
      });
      const providers = await (getProviders ? getProviders(true) : providerStatuses());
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
    browser: BrowserService;
    browserToken: string;
    staticDir?: string;
    getProviders?: (refresh?: boolean) => Promise<Awaited<ReturnType<typeof providerStatuses>>>;
  },
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type,authorization");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }

  if (url.pathname.startsWith("/api/browser/")) {
    await handleBrowserApi(req, res, url, deps);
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
    const target = resolve(skillFilesDir, fileName);
    if (!target.startsWith(skillFilesDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const data = await readFile(target);
      res.writeHead(200, { "content-type": contentType(target), "cache-control": "private, max-age=3600" });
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
    const root = deps.runtime.workspaceFor(agent);
    const resolved = resolve(root, filePath);
    if (resolved !== root && !resolved.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const info = await stat(resolved);
      if (!info.isFile()) {
        sendJson(res, 404, { error: "Not a file" });
        return;
      }
      const data = await readFile(resolved);
      res.writeHead(200, { "content-type": contentType(resolved), "cache-control": "private, max-age=60" });
      res.end(data);
    } catch {
      sendJson(res, 404, { error: "File not found" });
    }
    return;
  }
  if (url.pathname === "/api/upload" && req.method === "POST") {
    const body = await readJsonBody(req);
    const rawName = typeof body.name === "string" ? body.name : "upload.bin";
    const safeBase = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "upload.bin";
    const dataUrl = typeof body.dataBase64 === "string" ? body.dataBase64 : "";
    const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1]! : dataUrl;
    const buf = Buffer.from(base64Part, "base64");
    if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
      sendJson(res, 400, { error: "Upload missing or exceeds 20 MB" });
      return;
    }
    const uploadsDir = join(dataPaths().root, "uploads");
    await mkdir(uploadsDir, { recursive: true });
    const fileId = id("att");
    const storedName = `${fileId}_${safeBase}`;
    const storedPath = join(uploadsDir, storedName);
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
    for (const target of targetAgents) {
      const wsUploads = join(deps.runtime.workspaceFor(target), "uploads");
      await mkdir(wsUploads, { recursive: true });
      const dest = join(wsUploads, safeBase);
      await writeFile(dest, buf);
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
    const target = resolve(uploadsDir, name);
    if (!target.startsWith(uploadsDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const data = await readFile(target);
      res.writeHead(200, { "content-type": contentType(target), "cache-control": "public, max-age=86400" });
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

  // Static web app (built preview).
  if (deps.staticDir) {
    const safePath = normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
    let filePath = join(deps.staticDir, safePath === "/" ? "index.html" : safePath);
    if (!filePath.startsWith(resolve(deps.staticDir))) {
      res.writeHead(403).end();
      return;
    }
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
      try {
        const data = await readFile(join(deps.staticDir, "index.html"));
        res.writeHead(200, { "content-type": "text/html", "cache-control": "no-cache, must-revalidate" });
        res.end(data);
        return;
      } catch {
        res.writeHead(404).end("Not found");
        return;
      }
    }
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

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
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
    existing.env.OPENCREW_BROWSER_TOKEN !== server.env.OPENCREW_BROWSER_TOKEN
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