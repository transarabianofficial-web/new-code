import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { AgentRuntime } from "../src/runtime";
import type { Agent, AgentTask } from "@opencrew/contracts";

function agent(id: string): Agent {
  return {
    id, name: "Atlas", role: "Engineer", avatar: "🤖", color: "#6366f1", provider: "openrouter",
    model: "deepseek/deepseek-r1:free", instructions: "", workspacePath: "", instructionFile: "AGENTS.md",
    extraArgs: [], env: {}, skills: [], mcpServers: [], autoApprove: true, status: "working",
    pinned: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

function task(id: string, agentId: string, status: AgentTask["status"]): AgentTask {
  return {
    id, agentId, conversationId: "c1", title: "Work", prompt: "do it", status, priority: 0,
    createdAt: new Date().toISOString(), continuations: 0, noProgressTurns: 0,
  };
}

test("restart does not replay running, approval-waiting or queued tasks", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-recovery-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.upsertAgent(agent("a1"));
  store.upsertTask(task("running", "a1", "running"));
  store.upsertTask(task("approval", "a1", "waiting-approval"));
  store.upsertTask({ ...task("continuation", "a1", "queued"), continuations: 1, startedAt: new Date().toISOString() });
  store.upsertTask(task("new", "a1", "queued"));
  store.upsertTask(task("done", "a1", "done"));
  store.upsertApproval({ id: "live", source: "acp-permission", agentId: "a1", agentName: "Atlas", taskId: "approval", category: "other", title: "Review", summary: "Review", payloadPreview: "{}", status: "pending", createdAt: new Date().toISOString() });
  store.upsertApproval({ id: "manual", agentId: "a1", agentName: "Atlas", category: "other", title: "Review", summary: "Review", payloadPreview: "{}", status: "pending", createdAt: new Date().toISOString() });
  const runtime = new AgentRuntime(store);
  let drains = 0;
  (runtime as unknown as { drain: () => Promise<void> }).drain = async () => { drains++; };
  await runtime.init();
  for (const id of ["running", "approval", "continuation", "new"]) {
    assert.equal(store.task(id)?.status, "failed");
    assert.match(store.task(id)?.error ?? "", /Inspect partial work/);
  }
  assert.equal(store.task("done")?.status, "done");
  assert.equal(store.approval("live")?.status, "rejected");
  assert.equal(store.approval("manual")?.status, "pending");
  assert.equal(store.agent("a1")?.status, "error");
  assert.equal(drains, 0);
});

test("workspace instruction file includes skills", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-recovery-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  const runtime = new AgentRuntime(store);
  const created = await runtime.createAgent({ name: "Scout", provider: "openrouter", model: "deepseek/deepseek-r1:free", skills: ["skill_rea_reverse_engineer"] });
  const file = await runtime.readWorkspaceFile(created.id, "AGENTS.md");
  assert.ok(file?.content.includes("Reverse Engineer Anything"));
  assert.ok(file?.content.includes("Scout"));
});

test("corrupt or malformed store files fail closed and remain untouched", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-invalid-store-"));
  for (const [index, body] of ["{incomplete", "null", "[]", '{"messages":null}', '{"settings":[]}'].entries()) {
    const file = join(dir, `invalid-${index}.json`);
    await writeFile(file, body);
    const store = new Store(file);
    await assert.rejects(store.ready, /no data was overwritten/i);
    await assert.rejects(store.persist(), /no data was overwritten/i);
    assert.equal(await readFile(file, "utf8"), body);
  }
  const link = join(dir, "dangling.json");
  await symlink(join(dir, "missing-target"), link);
  const linked = new Store(link);
  await assert.rejects(linked.ready, /Cannot read the store/);
  await assert.rejects(linked.persist(), /Cannot read the store/);
  const directory = new Store(dir);
  await assert.rejects(directory.ready, /Cannot read the store/);
  await assert.rejects(directory.persist(), /Cannot read the store/);
});

test("failed background writes are surfaced, explicit writes reject, and saving can recover", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-write-failure-"));
  const file = join(dir, "db.json");
  const store = new Store(file); await store.ready;
  await store.persist();
  await rm(file); await mkdir(file);
  const events: string[] = [];
  const unsubscribe = store.bus.subscribe(event => { if (event.type === "store.persistence") events.push(event.status.state); });
  store.upsertAgent(agent("unsaved"));
  await assert.rejects(store.persist());
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.ok(events.includes("save-failed"));
  assert.equal(store.snapshotBase().storePersistence.state, "save-failed", "newly connected clients receive the failure");
  const failedVersion = store.persistenceStatus.version;
  const { dispatch } = await import("../../../apps/server/src/server");
  const deps = { store } as unknown as Parameters<typeof dispatch>[1];
  await assert.rejects(dispatch({ type: "store.retrySave" }, deps));
  assert.equal(store.persistenceStatus.state, "save-failed");
  assert.ok(!(await readdir(dir)).some(name => name.endsWith(".tmp")), "failed saves should remove their temporary files");
  await rm(file, { recursive: true });
  await dispatch({ type: "store.retrySave" }, deps);
  assert.equal(store.persistenceStatus.state, "normal");
  assert.ok(store.persistenceStatus.version > failedVersion);
  assert.equal(store.snapshotBase().storePersistence.state, "normal");
  assert.equal(events.at(-1), "normal");
  const reloaded = new Store(file); await reloaded.ready;
  assert.equal(reloaded.agent("unsaved")?.name, "Atlas");
  unsubscribe();
});

test("failed reload blocks later persistence over damaged data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-reload-failure-"));
  const file = join(dir, "db.json");
  const store = new Store(file); await store.ready;
  await store.persist();
  const corrupt = "{damaged";
  await writeFile(file, corrupt);
  await assert.rejects(store.load(), /invalid/);
  await assert.rejects(store.persist(), /invalid/);
  assert.equal(await readFile(file, "utf8"), corrupt);
});

test("overlapping store saves are serialized and retain the latest state", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-write-order-"));
  const file = join(dir, "db.json");
  const store = new Store(file); await store.ready;
  store.upsertAgent(agent("first"));
  const first = store.persist();
  store.upsertAgent(agent("second"));
  const second = store.persist();
  await Promise.all([first, second]);
  const reloaded = new Store(file); await reloaded.ready;
  assert.ok(reloaded.agent("first"));
  assert.ok(reloaded.agent("second"));
});
