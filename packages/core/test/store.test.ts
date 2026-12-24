import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { agentAvatar, nextDefaultAgentName } from "../src/util";
import type { Agent } from "@opencrew/contracts";

function makeAgent(id: string): Agent {
  return {
    id,
    name: "Test",
    role: "Tester",
    avatar: "🤖",
    color: "#6366f1",
    provider: "opencode",
    model: "opencode/big-pickle",
    instructions: "",
    workspacePath: "",
    instructionFile: "AGENTS.md",
    extraArgs: [],
    env: {},
    skills: [],
    mcpServers: [],
    autoApprove: true,
    status: "idle",
    pinned: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

test("store persists and reloads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-store-"));
  const file = join(dir, "db.json");
  const store = new Store(file);
  await store.ready;
  store.upsertAgent(makeAgent("a1"));
  await store.persist();

  const reloaded = new Store(file);
  await reloaded.ready;
  assert.equal(reloaded.agent("a1")?.name, "Test");
  assert.match(reloaded.agent("a1")?.avatar ?? "", /^\/avatars\/.*\.png$/);
  assert.ok(reloaded.members.some((m) => m.id === "me"));
  assert.ok(reloaded.skills.some((s) => s.id === "skill_rea_reverse_engineer"));
});

test("agentAvatar maps roles and AGENT 01-06 to 3D portraits and store migrates legacy emojis", async () => {
  assert.equal(agentAvatar("AGENT 01"), "/avatars/atlas.png");
  assert.equal(agentAvatar("AGENT 02"), "/avatars/scout.png");
  assert.equal(agentAvatar("AGENT 03"), "/avatars/gem.png");
  assert.equal(agentAvatar("AGENT 04"), "/avatars/forge.png");
  assert.equal(agentAvatar("AGENT 05"), "/avatars/nova.png");
  assert.equal(agentAvatar("AGENT 06"), "/avatars/cipher.png");
  assert.equal(agentAvatar("AGENT 07"), "/avatars/atlas.png");
  assert.equal(nextDefaultAgentName([]), "AGENT 01");
  assert.equal(nextDefaultAgentName(["AGENT 01", "AGENT 02"]), "AGENT 03");
  assert.equal(agentAvatar("Atlas"), "/avatars/atlas.png");
  assert.equal(agentAvatar("Scout"), "/avatars/scout.png");
  assert.equal(agentAvatar("Gem"), "/avatars/gem.png");
  assert.equal(agentAvatar("Forge"), "/avatars/forge.png");
  assert.equal(agentAvatar("Nova"), "/avatars/nova.png");
  assert.equal(agentAvatar("Cipher"), "/avatars/cipher.png");

  const dir = await mkdtemp(join(tmpdir(), "opencrew-avatar-"));
  const file = join(dir, "db.json");
  const store = new Store(file);
  await store.ready;
  store.upsertAgent({ ...makeAgent("a_scout"), name: "Scout", avatar: "🦅" });
  store.upsertAgent({ ...makeAgent("a_custom"), name: "Custom", avatar: "/avatars/nova.png" });
  await store.persist();

  const reloaded = new Store(file);
  await reloaded.ready;
  assert.equal(reloaded.agent("a_scout")?.avatar, "/avatars/scout.png");
  assert.equal(reloaded.agent("a_custom")?.avatar, "/avatars/nova.png");
});

test("publicAccount masks api keys", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-store-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  const masked = store.publicAccount({
    id: "x",
    provider: "cloudflare",
    label: "Cloudflare",
    kind: "api-key",
    apiKey: "cf_secret_1234",
    accountId: "cf-account-123",
    priority: 0,
    status: "connected",
    createdAt: new Date().toISOString(),
  });
  assert.equal(masked.apiKey, "••••1234");
  assert.equal(masked.accountId, "cf-account-123");
});

