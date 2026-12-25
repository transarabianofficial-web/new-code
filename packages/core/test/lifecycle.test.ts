import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store";
import { AgentRuntime } from "../src/runtime";
import type { Agent, AgentTask, Message } from "@opencrew/contracts";

async function makeRuntime() {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-life-"));
  const binDir = join(dir, "bin");
  await import("node:fs/promises").then((fs) => fs.mkdir(binDir, { recursive: true }));
  const script = join(binDir, process.platform === "win32" ? "opencode.js" : "opencode");
  await writeFile(
    script,
    `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a.includes("--version")) { console.log("1.0.0-test"); process.exit(0); }
if (a[0] === "run") {
  console.log(JSON.stringify({ type: "text", part: { text: "Working on it. Would you like me to continue?" }, sessionID: "s1" }));
  setTimeout(() => process.exit(Number(process.env.MOCK_EXIT_CODE ?? 0)), Number(process.env.MOCK_DELAY ?? 50));
} else process.exit(0);
`,
  );
  if (process.platform === "win32") {
    await writeFile(join(binDir, "opencode.cmd"), '@echo off\r\nnode "%~dp0opencode.js" %*\r\n', "utf8");
  } else {
    await chmod(script, 0o755);
  }
  const oldPath = process.env.PATH;
  const pathDelimiter = process.platform === "win32" ? ";" : ":";
  process.env.PATH = `${binDir}${pathDelimiter}${oldPath ?? ""}`;
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces"), autoContinue: false });
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const agent = await runtime.createAgent({ name: "Atlas", provider: "opencode", model: "opencode/big-pickle" });
  const conversation = runtime.ensureDm(agent.id);
  return { store, runtime, agent, conversation, restore: () => { process.env.PATH = oldPath; } };
}

test("Groq and Cloudflare account credentials are selected for actual agent HTTP runs", async () => {
  const originalFetch = globalThis.fetch;
  const requests: { url: string; method: string; authorization: string | null; model?: string }[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as { model?: string } : undefined;
    requests.push({
      url,
      method,
      authorization: new Headers(init?.headers).get("authorization"),
      model: body?.model,
    });
    if (method === "GET") return new Response(JSON.stringify({ data: [] }), { status: 200 });
    const event = { choices: [{ delta: { content: "Hello from the test adapter." } }] };
    return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  }) as typeof fetch;

  const root = await mkdtemp(join(tmpdir(), "opencrew-http-runtime-"));
  const scenarios = [
    {
      provider: "groq" as const,
      model: "llama-3.3-70b-versatile",
      apiKey: "gsk-runtime-test",
      baseUrl: "https://api.groq.com/openai/v1",
    },
    {
      provider: "cloudflare" as const,
      model: "@cf/meta/llama-3.1-8b-instruct",
      apiKey: "cf-runtime-test",
      accountId: "cf-runtime-account",
      baseUrl: "https://api.cloudflare.com/client/v4/accounts/cf-runtime-account/ai/v1",
    },
  ];

  try {
    for (const scenario of scenarios) {
      const scenarioDir = join(root, scenario.provider);
      await mkdir(scenarioDir, { recursive: true });
      const store = new Store(join(scenarioDir, "db.json"));
      await store.ready;
      store.updateSettings({ workspacesRoot: join(scenarioDir, "workspaces"), autoContinue: false });
      store.upsertAccount({
        id: `acct-${scenario.provider}`,
        provider: scenario.provider,
        label: scenario.provider,
        kind: "api-key",
        apiKey: scenario.apiKey,
        ...(scenario.accountId ? { accountId: scenario.accountId } : {}),
        priority: 0,
        status: "connected",
        createdAt: new Date(0).toISOString(),
      });
      const runtime = new AgentRuntime(store);
      await runtime.init();
      const agent = await runtime.createAgent({ name: scenario.provider, provider: scenario.provider, model: scenario.model });
      const conversation = runtime.ensureDm(agent.id);
      await runtime.sendMessage({ conversationId: conversation.id, text: "Reply with a short greeting." });

      const deadline = Date.now() + 4_000;
      while (store.tasks.at(-1)?.status !== "done" && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const task = store.tasks.at(-1);
      assert.equal(task?.status, "done", `${scenario.provider} run error: ${task?.error ?? "timed out"}`);
      const providerRequests = requests.filter((request) => request.url.startsWith(scenario.baseUrl));
      assert.deepEqual(providerRequests.map((request) => ({
        url: request.url,
        method: request.method,
        authorization: request.authorization,
        model: request.model,
      })), [
        {
          url: `${scenario.baseUrl}/models`,
          method: "GET",
          authorization: `Bearer ${scenario.apiKey}`,
          model: undefined,
        },
        {
          url: `${scenario.baseUrl}/chat/completions`,
          method: "POST",
          authorization: `Bearer ${scenario.apiKey}`,
          model: scenario.model,
        },
      ]);
    }
  } finally {
    globalThis.fetch = originalFetch;
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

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
    const resultMessage = task?.resultMessageId
      ? store.messages.find((candidate) => candidate.id === task.resultMessageId)
      : undefined;
    assert.equal(
      task?.status,
      "cancelled",
      `Unexpected task state: ${task?.error ?? task?.status ?? "missing task"}; output=${resultMessage?.text ?? "none"}; steps=${JSON.stringify(resultMessage?.steps ?? [])}`,
    );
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
    assert.equal(
      task?.status,
      "done",
      `Unexpected task state: ${task?.error ?? task?.status ?? "missing task"}; output=${message?.text ?? "none"}; steps=${JSON.stringify(message?.steps ?? [])}`,
    );
    assert.equal(message?.stoppedEarly, true);
    assert.ok(message?.text.includes("Would you like me to continue?"));
  } finally {
    restore();
    delete process.env.MOCK_DELAY;
  }
});

