import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import test from "node:test";
import { optimizeMessageForAgent, estimateMessageTokens } from "@opencrew/contracts";
import { AgentRuntime, Store, TeamOrchestrator } from "@opencrew/core";

test("prompt preparation preserves user constraints, code, formatting and ambiguity", () => {
  const samples = [
    "Please deploy to staging. Please do not deploy to production.",
    "Maybe delete the file, but ask me first. Do not change tests.",
    "Please do not run tests before finishing; run them after approval.",
    "Keep 'maybe' and 'very' in this exact message.",
    "```python\nif ready:\n    print(  'x'  )\n```\nUse this exactly.",
    "  first line\n\n  second line\n",
    "@Forge inspect src/api.ts and use https://example.com/a?x=1",
    "不要删除数据库。请先确认。",
    "Send 2 messages. Do not send 2 messages without approval.",
  ];
  for (const text of samples) {
    const result = optimizeMessageForAgent(text);
    assert.equal(result.optimizedText, text);
    assert.equal(result.applied, false);
    assert.equal(result.savedTokens, 0);
    assert.equal(result.rawTokens, estimateMessageTokens(text));
  }
});

test("AgentRuntime.sendMessage preserves typed messages for standalone and team agents", async () => {
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  const dir = mkdtempSync(join(os.tmpdir(), "opencrew-opt-"));
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    await runtime.init();
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    const agent = await runtime.createAgent({
      name: "Atlas",
      role: "Engineer",
      provider: "grok",
      model: "grok-3",
    });
    const conv = runtime.ensureDm(agent.id);

    const verbosePrompt =
      "Hello! Could you please help me inspect packages/core/src/runtime.ts in order to reduce memory leaks, and make sure you run tests before finishing, thank you so much!";
    const msg = await runtime.sendMessage({
      conversationId: conv.id,
      text: verbosePrompt,
    });

    assert.equal(msg.promptOptimization, undefined);
    assert.equal(msg.text, verbosePrompt);

    // Verify the task receives the original prompt
    const task = store.tasks.find((t) => t.messageId === msg.id);
    assert.ok(task, "expected task queued for message");
    assert.equal(task!.prompt, msg.text);

    // Verify skipOptimize leaves verbatim message untouched
    const verbatim = "Hey please keep this verbatim text.";
    const rawMsg = await runtime.sendMessage({
      conversationId: conv.id,
      text: verbatim,
      skipOptimize: true,
    });
    assert.equal(rawMsg.text, verbatim);
    assert.equal(rawMsg.promptOptimization, undefined);

    // Verify team channel @mention preserves mention routing and message text
    const seTeam = store.teams.find((t) => t.domain === "software-engineering") ?? store.teams[0];
    assert.ok(seTeam);
    const teamMsg = await runtime.sendMessage({
      conversationId: seTeam!.conversationId,
      text: "Hey @Forge, please inspect src/api.ts in order to fix the retry race condition thanks!",
    });
    assert.equal(teamMsg.promptOptimization, undefined);
    assert.ok(teamMsg.text.includes("@Forge"));
    assert.ok(teamMsg.text.includes("src/api.ts"));

    for (const t of store.tasks) {
      await runtime.cancelTask(t.id).catch(() => undefined);
    }
  } finally {
    process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});