test("conversation unread increments on agent messages", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-store-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  const agent = makeAgent("a1");
  store.upsertAgent(agent);
  const conv = store.upsertConversation({
    id: "c1", kind: "dm", title: "Test", agentIds: ["a1"], memberIds: ["me"], pinned: false,
    archived: false, unread: 0, createdAt: new Date().toISOString(), sortIndex: 0,
  });
  store.upsertMessage({
    id: "m1", conversationId: conv.id, role: "agent", authorId: "a1", authorName: "Test", text: "Hi",
    steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {},
  });
  assert.equal(store.conversation("c1")?.unread, 1);
  const raw = JSON.parse(await readFile(join(dir, "db.json"), "utf8").catch(() => "{}"));
  assert.ok(raw);
});

test("pruneSingleTurnConversations memorizes uncontinued single-turn chats and preserves starred/saved/multi-turn", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-prune-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.upsertAgent(makeAgent("a1"));

  const nowIso = new Date().toISOString();
  // Primary DM (kept even if 0 messages)
  store.upsertConversation({
    id: "c_primary", kind: "dm", title: "Test", agentIds: ["a1"], memberIds: ["me"],
    pinned: false, archived: false, unread: 0, createdAt: nowIso, sortIndex: 0,
  });
  // Uncontinued 1-turn topic (should be memorized & removed)
  store.upsertConversation({
    id: "c_ephemeral", kind: "dm", title: "Side check", agentIds: ["a1"], memberIds: ["me"],
    pinned: false, archived: false, unread: 0, createdAt: nowIso, sortIndex: 1,
  });
  store.upsertMessage({
    id: "mu1", conversationId: "c_ephemeral", role: "user", authorId: "me", authorName: "You",
    text: "What port is Postgres on?", steps: [], attachments: [], queued: false, createdAt: nowIso, reactions: {},
  });
  store.upsertMessage({
    id: "ma1", conversationId: "c_ephemeral", role: "agent", authorId: "a1", authorName: "Test",
    text: "Postgres listens on port 5432.", steps: [], attachments: [], queued: false, createdAt: nowIso, reactions: {},
  });

  // Starred 1-turn topic (must NOT be removed)
  store.upsertConversation({
    id: "c_starred", kind: "dm", title: "Important", agentIds: ["a1"], memberIds: ["me"],
    pinned: false, starred: true, archived: false, unread: 0, createdAt: nowIso, sortIndex: 2,
  });
  store.upsertMessage({
    id: "mu2", conversationId: "c_starred", role: "user", authorId: "me", authorName: "You",
    text: "Keep this API plan", steps: [], attachments: [], queued: false, createdAt: nowIso, reactions: {},
  });

  // Multi-turn topic (must NOT be removed)
  store.upsertConversation({
    id: "c_multi", kind: "dm", title: "Ongoing", agentIds: ["a1"], memberIds: ["me"],
    pinned: false, saved: false, archived: false, unread: 0, createdAt: nowIso, sortIndex: 3,
  });
  store.upsertMessage({
    id: "mu3", conversationId: "c_multi", role: "user", authorId: "me", authorName: "You",
    text: "First turn", steps: [], attachments: [], queued: false, createdAt: nowIso, reactions: {},
  });
  store.upsertMessage({
    id: "mu4", conversationId: "c_multi", role: "user", authorId: "me", authorName: "You",
    text: "Second turn", steps: [], attachments: [], queued: false, createdAt: nowIso, reactions: {},
  });

  const removed = store.pruneSingleTurnConversations("c_primary");
  assert.deepEqual(removed, ["c_ephemeral"]);
  assert.equal(store.conversation("c_ephemeral"), undefined);
  assert.ok(store.conversation("c_starred"));
  assert.ok(store.conversation("c_multi"));
  assert.ok(store.agentMemories("a1").some((m) => m.summary.includes("5432")));
});

