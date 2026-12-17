import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { AgentRuntime } from "../src/runtime";

async function makeRuntime() {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-life-"));
  const binDir = join(dir, "bin");
  await import("node:fs/promises").then((fs) => fs.mkdir(binDir, { recursive: true }));
  const script = join(binDir, "gemini");
  await writeFile(
    script,
    `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a.includes("--version")) { console.log("1.0.0-test"); process.exit(0); }
process.stdin.resume();
process.stdin.on("data", () => {});
process.stdin.on("end", () => {
  console.log(JSON.stringify({ type: "init", session_id: "s1" }));
  console.log(JSON.stringify({ type: "message", role: "assistant", content: process.env.MOCK_PLAN || "Working on it. Please approve before I proceed?" }));
  console.log(JSON.stringify({ type: "tool_use", tool_name: "read_file", parameters: { file_path: "README.md" } }));
  console.log(JSON.stringify({ type: "tool_result", status: "success", output: "read" }));
  setTimeout(() => process.exit(Number(process.env.MOCK_EXIT ?? 0)), Number(process.env.MOCK_DELAY ?? 50));
});
`,
  );
  await chmod(script, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces"), autoContinue: false });
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const agent = await runtime.createAgent({ name: "Atlas", provider: "gemini", model: "gemini-2.5-pro" });
  const conversation = runtime.ensureDm(agent.id);
  return { store, runtime, agent, conversation, restore: () => { process.env.PATH = oldPath; } };
}

test("missing CLI marks task failed and shows install hint", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-missing-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const oldPath = process.env.PATH;
  const oldHome = process.env.HOME;
  process.env.PATH = "/usr/bin:/bin";
  process.env.HOME = dir;
  try {
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({ name: "NoCli", provider: "claude", model: "sonnet" });
    const conv = runtime.ensureDm(agent.id);
    await runtime.sendMessage({ conversationId: conv.id, text: "hello" });
    await new Promise((r) => setTimeout(r, 500));
    const task = store.tasks.at(-1);
    const message = store.messages.filter((m) => m.role === "agent").at(-1);
    assert.equal(task?.status, "failed");
    assert.ok(message?.text.includes("not installed"));
    assert.equal(message?.steps[0]?.kind, "error");
  } finally {
    process.env.PATH = oldPath;
    if (oldHome === undefined) delete process.env.HOME;
    else process.env.HOME = oldHome;
  }
});

test("stopping a running agent marks task cancelled and agent stopped", async () => {
  process.env.MOCK_DELAY = "5000";
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "long task" });
    await new Promise((r) => setTimeout(r, 400));
    runtime.stopAgent(agent.id);
    await new Promise((r) => setTimeout(r, 400));
    const task = store.tasks.at(-1);
    assert.equal(task?.status, "cancelled");
    assert.equal(store.agent(agent.id)?.status, "stopped");
  } finally {
    restore();
    delete process.env.MOCK_DELAY;
  }
});

test("completed turn marks task done and keeps early-stop flag", async () => {
  process.env.MOCK_DELAY = "30";
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "quick task" });
    await new Promise((r) => setTimeout(r, 900));
    const task = store.tasks.at(-1);
    const message = store.messages.filter((m) => m.role === "agent").at(-1);
    assert.equal(task?.status, "done");
    assert.deepEqual(task?.verification, { status: "not-verified" });
    assert.ok(task?.contextOmissions);
    assert.equal(message?.stoppedEarly, true);
    assert.ok(message?.text.includes("Please approve before I proceed?"));
  } finally {
    restore();
    delete process.env.MOCK_DELAY;
  }
});


