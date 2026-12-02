import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import type {
  Agent,
  AppSettings,
  ClientRequest,
  Conversation,
  McpServer,
  ProviderAccount,
  RequestEnvelope,
  ResponseEnvelope,
  ServerEvent,
  Skill,
  Snapshot,
  Workflow,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS, PROVIDERS } from "@opencrew/contracts";
import {
  AccountPool,
  AgentRuntime,
  CLI_INSTALL_SPECS,
  findInstalledCli,
  ReaIntegration,
  installCli,
  Store,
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
  accounts: AccountPool;
  rea: ReaIntegration;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(options: { port?: number; host?: string; staticDir?: string } = {}): Promise<OpenCrewServer> {
  const store = new Store();
  await store.ready;
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const workflows = new WorkflowEngine(store, runtime);
  const accounts = new AccountPool(store);
  const rea = new ReaIntegration(store, runtime);

  accounts.ensureDefaultAccounts();
  rea.ensureMcpServer();
  if (store.workflows.length === 0) seedWorkflows(store);

  const startedAt = now();
  const port = options.port ?? store.settings.serverPort ?? DEFAULT_SETTINGS.serverPort;
  const host = options.host ?? "0.0.0.0";

  const httpServer = createServer((req, res) => {
    void handleHttp(req, res, { store, runtime, staticDir: options.staticDir }).catch((error) => {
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
          response.data = await dispatch(envelope.request, { store, runtime, workflows, accounts, rea, startedAt });
        } catch (error) {
          response.ok = false;
          response.error = error instanceof Error ? error.message : String(error);
        }
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(response));
      })();
    });
    // Send the initial snapshot so a new client paints immediately.
    void buildSnapshot({ store, runtime, startedAt }).then((snapshot) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: "snapshot", data: snapshot } satisfies ServerEvent));
      }
    });
  });

  await new Promise<void>((resolveListen) => httpServer.listen(port, host, resolveListen));
  workflows.startScheduler();

  return {
    store,
    runtime,
    workflows,
    accounts,
    rea,
    port,
    close: async () => {
      for (const client of clients) client.terminate();
      await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()));
      await store.persist();
    },
  };
}

interface Deps {
  store: Store;
  runtime: AgentRuntime;
  workflows: WorkflowEngine;
  accounts: AccountPool;
  rea: ReaIntegration;
  startedAt: string;
}

export async function dispatch(request: ClientRequest, deps: Deps): Promise<unknown> {
  const { store, runtime, workflows, accounts, rea, startedAt } = deps;
  switch (request.type) {
    case "hello":
      return { version: VERSION, serverTime: now() };
    case "snapshot":
      return buildSnapshot({ store, runtime, startedAt });
    case "agent.create":
      return runtime.createAgent(request.input);
    case "agent.update": {
      const agent = store.agent(request.id);
      if (!agent) throw new Error("Agent not found");
      Object.assign(agent, request.patch, { updatedAt: now() });
      if (request.patch.name || request.patch.instructions || request.patch.skills) {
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
      return store.upsertConversation(conversation);
    }
    case "conversation.update": {
      const conversation = store.conversation(request.id);
      if (!conversation) throw new Error("Conversation not found");
      Object.assign(conversation, request.patch);
      return store.upsertConversation(conversation);
    }
    case "message.send":
      return runtime.sendMessage(request);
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
    case "providers.status":
      return { providers: await providerStatuses() };
    case "workspace.files":
      return { files: await runtime.listWorkspace(request.agentId, request.path) };
    case "workspace.read":
      return runtime.readWorkspaceFile(request.agentId, request.path);
    case "skill.upsert": {
      const existing = request.skill.id ? store.skill(request.skill.id) : undefined;
      const skill: Skill = {
        id: existing?.id ?? id("skill"),
        name: request.skill.name,
        description: request.skill.description ?? "",
        instructions: request.skill.instructions ?? "",
        targets: request.skill.targets ?? ["agents"],
        builtin: existing?.builtin ?? false,
      };
      return store.upsertSkill(skill);
    }
    case "skill.delete":
      store.removeSkill(request.id);
      return { ok: true };
    case "mcp.upsert": {
      const existing = request.server.id ? store.mcpServer(request.server.id) : undefined;
      const server: McpServer = {
        id: existing?.id ?? id("mcp"),
        name: request.server.name,
        transport: request.server.transport ?? "stdio",
        command: request.server.command,
        args: request.server.args ?? [],
        url: request.server.url,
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
      const providers = await providerStatuses();
      store.bus.emit({ type: "providers.status", providers });
      return result;
    }
    case "cli.installAll": {
      const results: Record<string, unknown> = {};
      for (const spec of CLI_INSTALL_SPECS) {
        results[spec.provider] = await installCli(spec, (progress) => store.bus.emit({ type: "cli.progress", progress }));
      }
      const providers = await providerStatuses();
      store.bus.emit({ type: "providers.status", providers });
      return { results };
    }
    default:
      return { ok: false, error: "Unknown request" };
  }
}

async function buildSnapshot(deps: { store: Store; runtime: AgentRuntime; startedAt: string }): Promise<Snapshot> {
  const { store, runtime, startedAt } = deps;
  return {
    ...store.snapshotBase(),
    server: {
      version: VERSION,
      startedAt,
      dataDir: dataPaths().root,
      platform: `${process.platform}-${process.arch}`,
      providers: await providerStatuses(),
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
  deps: { store: Store; runtime: AgentRuntime; staticDir?: string },
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }

  if (url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, version: VERSION, agents: deps.store.agents.length });
    return;
  }
  if (url.pathname === "/api/snapshot") {
    const snapshot = await buildSnapshot({ store: deps.store, runtime: deps.runtime, startedAt: now() });
    sendJson(res, 200, redactValue(snapshot));
    return;
  }
  if (url.pathname === "/api/providers") {
    sendJson(res, 200, { providers: await providerStatuses() });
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
      res.writeHead(200, { "content-type": contentType(filePath) });
      res.end(data);
      return;
    } catch {
      try {
        const data = await readFile(join(deps.staticDir, "index.html"));
        res.writeHead(200, { "content-type": "text/html" });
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
      ".ico": "image/x-icon",
      ".woff2": "font/woff2",
      ".map": "application/json",
    }[ext] ?? "application/octet-stream"
  );
}

export { buildSnapshot };