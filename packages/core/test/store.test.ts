import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { agentAvatar, nextDefaultAgentName } from "../src/util";
import type { Agent, Message } from "@opencrew/contracts";
import { dispatch } from "../../../apps/server/src/server";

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

test("store migration resets legacy implicit provider auto-approval to safe defaults", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-store-approvals-"));
  const file = join(dir, "db.json");
  try {
    await writeFile(file, JSON.stringify({
      meta: { version: 1, createdAt: new Date().toISOString(), catalogRevision: 33 },
      agents: [makeAgent("legacy-auto"), { ...makeAgent("legacy-off"), autoApprove: false }],
    }));
    const store = new Store(file);
    await store.ready;
    assert.equal(store.catalogRevision, 35);
    assert.equal(store.agent("legacy-auto")?.autoApprove, false);
    assert.equal(store.agent("legacy-off")?.autoApprove, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("catalog revision 35 adds explicit-memory and engineering playbooks without resetting agent choices", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-store-playbooks-"));
  const file = join(dir, "db.json");
  try {
    const researcher = { ...makeAgent("researcher"), role: "Researcher" };
    const coder = {
      ...makeAgent("coder"),
      role: "Software Developer",
      skills: ["custom-skill"],
      mcpServers: ["custom-mcp"],
      specializedTasks: ["Keep this custom focus"],
      autoMemoryEnabled: false,
      instructions: "Preserve this instruction",
    };
    await writeFile(file, JSON.stringify({ meta: { catalogRevision: 34, teamsProvisioned: true }, agents: [researcher, coder] }));
    const store = new Store(file);
    await store.ready;
    assert.equal(store.catalogRevision, 35);
    assert.equal(store.agent("researcher")?.autoMemoryEnabled, true);
    assert.ok(store.agent("researcher")?.skills.includes("skill_prompt_engineering_52"));
    assert.equal(store.agent("coder")?.autoMemoryEnabled, false, "explicitly disabled memory remains off");
    for (const skillId of [
      "skill_prompt_engineering_52",
      "skill_ship_lifecycle",
      "skill_ship_line_by_line_review",
      "skill_ship_bug_root_cause",
      "skill_sdlc_spec_plan",
      "skill_sdlc_hooks_worktrees",
    ]) assert.ok(store.agent("coder")?.skills.includes(skillId), `missing ${skillId}`);
    assert.ok(store.agent("coder")?.mcpServers.includes("custom-mcp"));
    assert.ok(store.agent("coder")?.mcpServers.includes("mcp_code_ship"));
    assert.deepEqual(store.agent("coder")?.specializedTasks, ["Keep this custom focus"]);
    assert.equal(store.agent("coder")?.instructions, "Preserve this instruction");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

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
    provider: "gemini",
    label: "Gemini",
    kind: "api-key",
    apiKey: "AIzaSecret1234",
    priority: 0,
    status: "connected",
    createdAt: new Date().toISOString(),
  });
  assert.equal(masked.apiKey, "••••1234");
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

test("conversation pruning fails closed without deleting transcripts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-prune-safety-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    const at = new Date().toISOString();
    store.upsertConversation({
      id: "keep", kind: "dm", title: "Primary", agentIds: ["a1"], memberIds: ["me"],
      pinned: false, archived: false, unread: 0, createdAt: at, sortIndex: 0,
    });
    const message: Message = {
      id: "saved-user-message", conversationId: "keep", role: "user", authorId: "me", authorName: "You",
      text: "Keep my complete transcript", steps: [], attachments: [], queued: false, createdAt: at, reactions: {},
    };
    store.upsertMessage(message);
    const before = structuredClone(store.conversationMessages("keep"));
    const deps = { store } as unknown as Parameters<typeof dispatch>[1];
    await assert.rejects(
      dispatch({ type: "conversations.prune", keepConversationId: "keep" }, deps),
      /pruning is disabled/,
    );
    assert.deepEqual(store.conversationMessages("keep"), before);
    assert.equal(store.conversation("keep")?.id, "keep");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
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
    defaultSpecializedTasksForRole("Reverse engineer", agent.skills),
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

test("appearance settings accept only app-upload backdrops and literal hex colors", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-store-backdrop-"));
  const file = join(dir, "db.json");
  try {
    await writeFile(file, JSON.stringify({ settings: {
      backdrop: "https://tracker.example/image.png",
      chatColor: "red, blue), url(https://attacker.example/pixel), linear-gradient(0deg, red",
      logoColor: 'red); background-image: url("https://attacker.example/pixel")',
    } }));
    const store = new Store(file);
    await store.ready;
    assert.equal(store.settings.backdrop, "none", "legacy remote image URLs are reset during load");
    assert.equal(store.settings.chatColor, "#db2777", "unsafe chat colors fall back during load");
    assert.equal(store.settings.logoColor, "#c4b5fd", "unsafe logo colors fall back during load");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