test("nonzero provider exit is a failed task even when partial output exists", async () => {
  process.env.MOCK_DELAY = "30";
  process.env.MOCK_EXIT = "2";
  const { store, runtime, conversation, restore } = await makeRuntime();
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "quick task" });
    await new Promise((r) => setTimeout(r, 900));
    const task = store.tasks.at(-1);
    const message = store.messages.filter((m) => m.role === "agent").at(-1);
    assert.equal(task?.status, "failed");
    assert.ok(message?.text.includes("Working on it"));
  } finally {
    restore();
    delete process.env.MOCK_DELAY;
    delete process.env.MOCK_EXIT;
  }
});

test("automatic continuation pauses when the provider requests user input", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    store.updateSettings({ autoContinue: true, maxContinuations: 5, noProgressTurnLimit: 1 });
    let calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "Please approve before I proceed.", exitCode: 0, needsInput: true, stoppedEarly: true }; };
    await runtime.sendMessage({ conversationId: conversation.id, text: "Perform the task" });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(calls, 1);
    assert.equal(store.tasks.at(-1)?.continuations, 0);
    assert.equal(store.agent(agent.id)?.statusMessage, "Waiting for user input");
    assert.equal(store.messages.filter((m) => m.role === "agent").at(-1)?.stoppedEarly, true);
    calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "May I have your approval to publish this?", exitCode: 0, stoppedEarly: true }; };
    await runtime.sendMessage({ conversationId: conversation.id, text: "Publish when appropriate" });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(calls, 1);
    assert.equal(store.agent(agent.id)?.statusMessage, "Waiting for user input");
  } finally { restore(); }
});

test("automatic continuation stops on repeated output and on a provider refusal", async () => {
  const { store, runtime, conversation, restore } = await makeRuntime();
  try {
    store.updateSettings({ autoContinue: true, maxContinuations: 5, noProgressTurnLimit: 1 });
    let calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "The same incomplete answer is repeated without any progress. Shall I continue?", exitCode: 0, stoppedEarly: true }; };
    await runtime.sendMessage({ conversationId: conversation.id, text: "Perform the task" });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(calls, 2);
    assert.equal(store.tasks.at(-1)?.noProgressTurns, 1);
    calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "I cannot perform that request.", exitCode: 0, stoppedEarly: true, stopReason: "refusal" }; };
    await runtime.sendMessage({ conversationId: conversation.id, text: "Second task" });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(calls, 1);
  } finally { restore(); }
});


test("failed provider turn retains streamed partial output with an error", async () => {
  const { store, runtime, conversation, restore } = await makeRuntime();
  try {
    runtime.executeTurn = async (_agent, _task, reply) => {
      reply.text = "A partial result was streamed.";
      throw new Error("connection lost");
    };
    await runtime.sendMessage({ conversationId: conversation.id, text: "Run work" });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(store.tasks.at(-1)?.status, "failed");
    const text = store.messages.filter((m) => m.role === "agent").at(-1)?.text ?? "";
    assert.match(text, /A partial result was streamed/);
    assert.match(text, /connection lost/);
  } finally { restore(); }
});


test("agent task plan is captured from streamed provider text and persisted as reported progress", async () => {
  process.env.MOCK_DELAY = "30";
  process.env.MOCK_PLAN = "<task_plan>\n- [completed] Inspect inputs\n- [pending] Verify output\n</task_plan>\nAwaiting access.";
  const { store, runtime, conversation, restore } = await makeRuntime();
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "Inspect the inputs and verify them" });
    await new Promise((r) => setTimeout(r, 900));
    const message = store.messages.filter((m) => m.role === "agent").at(-1);
    assert.deepEqual(message?.taskPlan, { source: "agent", ended: true, entries: [
      { title: "Inspect inputs", status: "completed" }, { title: "Verify output", status: "pending" },
    ] });
    assert.equal(message?.text, "Awaiting access.");
    await store.persist();
    const reload = new Store(store.dbFile);
    await reload.ready;
    assert.deepEqual(reload.message(message!.id)?.taskPlan, message?.taskPlan);
  } finally { restore(); delete process.env.MOCK_DELAY; delete process.env.MOCK_PLAN; }
});