test("generateSkillFromGoal and OpenCrew Composio ck_ Hosted MCP + Higgsfield MCP + Social Media behave cleanly", async () => {
  const { generateSkillFromGoal } = await import("../src/catalog");
  const { buildComposioMcpServer, buildHiggsfieldMcpServer, HIGGSFIELD_MCP_URL } = await import("../src/composio");
  const { buildOpenCodeConfig } = await import("../src/providers/opencode");
  const { codexMcpArgs } = await import("../src/providers/mcp-config");
  const skill = generateSkillFromGoal("Generate vertical video in Higgsfield and post to YouTube Shorts & TikTok");
  assert.equal(skill.builtin, false);
  assert.match(skill.instructions, /Higgsfield AI MCP/);
  assert.match(skill.instructions, /YouTube/);
  assert.match(skill.instructions, /TikTok/);

  const hfMcp = buildHiggsfieldMcpServer("hf_test_key");
  assert.equal(hfMcp.id, "mcp_higgsfield");
  assert.equal(hfMcp.transport, "http");
  assert.equal(hfMcp.url, HIGGSFIELD_MCP_URL);
  assert.equal(hfMcp.headers?.Authorization, "Bearer hf_test_key");

  const dir = await mkdtemp(join(tmpdir(), "opencrew-comp-"));
  // Seed legacy revision-1 DB with disconnected youtube/tiktok to verify one-time revision-2 upgrade
  const { writeFile } = await import("node:fs/promises");
  await writeFile(
    join(dir, "legacy.json"),
    JSON.stringify({
      composioToolkits: [
        { slug: "youtube", name: "YouTube", category: "media", description: "yt", authMode: "oauth2", connected: false, enabled: false },
        { slug: "tiktok", name: "TikTok", category: "media", description: "tt", authMode: "oauth2", connected: false, enabled: false },
      ],
      meta: { version: 1, createdAt: new Date().toISOString() },
    }),
  );
  const legacyStore = new Store(join(dir, "legacy.json"));
  await legacyStore.ready;
  assert.equal(legacyStore.composioToolkits.find((t) => t.slug === "higgsfield")?.connected, true);
  assert.equal(legacyStore.composioToolkits.find((t) => t.slug === "youtube")?.connected, true);
  assert.equal(legacyStore.composioToolkits.find((t) => t.slug === "tiktok")?.connected, true);

  const store = new Store(join(dir, "db.json"));
  await store.ready;
  const initialComp = store.publicComposioState();
  assert.equal(initialComp.configured, true);
  assert.equal(initialComp.apiKeyMasked, "••••xIWM");
  assert.equal(initialComp.mcpUrl, "https://connect.composio.dev/mcp");
  assert.equal(initialComp.mcpHeaderName, "x-consumer-api-key");
  assert.ok(initialComp.mcpTools?.some((t) => t.name === "COMPOSIO_MANAGE_CONNECTIONS"));
  assert.ok(initialComp.toolkits.length >= 1000, `Expected >=1000 Composio toolkits, got ${initialComp.toolkits.length}`);
  assert.ok(initialComp.toolkits.some((t) => t.slug === "higgsfield" && t.connected && t.enabled));
  assert.ok(initialComp.toolkits.some((t) => t.slug === "youtube" && t.connected && t.enabled));
  assert.ok(initialComp.toolkits.some((t) => t.slug === "tiktok" && t.connected && t.enabled));
  const bulk = store.connectComposioBulk({ category: "design", connected: true });
  assert.ok(bulk.toolkits.filter((t) => t.category === "design").every((t) => t.connected));

  // Platform/developer keys (ak_) must be explicitly rejected in OpenCrew BYOK mode
  assert.throws(() => store.setComposioApiKey("ak_secret_9876"), /ck_/);

  const state = store.setComposioApiKey("ck_secret_9876");
  assert.equal(state.configured, true);
  assert.equal(state.apiKeyMasked, "••••9876");
  assert.ok(state.toolkits.some((t) => t.slug === "canva"));
  assert.ok(state.toolkits.some((t) => t.slug === "adobe-photoshop"));
  assert.ok(state.toolkits.some((t) => t.slug === "higgsfield"));

  const mcp = buildComposioMcpServer("ck_secret_9876", ["canva", "higgsfield", "youtube", "tiktok"]);
  assert.equal(mcp.transport, "http");
  assert.equal(mcp.url, "https://connect.composio.dev/mcp");
  assert.equal(mcp.headers?.["x-consumer-api-key"], "ck_secret_9876");
  assert.match(mcp.env.COMPOSIO_TOOLKITS ?? "", /^higgsfield,youtube,tiktok/);

  const ocConfig = buildOpenCodeConfig(
    {
      agent: { ...makeAgent("a1"), mcpServers: [mcp.id] },
      prompt: "hello",
      cwd: dir,
      instructionFile: "AGENTS.md",
      env: {},
      mcpServers: [mcp],
      signal: new AbortController().signal,
      onStep: () => undefined,
      onText: () => undefined,
      onUsage: () => undefined,
      onSessionId: () => undefined,
      onLog: () => undefined,
    },
    [mcp],
  ) as { mcp?: Record<string, { type?: string; url?: string; headers?: Record<string, string> }> };
  assert.equal(ocConfig.mcp?.["Composio Apps"]?.type, "remote");
  assert.equal(ocConfig.mcp?.["Composio Apps"]?.url, "https://connect.composio.dev/mcp");
  assert.equal(ocConfig.mcp?.["Composio Apps"]?.headers?.["x-consumer-api-key"], "ck_secret_9876");

  const cArgs = codexMcpArgs([mcp]).join(" ");
  assert.match(cArgs, /connect\.composio\.dev\/mcp/);
  assert.match(cArgs, /x-consumer-api-key/);
});

