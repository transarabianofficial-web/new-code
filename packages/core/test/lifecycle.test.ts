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
  const script = join(binDir, "opencode");
  await writeFile(
    script,
    `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a.includes("--version")) { console.log("1.0.0-test"); process.exit(0); }
if (a[0] === "run") {
  console.log(JSON.stringify({ type: "text", part: { text: "Working on it. Would you like me to continue?" }, sessionID: "s1" }));
  setTimeout(() => process.exit(0), Number(process.env.MOCK_DELAY ?? 50));
} else process.exit(0);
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
  const agent = await runtime.createAgent({ name: "Atlas", provider: "opencode", model: "opencode/big-pickle" });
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
    assert.equal(message?.stoppedEarly, true);
    assert.ok(message?.text.includes("Would you like me to continue?"));
  } finally {
    restore();
    delete process.env.MOCK_DELAY;
  }
});