test("team timeout requests cancellation, preserves failed status, and does not replay", async () => {
  const { TEAM_STEP_TIMEOUT } = await import("../src/runtime");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    let calls = 0;
    let sawAbort = false;
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    runtime.executeTurn = async (_agent, _task, _reply, _workspace, _sessionId, signal) => {
      calls++;
      signal.addEventListener("abort", () => { sawAbort = true; }, { once: true });
      await wait; // Model a provider that has not confirmed stopping yet.
      return { text: "Late response", exitCode: 0, stoppedEarly: true };
    };
    const outcome = await runtime.enqueueTaskAndWait({ agentId: agent.id, conversationId: conversation.id, title: "Team action", prompt: "Work", timeoutMs: 200 });
    assert.equal(outcome.task.status, "failed");
    assert.equal(outcome.error, TEAM_STEP_TIMEOUT);
    assert.equal(calls, 1);
    assert.equal(sawAbort, true);
    assert.ok(runtime.activeRun(agent.id), "active slot must remain occupied until provider exits");
    release();
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(store.task(outcome.task.id)?.status, "failed");
    assert.equal(store.task(outcome.task.id)?.error, TEAM_STEP_TIMEOUT);
    assert.equal(store.agent(agent.id)?.status, "error");
    assert.equal(calls, 1);
    assert.equal(runtime.activeRun(agent.id), undefined);
  } finally { restore(); }
});

test("team timeout during workspace preparation prevents provider execution", async () => {
  const { TEAM_STEP_TIMEOUT } = await import("../src/runtime");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    runtime.ensureWorkspace = async () => { await wait; return "/tmp"; };
    let calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "Should not run", exitCode: 0 }; };
    const outcome = await runtime.enqueueTaskAndWait({ agentId: agent.id, conversationId: conversation.id, title: "Slow setup", prompt: "Work", timeoutMs: 50 });
    assert.equal(outcome.error, TEAM_STEP_TIMEOUT);
    release();
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(calls, 0);
    assert.equal(store.task(outcome.task.id)?.status, "failed");
  } finally { restore(); }
});

test("a team task that times out in the queue is removed and never executed later", async () => {
  const { TEAM_STEP_TIMEOUT } = await import("../src/runtime");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const executed: string[] = [];
    runtime.executeTurn = async (_agent, task) => {
      executed.push(task.title);
      if (task.title === "First") await hold;
      return { text: "Finished", exitCode: 0 };
    };
    await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "First", prompt: "First" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const outcome = await runtime.enqueueTaskAndWait({ agentId: agent.id, conversationId: conversation.id, title: "Second", prompt: "Second", timeoutMs: 50 });
    assert.equal(outcome.error, TEAM_STEP_TIMEOUT);
    release();
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.deepEqual(executed, ["First"]);
    assert.equal(store.task(outcome.task.id)?.status, "failed");
  } finally { restore(); }
});

