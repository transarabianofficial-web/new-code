import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import type { Agent, Conversation, Message } from "@opencrew/contracts";
import { signEnterpriseToken } from "../src/security-identity";
import { dataPaths } from "../src/paths";
import { now } from "../src/util";
import { dispatch, startServer } from "../../../apps/server/src/server";

type Packet = Record<string, any>;

function observe(ws: WebSocket) {
  const packets: Packet[] = [];
  const listeners = new Set<{ predicate: (packet: Packet) => boolean; resolve: (packet: Packet) => void }>();
  ws.on("message", (raw) => {
    let packet: Packet;
    try { packet = JSON.parse(String(raw)) as Packet; } catch { return; }
    packets.push(packet);
    for (const listener of listeners) {
      if (listener.predicate(packet)) {
        listeners.delete(listener);
        listener.resolve(packet);
      }
    }
  });
  return {
    packets,
    waitFor(predicate: (packet: Packet) => boolean, timeoutMs = 10_000): Promise<Packet> {
      const existing = packets.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const listener = { predicate, resolve };
        listeners.add(listener);
        const timeout = setTimeout(() => {
          listeners.delete(listener);
          reject(new Error("Timed out waiting for WebSocket packet"));
        }, timeoutMs);
        const originalResolve = listener.resolve;
        listener.resolve = (packet) => { clearTimeout(timeout); originalResolve(packet); };
      });
    },
  };
}

