import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentRuntime } from "../src/runtime";
import { Store } from "../src/store";

async function makeRuntime() {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-continuation-completion-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces"), autoContinue: true, maxContinuations: 2, noProgressTurnLimit: 2 });
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const agent = await runtime.createAgent({ name: "List Agent", role: "Researcher" });
  const conversation = runtime.ensureDm(agent.id);
  return { store, runtime, agent, conversation };
}

async function waitForTask(store: Store, taskId: string) {
  for (let i = 0; i < 200 && !["done", "failed", "cancelled"].includes(store.task(taskId)?.status ?? ""); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return store.task(taskId)!;
}

test("auto-continuation completes a clearly underfilled numbered-list request", async () => {
  const { store, runtime, agent, conversation } = await makeRuntime();
  let calls = 0;
  runtime.executeTurn = async () => {
    calls++;
    const items = calls === 1 ? ["One", "Two", "Three"] : ["One", "Two", "Three", "Four", "Five"];
    return { text: items.map((item, index) => `${index + 1}. ${item}`).join("\n"), exitCode: 0 };
  };
  const task = await runtime.enqueueTask({
    agentId: agent.id,
    conversationId: conversation.id,
    title: "Five ideas",
    prompt: "Please list exactly 5 ideas for the prototype.",
  });
  const finished = await waitForTask(store, task.id);
  assert.equal(finished.status, "done");
  assert.equal(finished.continuations, 1);
  assert.equal(calls, 2);
  const reply = store.message(finished.resultMessageId!)!;
  assert.equal(reply.stoppedEarly, false);
  assert.equal(reply.text.split("\n").length, 5);
});

test("maximum-count requests are not treated as underfilled lists", async () => {
  const { store, runtime, agent, conversation } = await makeRuntime();
  let calls = 0;
  runtime.executeTurn = async () => {
    calls++;
    return { text: "- One\n- Two", exitCode: 0 };
  };
  const task = await runtime.enqueueTask({
    agentId: agent.id,
    conversationId: conversation.id,
    title: "Up to five ideas",
    prompt: "Give me up to 5 ideas for the prototype.",
  });
  const finished = await waitForTask(store, task.id);
  assert.equal(finished.status, "done");
  assert.equal(finished.continuations, 0);
  assert.equal(calls, 1);
  assert.equal(store.message(finished.resultMessageId!)?.stoppedEarly, false);
});