test("continuing tasks publish no terminal state until the final provider turn", async () => {
  const { store, runtime, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  try {
    store.updateSettings({ autoContinue: true, maxContinuations: 2, noProgressTurnLimit: 2 });
    let calls = 0;
    const states: string[] = [];
    const unsubscribe = store.bus.subscribe(event => { if (event.type === "task.upsert") states.push(event.task.status); });
    runtime.executeTurn = async () => {
      calls++;
      if (calls === 1) return { text: "First part, continuing.", exitCode: 0, stoppedEarly: true };
      await waiting;
      return { text: "Final answer.", exitCode: 0, stoppedEarly: false };
    };
    await runtime.sendMessage({ conversationId: conversation.id, text: "Complete the task" });
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal(calls, 2);
    assert.ok(!states.includes("done"), `premature terminal state: ${states.join(", ")}`);
    assert.equal(store.tasks.at(-1)?.finishedAt, undefined);
    release();
    await new Promise(resolve => setTimeout(resolve, 250));
    assert.equal(states.filter(status => status === "done").length, 1);
    assert.equal(store.tasks.at(-1)?.status, "done");
    unsubscribe();
  } finally { release(); restore(); }
});

test("workflow and runtime wait through continuations and stop for user input", async () => {
  const { WorkflowEngine } = await import("../src/workflows");
  const { store, runtime, agent, restore } = await makeRuntime();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  try {
    store.updateSettings({ autoContinue: true, maxContinuations: 2, noProgressTurnLimit: 2 });
    const calls: string[] = [];
    runtime.executeTurn = async (_agent, task) => {
      calls.push(task.title);
      if (task.title.endsWith("First") && calls.filter(v => v.endsWith("First")).length === 1) return { text: "First part", exitCode: 0, stoppedEarly: true };
      if (task.title.endsWith("First")) await gate;
      return { text: "Completed turn", exitCode: 0, stoppedEarly: false };
    };
    const workflow = store.upsertWorkflow({ id: "workflow-real-runtime", name: "Test workflow", description: "", icon: "", enabled: true,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), steps: [
        { id: "one", kind: "agent", title: "First", agentId: agent.id, next: "two" },
        { id: "two", kind: "agent", title: "Second", agentId: agent.id, next: null },
      ] });
    const engine = new WorkflowEngine(store, runtime);
    const run = await engine.run(workflow.id);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(calls.filter(v => v.endsWith("First")).length, 2);
    assert.equal(calls.filter(v => v.endsWith("Second")).length, 0);
    assert.equal(run.status, "running");
    release();
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(calls.filter(v => v.endsWith("Second")).length, 1);
    assert.equal(run.status, "done");

    const inputCalls: string[] = [];
    runtime.executeTurn = async (_agent, task) => { inputCalls.push(task.title); return { text: "Please approve this action.", exitCode: 0, needsInput: true }; };
    const blocked = await engine.run(workflow.id);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(blocked.status, "failed");
    assert.equal(inputCalls.length, 1);
    assert.match(blocked.log[0]?.output ?? "", /requested further input/);
  } finally { release(); restore(); }
});

test("team cancellation during workspace preparation prevents provider execution", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    const abort = new AbortController();
    runtime.ensureWorkspace = async () => { await hold; return "/tmp"; };
    let calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "should not run", exitCode: 0 }; };
    const pending = runtime.enqueueTaskAndWait({ agentId: agent.id, conversationId: conversation.id, title: "Slow setup", prompt: "Work", signal: abort.signal });
    await new Promise(resolve => setTimeout(resolve, 40));
    abort.abort();
    const outcome = await pending;
    assert.equal(outcome.task.status, "cancelled");
    release();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(calls, 0);
    assert.equal(store.task(outcome.task.id)?.status, "cancelled");
  } finally { release(); restore(); }
});

test("already-aborted team task is not enqueued", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    const abort = new AbortController(); abort.abort();
    const before = store.tasks.length;
    const result = await runtime.enqueueTaskAndWait({ agentId: agent.id, conversationId: conversation.id, title: "Cancelled", prompt: "Work", signal: abort.signal });
    assert.equal(result.task.status, "cancelled");
    assert.equal(store.tasks.length, before);
  } finally { restore(); }
});

test("direct cancellation during workspace preparation prevents the provider from starting", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    runtime.ensureWorkspace = async () => { await hold; return "/tmp"; };
    let calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "should not run", exitCode: 0 }; };
    const task = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Preparing", prompt: "Work" });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(store.task(task.id)?.status, "running");
    await runtime.cancelTask(task.id);
    assert.equal(store.task(task.id)?.status, "cancelled");
    release();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(calls, 0);
    assert.equal(store.task(task.id)?.status, "cancelled");
  } finally { release(); restore(); }
});

