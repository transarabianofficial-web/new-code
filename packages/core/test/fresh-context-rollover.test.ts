import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Message } from "@opencrew/contracts";
import { AgentRuntime } from "../src/runtime";
import { Store } from "../src/store";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("direct chat automatically rolls over near 80 percent and keeps the complete prior transcript accessible", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-fresh-rollover-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces"), autoContinue: false });
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({ name: "Ledger Agent", provider: "ollama", model: "qwen3:8b" });
    const original = runtime.ensureDm(agent.id);
    original.title = "Ledger reconciliation";
    store.upsertConversation(original);

    const at = new Date().toISOString();
    const historicalUser: Message = {
      id: "rollover-history-user", conversationId: original.id, role: "user", authorId: "me", authorName: "You",
      text: "Preserve the read-only ledger workflow. Never alter the original ledger.",
      steps: [], attachments: [], queued: false, createdAt: at, reactions: {},
    };
    const historicalAgent: Message = {
      id: "rollover-history-agent", conversationId: original.id, role: "agent", authorId: agent.id, authorName: agent.name,
      text: "Confirmed: I will preserve the read-only ledger workflow.", steps: [], attachments: [], queued: false, createdAt: at, reactions: {},
      usage: { provider: "ollama", model: "qwen3:8b", inputTokens: 110_000, outputTokens: 300, cachedTokens: 0, costUsd: 0, durationMs: 10 },
    };
    store.upsertMessage(historicalUser);
    store.upsertMessage(historicalAgent);

    const prompts: string[] = [];
    runtime.executeTurn = async (currentAgent, task, reply) => {
      prompts.push(runtime.buildPrompt(currentAgent, task, reply));
      return { text: "Acknowledged.", exitCode: 0 };
    };

    const first = await runtime.sendMessage({ conversationId: original.id, text: "Continue with the next reconciliation step." });
    assert.notEqual(first.conversationId, original.id, "a near-full direct conversation starts a new context");
    const fresh = store.conversation(first.conversationId)!;
    assert.equal(fresh.rolloverFromConversationId, original.id);
    assert.equal(fresh.archived, false);
    assert.equal(store.message(first.id)?.conversationId, fresh.id);
    assert.equal(store.conversationMessages(original.id).length, 2, "the full original transcript remains unchanged");
    assert.equal(store.conversationMessages(original.id)[0]?.text, historicalUser.text);

    // An in-flight send from a stale client still converges on the same fresh chat.
    const second = await runtime.sendMessage({ conversationId: original.id, text: "And verify the final totals." });
    assert.equal(second.conversationId, fresh.id);
    assert.ok(store.conversationMessages(fresh.id).some((message) => message.id === first.id));
    assert.ok(store.conversationMessages(fresh.id).some((message) => message.id === second.id));
    assert.ok(store.tasks.filter((task) => task.messageId === first.id || task.messageId === second.id).every((task) => task.conversationId === fresh.id));

    const emptyFresh = store.upsertConversation({
      id: "manual-fresh-chat", kind: "dm", title: "Manual fresh chat", agentIds: [agent.id], memberIds: ["me"],
      pinned: false, archived: false, unread: 0, createdAt: new Date(Date.now() + 1).toISOString(), sortIndex: store.conversations.length,
    });
    const firstMessageInFreshChat = await runtime.sendMessage({ conversationId: emptyFresh.id, text: "Start a separate short task." });
    assert.equal(firstMessageInFreshChat.conversationId, emptyFresh.id, "an empty thread does not immediately roll over");

    const deadline = Date.now() + 3_000;
    while (Date.now() < deadline && (runtime.activeCount > 0 || store.tasks.some((task) => ["queued", "running"].includes(task.status)))) await pause(20);
    assert.ok(prompts.some((prompt) => /Preserve the read-only ledger workflow/.test(prompt)), "fresh context carries a bounded, labelled excerpt from the earlier chat");

    await store.persist();
    const reloaded = new Store(store.dbFile);
    await reloaded.ready;
    assert.equal(reloaded.conversation(fresh.id)?.rolloverFromConversationId, original.id);
    assert.equal(reloaded.conversationMessages(original.id).length, 2);
    assert.equal(reloaded.conversationMessages(original.id)[0]?.text, historicalUser.text);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