async function connect(url: string, token: string) {
  const ws = new WebSocket(url, {
    origin: url.replace(/^ws:/, "http:").replace(/^wss:/, "https:").replace(/\/ws$/, ""),
    headers: { authorization: `Bearer ${token}` },
  });
  const stream = observe(ws);
  await new Promise<void>((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  return { ws, stream };
}

function makeAgent(id: string): Agent {
  const stamp = now();
  return {
    id,
    name: `Agent ${id}`,
    role: "Security review test agent",
    avatar: "🤖",
    color: "#345678",
    provider: "openrouter",
    model: "deepseek/deepseek-r1:free",
    providerMode: "any",
    instructions: "",
    workspacePath: join(dataPaths().workspacesRoot, id),
    instructionFile: "AGENTS.md",
    extraArgs: [],
    env: {},
    fallback: null,
    skills: ["skill_code_review"],
    mcpServers: ["mcp_browser"],
    autoApprove: false,
    status: "idle",
    pinned: false,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

function makeConversation(id: string, agentId: string): Conversation {
  return {
    id,
    kind: "dm",
    title: id,
    agentIds: [agentId],
    memberIds: [],
    pinned: false,
    archived: false,
    unread: 0,
    createdAt: now(),
    sortIndex: 0,
  };
}

function makeMessage(id: string, conversationId: string): Message {
  return {
    id,
    conversationId,
    role: "agent",
    authorId: "agent",
    authorName: "Agent",
    text: `private ${id}`,
    steps: [],
    attachments: [],
    queued: false,
    createdAt: now(),
    reactions: {},
  };
}

function request(ws: WebSocket, stream: ReturnType<typeof observe>, type: string, fields: Record<string, unknown> = {}) {
  const requestId = `authz-${type}-${Math.random().toString(36).slice(2)}`;
  ws.send(JSON.stringify({ requestId, request: { type, ...fields } }));
  return stream.waitFor((packet) => packet.requestId === requestId);
}

test("non-loopback server binding fails closed without the preview password file", async () => {
  const oldPassword = process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  try {
    await assert.rejects(startServer({ port: 0, host: "0.0.0.0" }), /Non-loopback binding requires OPENCREW_PREVIEW_PASSWORD_FILE/);
  } finally {
    if (oldPassword === undefined) delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
    else process.env.OPENCREW_PREVIEW_PASSWORD_FILE = oldPassword;
  }
});

test("WebSocket JWT authorization scopes agent snapshots/events and enforces role permissions", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-ws-authz-"));
  const oldDir = process.env.OPENCREW_DATA_DIR;
  const oldPassword = process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  const oldRoot = dataPaths().root;
  process.env.OPENCREW_DATA_DIR = dir;
  delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  dataPaths(dir);
  const server = await startServer({ port: 0, host: "127.0.0.1" });
  let agentSocket: WebSocket | undefined;
  let viewerSocket: WebSocket | undefined;
  let developerSocket: WebSocket | undefined;
  let operatorSocket: WebSocket | undefined;
  let localSocket: WebSocket | undefined;
  try {
    const scopedAgentId = "agent-ws-scope-a";
    const otherAgentId = "agent-ws-scope-b";
    const scopedAgent = makeAgent(scopedAgentId);
    const otherAgent = makeAgent(otherAgentId);
    server.store.upsertAgent(scopedAgent);
    server.store.upsertAgent(otherAgent);
    const scopedConversation = makeConversation("conv-ws-scope-a", scopedAgentId);
    const otherConversation = makeConversation("conv-ws-scope-b", otherAgentId);
    server.store.upsertConversation(scopedConversation);
    server.store.upsertConversation(otherConversation);
    server.store.upsertMessage(makeMessage("msg-ws-scope-a", scopedConversation.id));
    server.store.upsertMessage(makeMessage("msg-ws-scope-b", otherConversation.id));

    const signingKey = "enterprise-ws-signing-key-for-tests-32-bytes";
    const issuer = "https://issuer.example";
    const audience = "opencrew-ws-test";
    server.store.updateSecurityConfig({
      enterpriseAuth: {
        ...server.store.securityConfig.enterpriseAuth,
        enabled: true,
        jwtSecret: signingKey,
        oidcIssuerUrl: issuer,
        oidcAudience: audience,
      },
    });
    const scopedToken = signEnterpriseToken({ sub: "scoped-agent", role: "admin", agentId: scopedAgentId, iss: issuer, aud: audience }, signingKey);
    const viewerToken = signEnterpriseToken({ sub: "viewer-user", role: "viewer", iss: issuer, aud: audience }, signingKey);
    const developerToken = signEnterpriseToken({ sub: "developer-user", role: "developer", iss: issuer, aud: audience }, signingKey);
    const operatorToken = signEnterpriseToken({ sub: "operator-user", role: "operator", iss: issuer, aud: audience }, signingKey);
    const origin = `http://127.0.0.1:${server.port}`;
    const wsUrl = `ws://127.0.0.1:${server.port}/ws`;

    const scoped = await connect(wsUrl, scopedToken);
    agentSocket = scoped.ws;
    const initial = await scoped.stream.waitFor((packet) => packet.type === "snapshot");
    const snapshot = initial.data as { agents: Agent[]; conversations: Conversation[]; messages: Message[]; accounts: unknown[]; mcpServers: unknown[] };
    assert.deepEqual(snapshot.agents.map((agent) => agent.id), [scopedAgentId]);
    assert.deepEqual(snapshot.conversations.map((conversation) => conversation.id), [scopedConversation.id]);
    assert.deepEqual(snapshot.messages.map((message) => message.id), ["msg-ws-scope-a"]);
    assert.deepEqual(snapshot.accounts, []);
    assert.deepEqual(snapshot.mcpServers, []);

    const scopedSnapshot = await request(scoped.ws, scoped.stream, "snapshot");
    assert.deepEqual((scopedSnapshot.data as { agents: Agent[] }).agents.map((agent) => agent.id), [scopedAgentId]);
    const deniedMcp = await request(scoped.ws, scoped.stream, "mcp.upsert", { server: { name: "forbidden" } });
    assert.equal(deniedMcp.ok, false);
    assert.match(String(deniedMcp.error), /lacks "mcp:manage"/);
    const deniedVm = await request(scoped.ws, scoped.stream, "vm.get", { agentId: otherAgentId });
    assert.equal(deniedVm.ok, false);
    assert.match(String(deniedVm.error), /scoped to another agent/);
    const deniedAgentMutation = await request(scoped.ws, scoped.stream, "agent.stop", { id: scopedAgentId });
    assert.equal(deniedAgentMutation.ok, false);
    assert.match(String(deniedAgentMutation.error), /not available to agent-scoped credentials/);

    const receivedAgentIds: string[] = [];
    const eventListener = (raw: WebSocket.RawData) => {
      try {
        const packet = JSON.parse(String(raw)) as Packet;
        if (packet.type === "agent.upsert") receivedAgentIds.push(packet.agent.id);
      } catch { /* Ignore unrelated frames. */ }
    };
    scoped.ws.on("message", eventListener);
    server.store.bus.emit({ type: "agent.upsert", agent: server.store.publicAgent(otherAgent) });
    server.store.bus.emit({ type: "agent.upsert", agent: server.store.publicAgent(scopedAgent) });
    await new Promise((resolve) => setTimeout(resolve, 100));
    scoped.ws.off("message", eventListener);
    assert.deepEqual(receivedAgentIds, [scopedAgentId]);

    const viewer = await connect(wsUrl, viewerToken);
    viewerSocket = viewer.ws;
    const viewerInitial = await viewer.stream.waitFor((packet) => packet.type === "snapshot");
    const viewerSnapshot = viewerInitial.data as {
      agents: Agent[];
      securityConfig?: unknown;
      accounts: unknown[];
      mcpServers: unknown[];
      approvals?: unknown[];
    };
    assert.equal(viewerSnapshot.securityConfig, undefined);
    assert.deepEqual(viewerSnapshot.accounts, []);
    assert.deepEqual(viewerSnapshot.mcpServers, []);
    assert.deepEqual(viewerSnapshot.approvals, []);
    const visibleAgent = viewerSnapshot.agents.find((agent) => agent.id === otherAgentId)!;
    assert.equal(visibleAgent.instructions, "");
    assert.equal(visibleAgent.workspacePath, "");
    assert.deepEqual(visibleAgent.env, {});
    assert.deepEqual(visibleAgent.skills, []);
    assert.deepEqual(visibleAgent.mcpServers, []);
    assert.equal(visibleAgent.vm, undefined);
    assert.equal(visibleAgent.acpCommand, undefined);
    assert.equal(visibleAgent.statusMessage, undefined);

    const viewerEventPackets: Packet[] = [];
    const viewerEventListener = (raw: WebSocket.RawData) => {
      try { viewerEventPackets.push(JSON.parse(String(raw)) as Packet); } catch { /* Ignore unrelated frames. */ }
    };
    viewer.ws.on("message", viewerEventListener);
    const providerResponse = await dispatch(
      { type: "providers.status" },
      {
        store: server.store,
        runtime: server.runtime,
        workflows: server.workflows,
        teams: server.teams,
        accounts: server.accounts,
        rea: server.rea,
        browser: server.browser,
        startedAt: now(),
        getProviders: async () => [{
          provider: "openrouter",
          installed: true,
          version: "test-version",
          binaryPath: "/private/provider/bin",
          detail: "private provider diagnostic",
        }],
        principal: { kind: "enterprise", subject: "viewer-user", role: "viewer" },
      },
    ) as { providers: Array<Record<string, unknown>> };
    assert.deepEqual(providerResponse.providers, [{ provider: "openrouter", installed: true, version: "test-version" }]);

    const privateAgent = {
      ...server.store.publicAgent(otherAgent),
      instructions: "private system instructions",
      workspacePath: "/private/workspaces/other",
      extraArgs: ["--secret=provider-arg"],
      acpCommand: "/private/provider/bridge",
      acpArgs: ["--credential", "private-value"],
      env: { API_TOKEN: "private-token" },
      vm: { vmId: "private-vm-id" },
      statusMessage: "private provider error detail",
    } as Agent;
    server.store.bus.emit({ type: "agent.upsert", agent: privateAgent });
    server.store.bus.emit({ type: "providers.status", providers: [{ provider: "openrouter", installed: true, binaryPath: "/private/provider/bin", detail: "private provider diagnostic" }] });
    server.store.bus.emit({ type: "token.live", monitor: {} as any });
    server.store.bus.emit({ type: "skill.neuralUpdated", summary: {} as any });
    await new Promise((resolve) => setTimeout(resolve, 100));
    viewer.ws.off("message", viewerEventListener);
    const publicAgentEvent = viewerEventPackets.find((packet) => packet.type === "agent.upsert")?.agent as Agent | undefined;
    assert.ok(publicAgentEvent);
    assert.equal(publicAgentEvent.instructions, "");
    assert.equal(publicAgentEvent.workspacePath, "");
    assert.deepEqual(publicAgentEvent.env, {});
    assert.deepEqual(publicAgentEvent.extraArgs, []);
    assert.equal(publicAgentEvent.acpCommand, undefined);
    assert.equal(publicAgentEvent.vm, undefined);
    assert.equal(publicAgentEvent.statusMessage, undefined);
    const providerEvent = viewerEventPackets.find((packet) => packet.type === "providers.status");
    assert.ok(providerEvent);
    assert.equal(providerEvent.providers[0].binaryPath, undefined);
    assert.equal(providerEvent.providers[0].detail, undefined);
    assert.equal(viewerEventPackets.some((packet) => packet.type === "token.live" || packet.type === "skill.neuralUpdated"), false);

    for (const type of ["usage.report", "token.monitor", "skill.neuralStats"]) {
      const deniedRead = await request(viewer.ws, viewer.stream, type);
      assert.equal(deniedRead.ok, false, `${type} should not expose global operational telemetry to a viewer`);
      assert.match(String(deniedRead.error), /lacks "agents:write"/);
    }
    const viewerWrite = await request(viewer.ws, viewer.stream, "agent.create", { input: { name: "forbidden" } });
    assert.equal(viewerWrite.ok, false);
    assert.match(String(viewerWrite.error), /lacks "agents:write"/);

    const workflowSecret = "ocwh_private-workflow-hook-secret";
    server.store.addServer({
      name: "Credentialed remote server",
      url: "https://operator:private-password@remote.example/path?api_token=private-token",
      color: "#123456",
      local: false,
      connected: false,
    });
    const operator = await connect(wsUrl, operatorToken);
    operatorSocket = operator.ws;
    const operatorInitial = await operator.stream.waitFor((packet) => packet.type === "snapshot");
    const operatorSnapshot = operatorInitial.data as { servers: Array<Record<string, unknown>> };
    const assertNoServerCredentials = (servers: Array<Record<string, unknown>>) => {
      const wire = JSON.stringify(servers);
      for (const secret of ["operator", "private-password", "private-token", "second-password", "another-token"]) {
        assert.equal(wire.includes(secret), false, `server connection projection leaked ${secret}`);
      }
      const credentialed = servers.find((entry) => entry.name === "Credentialed remote server");
      if (credentialed) {
        assert.equal(new URL(String(credentialed.url)).searchParams.get("api_token"), "[redacted]");
      }
    };
    assertNoServerCredentials(operatorSnapshot.servers);
    assert.ok(operatorSnapshot.servers.some((entry) => entry.name === "Credentialed remote server"), "MCP managers can still view the configured remote server");

    const addedServerResponse = await request(operator.ws, operator.stream, "server.add", {
      name: "Second credentialed server",
      url: "https://admin:second-password@remote.example/private?access_token=another-token",
      color: 'red); background-image: url("https://attacker.example/pixel")',
    });
    assert.equal(addedServerResponse.ok, true);
    const addedServerList = addedServerResponse.data as Array<Record<string, unknown>>;
    assertNoServerCredentials(addedServerList);
    const addedServer = server.store.servers.find((entry) => entry.name === "Second credentialed server")!;
    assert.equal(addedServer.color, "#3b82f6", "untrusted server.add colors are normalized before they reach client CSS styles");
    assert.equal(addedServerList.find((entry) => entry.name === addedServer.name)?.color, "#3b82f6");
    const addedServerEvent = await operator.stream.waitFor((packet) => packet.type === "servers.updated" && packet.servers.some((entry: Record<string, unknown>) => entry.name === addedServer.name));
    assertNoServerCredentials(addedServerEvent.servers);
    assert.equal(addedServerEvent.servers.find((entry: Record<string, unknown>) => entry.name === addedServer.name)?.color, "#3b82f6");
    const removedServerResponse = await request(operator.ws, operator.stream, "server.remove", { id: addedServer.id });
    assert.equal(removedServerResponse.ok, true);
    assertNoServerCredentials(removedServerResponse.data as Array<Record<string, unknown>>);

    const privateWorkflow = {
      id: "wf-ws-private-hook",
      name: "Private webhook workflow",
      description: "Workflow secret scoping test",
      icon: "⚡",
      steps: [],
      enabled: true,
      webhookSecret: workflowSecret,
      createdAt: now(),
      updatedAt: now(),
    } as import("@opencrew/contracts").Workflow;
    server.store.upsertWorkflow(privateWorkflow);
    server.store.buyCredits(7, "private-credit-entry");
    const privateMobileDevice = server.store.addMobileDevice({ name: "Private mobile device", platform: "ios" }).mobileDevices[0]!;
    server.store.pinServerTools("mcp_private_pin_test", "Private MCP", [{ name: "private_tool", description: "Internal tool metadata" }]);

    const developer = await connect(wsUrl, developerToken);
    developerSocket = developer.ws;
    const developerInitial = await developer.stream.waitFor((packet) => packet.type === "snapshot");
    const developerSnapshot = developerInitial.data as {
      profile: Record<string, unknown>;
      workflows: Array<Record<string, unknown>>;
      servers: Array<Record<string, unknown>>;
    };
    const assertScopedProfile = (profile: Record<string, unknown>) => {
      assert.equal(profile.inviteCode, "");
      assert.equal(profile.credits, 0);
      assert.equal(profile.freeCredits, 0);
      assert.deepEqual(profile.creditActivity, []);
      assert.deepEqual(profile.mobileDevices, []);
    };
    assertScopedProfile(developerSnapshot.profile);
    assert.deepEqual(developerSnapshot.servers, [], "developers without MCP-management permission must not receive remote server URLs or embedded credentials");
    assert.equal(developerSnapshot.workflows.find((workflow) => workflow.id === privateWorkflow.id)?.webhookSecret, "••••");
    const deniedSecretRotation = await request(developer.ws, developer.stream, "workflow.regenerateSecret", { id: privateWorkflow.id });
    assert.equal(deniedSecretRotation.ok, false);
    assert.match(String(deniedSecretRotation.error), /lacks "mcp:manage"/);
    assert.equal(server.store.workflow(privateWorkflow.id)?.webhookSecret, workflowSecret, "developer tokens cannot rotate or retrieve webhook secrets");
    const serversBeforeDeniedWrite = server.store.servers.length;
    const deniedServerMutation = await request(developer.ws, developer.stream, "server.add", {
      name: "Forbidden server",
      url: "https://untrusted.example",
    });
    assert.equal(deniedServerMutation.ok, false);
    assert.match(String(deniedServerMutation.error), /lacks "mcp:manage"/);
    assert.equal(server.store.servers.length, serversBeforeDeniedWrite, "denied server writes must not reach the store");

    const leakedServerEvents: Packet[] = [];
    const serverEventListener = (raw: WebSocket.RawData) => {
      try {
        const packet = JSON.parse(String(raw)) as Packet;
        if (packet.type === "servers.updated") leakedServerEvents.push(packet);
      } catch { /* Ignore unrelated frames. */ }
    };
    developer.ws.on("message", serverEventListener);
    server.store.bus.emit({ type: "servers.updated", servers: server.store.servers });
    await new Promise((resolve) => setTimeout(resolve, 100));
    developer.ws.off("message", serverEventListener);
    assert.equal(leakedServerEvents.length, 0, "server configuration events require MCP-management permission");

    server.store.upsertWorkflow({ ...privateWorkflow, description: "Changed after connection", updatedAt: now() });
    const workflowEvent = await developer.stream.waitFor((packet) => packet.type === "workflow.upsert" && packet.workflow.id === privateWorkflow.id);
    assert.equal(workflowEvent.workflow.webhookSecret, "••••", "workflow events must not reveal a webhook bearer secret");
    const workflowUpdate = await request(developer.ws, developer.stream, "workflow.update", {
      id: privateWorkflow.id,
      patch: { description: "Updated by developer" },
    });
    assert.equal(workflowUpdate.ok, true);
    assert.equal((workflowUpdate.data as Record<string, unknown>).webhookSecret, "••••", "direct workflow update responses use snapshot redaction");

    const creditsBeforeDeniedWrite = server.store.profile.credits;
    const creditResponse = await request(developer.ws, developer.stream, "billing.buyCredits", { credits: 2, label: "another private credit entry" });
    assert.equal(creditResponse.ok, false);
    assert.match(String(creditResponse.error), /lacks "security:admin"/);
    assert.equal(server.store.profile.credits, creditsBeforeDeniedWrite, "developer tokens cannot alter billing credits");
    const pairingResponse = await request(developer.ws, developer.stream, "mobile.pairingCode");
    assert.equal(pairingResponse.ok, false);
    assert.match(String(pairingResponse.error), /lacks "security:admin"/);
    const revokeResponse = await request(developer.ws, developer.stream, "mobile.revokeDevice", { id: privateMobileDevice.id });
    assert.equal(revokeResponse.ok, false);
    assert.match(String(revokeResponse.error), /lacks "security:admin"/);
    assert.ok(server.store.profile.mobileDevices.some((device) => device.id === privateMobileDevice.id), "developer tokens cannot revoke a private mobile device");
    const planBeforeDeniedWrite = server.store.profile.licensePlan;
    const planResponse = await request(developer.ws, developer.stream, "profile.update", { patch: { licensePlan: "team" } });
    assert.equal(planResponse.ok, false);
    assert.match(String(planResponse.error), /lacks "security:admin"/);
    assert.equal(server.store.profile.licensePlan, planBeforeDeniedWrite, "developer tokens cannot change the account license plan");
    const backdropBeforeUntrustedUpdate = server.store.settings.backdrop;
    const chatColorBeforeUntrustedUpdate = server.store.settings.chatColor;
    const logoColorBeforeUntrustedUpdate = server.store.settings.logoColor;
    const backdropResponse = await request(developer.ws, developer.stream, "settings.update", {
      patch: {
        backdrop: "https://attacker.example/tracker.png",
        chatColor: "red, blue), url(https://attacker.example/pixel), linear-gradient(0deg, red",
        logoColor: 'red); background-image: url("https://attacker.example/pixel")',
      },
    });
    assert.equal(backdropResponse.ok, true, "appearance settings remain available to developers");
    assert.equal(server.store.settings.backdrop, backdropBeforeUntrustedUpdate, "untrusted remote backdrop URLs are rejected by the store");
    assert.equal(server.store.settings.chatColor, chatColorBeforeUntrustedUpdate, "CSS-injecting chat colors are rejected by the store");
    assert.equal(server.store.settings.logoColor, logoColorBeforeUntrustedUpdate, "untrusted logo colors are rejected by the store");
    const hostileAgentColor = "#ff0000 0%, #000000), url(https://attacker.example/pixel), /*";
    const agentColorResponse = await request(developer.ws, developer.stream, "agent.update", {
      id: otherAgentId,
      patch: { color: hostileAgentColor },
    });
    assert.equal(agentColorResponse.ok, true, "developer roles can still edit agent settings");
    assert.notEqual(server.store.agent(otherAgentId)?.color, hostileAgentColor, "agent colors cannot inject CSS resource URLs");
    assert.match(server.store.agent(otherAgentId)?.color ?? "", /^#[0-9a-f]{6}$/i);
    const profileResponse = await request(developer.ws, developer.stream, "profile.update", { patch: { name: "Developer Updated Name" } });
    assert.equal(profileResponse.ok, true);
    assertScopedProfile(profileResponse.data as Record<string, unknown>);

    const auditorDeps = {
      store: server.store,
      runtime: server.runtime,
      workflows: server.workflows,
      teams: server.teams,
      accounts: server.accounts,
      rea: server.rea,
      browser: server.browser,
      startedAt: now(),
      principal: { kind: "enterprise" as const, subject: "auditor-user", role: "auditor" as const },
    } as Parameters<typeof dispatch>[1];
    await assert.rejects(
      dispatch({ type: "fleet.audit" }, auditorDeps),
      /lacks "agents:write"/,
      "fleet audit reads messages and workflow configuration, so audit-read alone is insufficient",
    );
    const hiddenPins = await dispatch({ type: "security.verifyMcpPins" }, auditorDeps) as { pins: unknown[]; healthy: boolean };
    assert.deepEqual(hiddenPins.pins, [], "auditors can verify pin health but cannot enumerate MCP pin details");

    const localWs = new WebSocket(wsUrl, { origin: `http://127.0.0.1:${server.port}` });
    localSocket = localWs;
    const localStream = observe(localWs);
    await new Promise<void>((resolve, reject) => {
      localWs.once("open", resolve);
      localWs.once("error", reject);
    });
    await localStream.waitFor((packet) => packet.type === "snapshot");
    const privateBrowserStatus = await server.browser.status();
    server.store.bus.emit({
      type: "browser.status",
      status: { ...privateBrowserStatus, detail: "browser-status-projection-test", executable: "/private/chrome/chrome" },
    });
    const browserStatusEvent = await localStream.waitFor((packet) => packet.type === "browser.status" && packet.status.detail === "browser-status-projection-test");
    assert.equal(browserStatusEvent.status.executable, undefined, "even trusted UI events omit the browser executable path");
    const developerBrowserStatusEvent = await developer.stream.waitFor((packet) => packet.type === "browser.status" && packet.status.detail === "browser-status-projection-test");
    assert.equal(developerBrowserStatusEvent.status.executable, undefined, "enterprise developers receive the same host-detail redaction on pushed status events");
  } finally {
    agentSocket?.close();
    viewerSocket?.close();
    developerSocket?.close();
    operatorSocket?.close();
    localSocket?.close();
    await server.close();
    if (oldDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = oldDir;
    if (oldPassword === undefined) delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
    else process.env.OPENCREW_PREVIEW_PASSWORD_FILE = oldPassword;
    dataPaths(oldRoot);
    await rm(dir, { recursive: true, force: true });
  }
});