test("stopping an agent holds its slot until a non-cooperative provider exits", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    let aborted = false;
    const calls: string[] = [];
    const events: string[] = [];
    const unsubscribe = store.bus.subscribe(event => { if (event.type === "run.finished" && event.agentId === agent.id) events.push(event.status); });
    runtime.executeTurn = async (_agent, task, _reply, _workspace, _sessionId, signal) => {
      calls.push(task.title);
      if (task.title === "First") {
        signal.addEventListener("abort", () => { aborted = true; }, { once: true });
        await hold;
      }
      return { text: "Completed", exitCode: 0 };
    };
    const first = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "First", prompt: "Work" });
    for (let i = 0; i < 100 && calls.length === 0; i++) await new Promise(resolve => setTimeout(resolve, 10));
    runtime.stopAgent(agent.id);
    assert.equal(aborted, true);
    assert.equal(store.task(first.id)?.status, "cancelled");
    assert.ok(runtime.activeRun(agent.id));
    assert.equal(events.length, 0, "do not announce provider exit prematurely");
    await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Second", prompt: "Work" });
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.deepEqual(calls, ["First"]);
    release();
    for (let i = 0; i < 100 && calls.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(calls, ["First", "Second"]);
    assert.equal(store.task(first.id)?.status, "cancelled");
    assert.equal(events.filter(status => status === "stopped").length, 1);
    unsubscribe();
  } finally { release(); restore(); }
});

test("workspace preparation failures are recorded instead of leaving a task running", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    runtime.ensureWorkspace = async () => { throw new Error("disk unavailable"); };
    let calls = 0;
    runtime.executeTurn = async () => { calls++; return { text: "should not run", exitCode: 0 }; };
    const task = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Setup failure", prompt: "Work" });
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(store.task(task.id)?.status, "failed");
    assert.match(store.task(task.id)?.error ?? "", /Workspace preparation failed: disk unavailable/);
    assert.equal(store.agent(agent.id)?.status, "error");
    assert.equal(calls, 0);
  } finally { restore(); }
});

test("explicit retries preserve the original task and cannot duplicate active retries", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    const original = store.upsertTask({ id: "failed-original", agentId: agent.id, conversationId: conversation.id, title: "Send report", prompt: "Send report", status: "failed", priority: 11, createdAt: new Date().toISOString(), finishedAt: new Date().toISOString(), error: "Provider disconnected after send", continuations: 0, noProgressTurns: 0 });
    const saved = structuredClone(original);
    const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
    runtime.executeTurn = async () => { await hold; return { text: "Finished", exitCode: 0 }; };
    await assert.rejects(dispatch({ type: "task.retry", id: original.id }, deps), /requires confirmation/);
    const retry = await dispatch({ type: "task.retry", id: original.id, confirmed: true }, deps) as typeof original;
    assert.notEqual(retry.id, original.id);
    assert.equal(retry.retryOfTaskId, original.id);
    assert.equal(retry.priority, original.priority);
    assert.deepEqual(store.task(original.id), saved);
    await assert.rejects(dispatch({ type: "task.retry", id: original.id, confirmed: true }, deps), /already active/);
    await assert.rejects(dispatch({ type: "task.retry", id: retry.id, confirmed: true }, deps), /Only failed or cancelled/);
    release();
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(store.task(retry.id)?.status, "done");
    assert.deepEqual(store.task(original.id), saved);
    await assert.rejects(runtime.enqueueTask({ agentId: "missing-agent", conversationId: conversation.id, title: "Missing", prompt: "Work" }), /agent not found/);
  } finally { release(); restore(); }
});