test("workflow run conversations stay archived and isolate context between runs", async () => {
  const { store, runtime, agent, restore } = await makeRuntime();
  try {
    const first = runtime.ensureRunConversation(agent.id, "workflow-run-one", "Daily report");
    const firstAgain = runtime.ensureRunConversation(agent.id, "workflow-run-one", "Daily report");
    const second = runtime.ensureRunConversation(agent.id, "workflow-run-two", "Daily report");
    assert.equal(firstAgain.id, first.id);
    assert.notEqual(second.id, first.id);
    assert.equal(first.archived, true);
    assert.equal(second.archived, true);

    store.upsertMessage({
      id: "workflow_context_isolation_message",
      conversationId: first.id,
      role: "user",
      authorId: "me",
      authorName: "You",
      text: "Only this run should see this context.",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: new Date().toISOString(),
      reactions: {},
    });
    assert.equal(store.conversationMessages(first.id).length, 1);
    assert.equal(store.conversationMessages(second.id).length, 0);
  } finally {
    restore();
  }
});

test("fresh-context task sessions use task-specific null-delimited provider keys", async () => {
  const { runtime, agent, conversation, restore } = await makeRuntime();
  try {
    const task: AgentTask = {
      id: "scheduled_session_one",
      agentId: agent.id,
      conversationId: conversation.id,
      title: "Scheduled work",
      prompt: "Review the daily queue.",
      status: "queued",
      priority: 0,
      createdAt: new Date().toISOString(),
      freshContext: true,
      continuations: 0,
      noProgressTurns: 0,
    };
    const separator = String.fromCharCode(0);
    const conversationKey = runtime.sessionKey(agent.id, conversation.id);
    const taskKey = runtime.taskSessionKey(agent.id, task);
    assert.equal(taskKey, `${conversationKey}${separator}task:${task.id}`);
    assert.notEqual(taskKey, runtime.taskSessionKey(agent.id, { ...task, id: "scheduled_session_two" }));
    assert.equal(runtime.taskSessionKey(agent.id, { ...task, freshContext: false }), conversationKey);
  } finally {
    restore();
  }
});

test("fresh scheduled-task prompts isolate prior chat but retain same-task output for continuation", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    const stamp = new Date().toISOString();
    store.upsertMessage({
      id: "manual_context_input",
      conversationId: conversation.id,
      role: "user",
      authorId: "me",
      authorName: "You",
      text: "Private manual conversation context.",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: stamp,
      reactions: {},
    });
    store.upsertMessage({
      id: "manual_context_reply",
      conversationId: conversation.id,
      role: "agent",
      authorId: agent.id,
      authorName: agent.name,
      text: "A manual answer.",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: stamp,
      reactions: {},
    });

    const scheduledTask: AgentTask = {
      id: "scheduled_context_task",
      agentId: agent.id,
      conversationId: conversation.id,
      title: "Scheduled work",
      prompt: "Review the daily queue.",
      status: "done",
      priority: 0,
      createdAt: stamp,
      freshContext: true,
      continuations: 0,
      noProgressTurns: 0,
    };
    store.upsertTask(scheduledTask);
    const scheduledReply: Message = {
      id: "scheduled_context_reply",
      conversationId: conversation.id,
      role: "agent",
      authorId: agent.id,
      authorName: agent.name,
      text: "Scheduled-only report content.",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: stamp,
      reactions: {},
      taskId: scheduledTask.id,
    };
    store.upsertMessage(scheduledReply);

    const manualTask: AgentTask = {
      ...scheduledTask,
      id: "manual_followup_task",
      prompt: "Follow up on the manual conversation.",
      freshContext: false,
    };
    const manualReply = { ...scheduledReply, id: "manual_followup_reply", text: "" };
    const manualPrompt = runtime.buildPrompt(agent, manualTask, manualReply);
    assert.match(manualPrompt, /Private manual conversation context/);
    assert.match(manualPrompt, /A manual answer/);
    assert.doesNotMatch(manualPrompt, /Scheduled-only report content/);

    const continuationTask = { ...scheduledTask, continuations: 1 };
    const continuationPrompt = runtime.buildPrompt(agent, continuationTask, { ...scheduledReply, id: "next_reply", text: "" });
    assert.doesNotMatch(continuationPrompt, /Private manual conversation context/);
    assert.match(continuationPrompt, /Scheduled-only report content/);
  } finally {
    restore();
  }
});

