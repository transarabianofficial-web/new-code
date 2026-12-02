import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { agentAvatar } from "../src/util";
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

test("agentAvatar maps roles to 3D portraits and store migrates legacy emojis", async () => {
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