test("retry waits for the cancelled provider to actually exit", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    let started = false;
    runtime.executeTurn = async () => { started = true; await hold; return { text: "Late output", exitCode: 0 }; };
    const task = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Work", prompt: "Work" });
    for (let i = 0; i < 100 && !started; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(started, true);
    runtime.stopAgent(agent.id);
    assert.equal(store.task(task.id)?.status, "cancelled");
    const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
    await assert.rejects(dispatch({ type: "task.retry", id: task.id, confirmed: true }, deps), /still exiting/);
    release();
    await new Promise(resolve => setTimeout(resolve, 100));
    const next = await dispatch({ type: "task.retry", id: task.id, confirmed: true }, deps) as typeof task;
    assert.equal(next.retryOfTaskId, task.id);
  } finally { release(); restore(); }
});

test("agent deletion rejects queued work and waits for a cancelled provider to exit", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    let started = false;
    runtime.executeTurn = async () => { started = true; await hold; return { text: "Late result", exitCode: 0 }; };
    const first = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Active", prompt: "Work" });
    for (let i = 0; i < 100 && !started; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(started, true);
    const queued = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Queued", prompt: "Work" });
    await assert.rejects(dispatch({ type: "agent.delete", id: agent.id }, deps), /queued or active work/);
    await runtime.cancelTask(queued.id);
    await runtime.cancelTask(first.id);
    await assert.rejects(dispatch({ type: "agent.delete", id: agent.id }, deps), /queued or active work/);
    release();
    for (let i = 0; i < 100 && runtime.isAgentBusy(agent.id); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(runtime.isAgentBusy(agent.id), false);
    assert.deepEqual(await dispatch({ type: "agent.delete", id: agent.id }, deps), { ok: true });
    assert.equal(store.agent(agent.id), undefined);
    assert.equal(store.task(queued.id)?.status, "cancelled");
    await assert.rejects(runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Late", prompt: "Work" }), /agent not found/);
  } finally { release(); restore(); }
});

test("agent deletion waits for cancelled workspace preparation to finish", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    let preparing = false;
    runtime.ensureWorkspace = async () => { preparing = true; await hold; return "/tmp"; };
    const task = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Preparing", prompt: "Work" });
    for (let i = 0; i < 100 && !preparing; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(preparing, true);
    await runtime.cancelTask(task.id);
    await assert.rejects(dispatch({ type: "agent.delete", id: agent.id }, deps), /queued or active work/);
    release();
    for (let i = 0; i < 100 && runtime.isAgentBusy(agent.id); i++) await new Promise(resolve => setTimeout(resolve, 10));
    await dispatch({ type: "agent.delete", id: agent.id }, deps);
    assert.equal(store.agent(agent.id), undefined);
  } finally { release(); restore(); }
});

test("an update delayed by workspace preparation cannot recreate a deleted agent", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const { store, runtime, agent, restore } = await makeRuntime();
  const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    let preparing = false;
    runtime.ensureWorkspace = async () => { preparing = true; await hold; return "/tmp"; };
    const update = dispatch({ type: "agent.update", id: agent.id, patch: { instructions: "Updated" } }, deps);
    for (let i = 0; i < 100 && !preparing; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(preparing, true);
    await dispatch({ type: "agent.delete", id: agent.id }, deps);
    release();
    await assert.rejects(update, /removed while the update/);
    assert.equal(store.agent(agent.id), undefined);
  } finally { release(); restore(); }
});