test("independent agents run concurrently while each agent's queued messages stay single-flight", async () => {
  process.env.MOCK_DELAY = "5000";
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  let secondAgent: Agent | undefined;
  try {
    secondAgent = await runtime.createAgent({ name: "Scout", provider: "opencode", model: "opencode/big-pickle" });
    const secondConversation = runtime.ensureDm(secondAgent.id);
    await Promise.all([
      runtime.sendMessage({ conversationId: conversation.id, text: "First agent task" }),
      runtime.sendMessage({ conversationId: secondConversation.id, text: "Second agent task" }),
    ]);

    const deadline = Date.now() + 3_000;
    while (runtime.activeCount < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(runtime.activeCount, 2, "unrelated agents should not wait for one another");
    assert.equal(store.tasks.filter((task) => task.status === "running").length, 2);

    await runtime.sendMessage({ conversationId: conversation.id, text: "Queue behind the first task" });
    assert.equal(store.tasks.filter((task) => task.agentId === agent.id && task.status === "running").length, 1);
    assert.equal(store.tasks.filter((task) => task.agentId === agent.id && task.status === "queued").length, 1);
  } finally {
    runtime.stopAgent(agent.id);
    if (secondAgent) runtime.stopAgent(secondAgent.id);
    await new Promise((resolve) => setTimeout(resolve, 250));
    restore();
    delete process.env.MOCK_DELAY;
  }
});

test("the queue bounds global provider concurrency while preserving pending work", async () => {
  process.env.MOCK_DELAY = "5000";
  const { store, runtime, agent, restore } = await makeRuntime();
  const agents = [agent];
  try {
    for (let index = 2; index <= 5; index += 1) {
      agents.push(await runtime.createAgent({ name: `Agent ${index}`, provider: "opencode", model: "opencode/big-pickle" }));
    }
    await Promise.all(agents.map(async (candidate, index) => {
      const conversation = runtime.ensureDm(candidate.id);
      await runtime.sendMessage({ conversationId: conversation.id, text: `Concurrent task ${index + 1}` });
    }));

    const deadline = Date.now() + 3_000;
    while (runtime.activeCount < 4 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(runtime.activeCount, 4);
    assert.equal(store.tasks.filter((task) => task.status === "running").length, 4);
    assert.equal(store.tasks.filter((task) => task.status === "queued").length, 1);
  } finally {
    for (const task of store.tasks.filter((candidate) => candidate.status === "queued")) await runtime.cancelTask(task.id);
    for (const candidate of agents) runtime.stopAgent(candidate.id);
    await new Promise((resolve) => setTimeout(resolve, 250));
    restore();
    delete process.env.MOCK_DELAY;
  }
});

test("provider refusals are classified as failures rather than resumable early stops", async () => {
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  runtime.executeTurn = async () => ({
    text: "I cannot help with that request.",
    exitCode: 0,
    stoppedEarly: true,
    stopReason: "refusal",
  });
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "A request the provider refuses" });
    const deadline = Date.now() + 3_000;
    while (["queued", "running"].includes(store.tasks.at(-1)?.status ?? "") && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const task = store.tasks.at(-1);
    const reply = task?.resultMessageId ? store.message(task.resultMessageId) : undefined;
    assert.equal(task?.status, "failed");
    assert.equal(task?.error, "The provider refused this request");
    assert.equal(reply?.stoppedEarly, false);
    assert.match(reply?.text ?? "", /cannot help/);
  } finally {
    restore();
  }
});

test("provider non-zero exit codes with partial output are recorded as failures", async () => {
  process.env.MOCK_DELAY = "30";
  process.env.MOCK_EXIT_CODE = "1";
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "Run that may fail" });
    const deadline = Date.now() + 3_000;
    while (["queued", "running"].includes(store.tasks.at(-1)?.status ?? "") && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const task = store.tasks.at(-1);
    assert.equal(task?.status, "failed");
    assert.equal(task?.error, "Exit code 1");
  } finally {
    restore();
    delete process.env.MOCK_DELAY;
    delete process.env.MOCK_EXIT_CODE;
  }
});

test("deleting an agent cancels active and queued work without resurrecting the agent", async () => {
  process.env.MOCK_DELAY = "5000";
  const { store, runtime, agent, conversation, restore } = await makeRuntime();
  try {
    await runtime.sendMessage({ conversationId: conversation.id, text: "Active before deletion" });
    await runtime.sendMessage({ conversationId: conversation.id, text: "Queued before deletion" });
    runtime.stopAgent(agent.id);
    assert.equal(store.removeAgent(agent.id), true);

    const deadline = Date.now() + 3_000;
    while (store.tasks.some((task) => task.status === "queued" || task.status === "running") && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(store.agent(agent.id), undefined);
    assert.deepEqual(store.tasks.map((task) => task.status), ["cancelled", "cancelled"]);
  } finally {
    runtime.stopAgent(agent.id);
    restore();
    delete process.env.MOCK_DELAY;
  }
});