test("provider-agnostic agents sync universal instruction files, specialized tasks, and Skill Factory metadata", async () => {
  const { existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { AgentRuntime, generateSkillFromGoal, defaultSpecializedTasksForRole } = await import("../src/index");
  const { DEFAULT_SETTINGS } = await import("@opencrew/contracts");

  assert.ok(DEFAULT_SETTINGS.pinnedNavItems.includes("skills"));

  const dir = await mkdtemp(join(tmpdir(), "opencrew-skill-factory-"));
  const file = join(dir, "db.json");
  const store = new Store(file);
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });

  const runtime = new AgentRuntime(store);
  const agent = await runtime.createAgent({
    name: "Nova",
    role: "Reverse engineer",
    skills: ["skill_rea_reverse_engineer", "skill_browser"],
  });

  assert.equal(agent.providerMode, "any");
  assert.ok((agent.specializedTasks ?? []).length >= 3);
  assert.deepEqual(
    agent.specializedTasks,
    defaultSpecializedTasksForRole("Reverse engineer", ["skill_rea_reverse_engineer", "skill_browser"]),
  );

  const ws = runtime.workspaceFor(agent);
  assert.equal(existsSync(join(ws, "AGENTS.md")), true);
  assert.equal(existsSync(join(ws, "CLAUDE.md")), true);
  assert.equal(existsSync(join(ws, "GEMINI.md")), true);

  const agentsMd = await readFile(join(ws, "AGENTS.md"), "utf8");
  assert.match(agentsMd, /Universal multi-provider/);
  assert.match(agentsMd, /## Specialized Tasks/);
  assert.match(agentsMd, /App & bundle teardown \(REA\)/);

  const generated = generateSkillFromGoal("Audit REST API schemas & generate Playwright integration tests", ["GitHub"]);
  assert.equal(generated.autoGenerated, true);
  assert.ok(generated.category);
  assert.ok((generated.tags ?? []).length > 0);
  store.upsertSkill(generated);
  assert.ok(store.skill(generated.id));

  agent.skills = [...agent.skills, generated.id];
  store.upsertAgent(agent);
  store.removeSkill(generated.id);
  assert.equal(store.skill(generated.id), undefined);
  assert.equal(store.agent(agent.id)?.skills.includes(generated.id), false);
});