test("cancelled late output is labeled and cannot resume an interrupted provider session", async () => {
  const { assembleConversationHistory } = await import("../src/conversation-context");
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    const sessions: (string | undefined)[] = [];
    let started = false;
    runtime.executeTurn = async (_agent, task, _reply, _workspace, sessionId) => {
      sessions.push(sessionId);
      if (task.title === "Initial") return { text: "First answer", exitCode: 0, sessionId: "old-session" };
      if (task.title === "Cancelled") { started = true; await hold; return { text: "Everything was sent successfully", exitCode: 1, stopReason: "provider error", sessionId: "late-session" }; }
      return { text: "New answer", exitCode: 0 };
    };
    const first = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Initial", prompt: "Work" });
    for (let i = 0; i < 100 && store.task(first.id)?.status !== "done"; i++) await new Promise(resolve => setTimeout(resolve, 10));
    const cancelled = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Cancelled", prompt: "Work" });
    for (let i = 0; i < 100 && !started; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(started, true);
    await runtime.cancelTask(cancelled.id);
    release();
    for (let i = 0; i < 100 && runtime.activeRun(agent.id); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(store.task(cancelled.id)?.status, "cancelled");
    assert.match(store.task(cancelled.id)?.error ?? "", /Cancellation requested/);
    const reply = store.message(store.task(cancelled.id)!.resultMessageId!);
    assert.equal(reply?.stopReason, "cancelled");
    assert.equal(reply?.stoppedEarly, true);
    await assert.rejects(runtime.keepWorking(reply!.id), /cannot be continued directly/);
    assert.match(assembleConversationHistory([reply!]).text, /Cancelled agent turn; output may be partial/);
    const next = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Next", prompt: "Work" });
    for (let i = 0; i < 100 && store.task(next.id)?.status !== "done"; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(store.task(next.id)?.status, "done");
    assert.deepEqual(sessions, [undefined, "old-session", undefined]);
  } finally { release(); restore(); }
});

test("routine agent conversations do not create transcript memories or overwrite existing notes", async () => {
  process.env.MOCK_DELAY = "20";
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    const at = new Date().toISOString();
    const pinned = { id: "user-pinned", agentId: agent.id, topic: "Important constraint", summary: "Do not change this", memoryType: "feedback" as const, sourceConversationId: conversation.id, pinned: true, createdAt: at, updatedAt: at };
    const edited = { ...pinned, id: "user-edited", topic: "Another note", pinned: false };
    store.upsertMemory(pinned); store.upsertMemory(edited);
    await runtime.sendMessage({ conversationId: conversation.id, text: "A new task" });
    await new Promise(r => setTimeout(r, 900));
    assert.equal(store.tasks.at(-1)?.status, "done");
    assert.deepEqual(store.memories.find(m => m.id === pinned.id), pinned);
    assert.deepEqual(store.memories.find(m => m.id === edited.id), edited);
    assert.equal(store.memories.filter(m => m.agentId === agent.id && m.sourceConversationId === conversation.id).length, 2);
  } finally { restore(); delete process.env.MOCK_DELAY; }
});

test("only explicit durable user notes are auto-saved, and the per-agent setting is respected", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    runtime.executeTurn = async () => ({ text: "Acknowledged.", exitCode: 0 });
    await runtime.sendMessage({
      conversationId: conversation.id,
      text: "Please remember that I prefer short, direct replies. Please help me inspect this bug too.",
    });
    const captured = store.agentMemories(agent.id);
    assert.equal(captured.length, 1);
    assert.equal(captured[0]?.memoryType, "user");
    assert.equal(captured[0]?.summary, "I prefer short, direct replies.");
    assert.equal(captured[0]?.sourceConversationId, conversation.id);
    assert.equal(captured[0]?.pinned, undefined);

    const updatedAgent = store.agent(agent.id)!;
    updatedAgent.autoMemoryEnabled = false;
    store.upsertAgent(updatedAgent);
    await runtime.sendMessage({ conversationId: conversation.id, text: "Remember that I use the metric system." });
    assert.equal(store.agentMemories(agent.id).length, 1, "disabled agents do not capture new notes");
  } finally { restore(); delete process.env.MOCK_DELAY; }
});

