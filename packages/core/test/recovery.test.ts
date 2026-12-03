import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { AgentRuntime } from "../src/runtime";
import type { Agent, AgentTask } from "@opencrew/contracts";

function agent(id: string): Agent {
  return {
    id, name: "Atlas", role: "Engineer", avatar: "🤖", color: "#6366f1", provider: "opencode",
    model: "opencode/big-pickle", instructions: "", workspacePath: "", instructionFile: "AGENTS.md",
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

test("restart re-queues running tasks and resets agent status", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-recovery-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.upsertAgent(agent("a1"));
  store.upsertTask(task("t1", "a1", "running"));
  store.upsertTask(task("t2", "a1", "done"));

  const runtime = new AgentRuntime(store);
  // Prevent the drain from actually spawning a CLI.
  (runtime as unknown as { drain: () => Promise<void> }).drain = async () => undefined;
  await runtime.init();

  assert.equal(store.task("t1")?.status, "queued");
  assert.equal(store.task("t1")?.startedAt, undefined);
  assert.equal(store.task("t2")?.status, "done");
  assert.equal(store.agent("a1")?.status, "queued");
});

test("workspace instruction file includes skills", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-recovery-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  const runtime = new AgentRuntime(store);
  const created = await runtime.createAgent({ name: "Scout", provider: "opencode", model: "opencode/big-pickle", skills: ["skill_rea_reverse_engineer"] });
  const file = await runtime.readWorkspaceFile(created.id, "AGENTS.md");
  assert.ok(file?.content.includes("Reverse Engineer Anything"));
  assert.ok(file?.content.includes("Scout"));
});