test("structured provider failure with zero exit fails the task and discards the session", async () => {
  const { store, runtime, conversation, restore } = await makeRuntime();
  const sessions: (string | undefined)[] = [];
  let calls = 0;
  try {
    runtime.executeTurn = async (_agent, _task, _reply, _workspace, sessionId) => {
      sessions.push(sessionId); calls++;
      return calls === 1
        ? { text: "Partial answer", sessionId: "uncertain-session", providerError: "Provider reported failure", exitCode: 0 }
        : { text: "Later reply", exitCode: 0 };
    };
    await runtime.sendMessage({ conversationId: conversation.id, text: "First" });
    await new Promise(resolve => setTimeout(resolve, 300));
    const first = store.tasks.at(-1)!;
    assert.equal(first.status, "failed");
    assert.match(first.error ?? "", /Provider reported failure/);
    assert.equal(store.message(first.resultMessageId!)?.text, "Partial answer");
    assert.equal(store.memories.some(m => m.sourceConversationId === conversation.id), false);
    await runtime.sendMessage({ conversationId: conversation.id, text: "Later" });
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.deepEqual(sessions, [undefined, undefined]);
  } finally { restore(); }
});

test("emergency switch cancels active and queued tasks and prevents direct enqueue", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void; const hold = new Promise<void>(resolve => { release = resolve; });
  let started = false, aborted = false, calls = 0;
  try {
    runtime.executeTurn = async (_a, _t, _r, _w, _s, signal) => {
      calls++; started = true; signal.addEventListener("abort", () => { aborted = true; }, { once: true });
      await hold; return { text: "Partial", exitCode: 0 };
    };
    const active = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Active", prompt: "Act" });
    for (let i = 0; i < 100 && !started; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(started, true);
    const queued = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Queued", prompt: "Act" });
    store.updateSecurityConfig({ emergencyKillSwitch: true });
    assert.equal(aborted, true); assert.equal(store.task(active.id)?.status, "cancelled"); assert.equal(store.task(queued.id)?.status, "cancelled");
    await assert.rejects(runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Blocked", prompt: "Act" }), /Kill Switch/);
    release();
    for (let i = 0; i < 100 && runtime.isAgentBusy(agent.id); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(calls, 1);
    store.updateSecurityConfig({ emergencyKillSwitch: false });
    const next = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Explicit new task", prompt: "Act" });
    for (let i = 0; i < 100 && store.task(next.id)?.status !== "done"; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(store.task(next.id)?.status, "done");
  } finally { release(); restore(); }
});

test("emergency switch during workspace preparation prevents provider execution", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let release!: () => void; const hold = new Promise<void>(resolve => { release = resolve; });
  let preparing = false, calls = 0;
  try {
    runtime.ensureWorkspace = async () => { preparing = true; await hold; return "/tmp"; };
    runtime.executeTurn = async () => { calls++; return { text: "unexpected", exitCode: 0 }; };
    const task = await runtime.enqueueTask({ agentId: agent.id, conversationId: conversation.id, title: "Preparing", prompt: "Act" });
    for (let i = 0; i < 100 && !preparing; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(preparing, true); store.updateSecurityConfig({ emergencyKillSwitch: true }); release();
    for (let i = 0; i < 100 && runtime.isAgentBusy(agent.id); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(store.task(task.id)?.status, "cancelled"); assert.equal(calls, 0);
  } finally { release(); restore(); }
});

test("workflow agent steps fail closed while the emergency switch is engaged", async () => {
  const { WorkflowEngine } = await import("../src/workflows");
  const { store, runtime, agent, restore } = await makeRuntime();
  try {
    const time = new Date().toISOString();
    const wf = store.upsertWorkflow({ id: "wf-kill-test", name: "Test", description: "", icon: "", enabled: true, createdAt: time, updatedAt: time, steps: [{ id: "act", kind: "agent", title: "Act", agentId: agent.id, next: null }] });
    store.updateSecurityConfig({ emergencyKillSwitch: true });
    const run = await new WorkflowEngine(store, runtime).run(wf.id);
    for (let i = 0; i < 100 && run.status === "running"; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(run.status, "failed"); assert.match(run.log.at(-1)?.output ?? "", /Kill Switch/);
    assert.equal(store.tasks.some(t => t.title === "Test: Act"), false);
  } finally { restore(); }
});
