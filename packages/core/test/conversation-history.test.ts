import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@opencrew/contracts";
import { Store } from "../src/store";
import { dispatch } from "../../../apps/server/src/server";

test("conversation history pages saved messages without crossing conversations or losing live inserts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "conversation-history-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  const at = new Date().toISOString();
  for (const id of ["a", "b"]) store.upsertConversation({ id, kind: "dm", title: id, agentIds: [], memberIds: [], pinned: false, archived: false, unread: 0, createdAt: at, sortIndex: 0 });
  const message = (id: string, conversationId: string, text = id): Message => ({ id, conversationId, role: "user", authorId: "me", authorName: "You", text, steps: [], attachments: [], queued: false, createdAt: at, reactions: {} });
  for (let i = 0; i < 123; i++) { store.upsertMessage(message(`a-${i}`, "a")); if (i % 10 === 0) store.upsertMessage(message(`b-${i}`, "b")); }
  const deps = { store } as unknown as Parameters<typeof dispatch>[1];
  const page = (beforeId?: string) => dispatch({ type: "conversation.history", id: "a", beforeId }, deps) as Promise<{ messages: Message[]; beforeId: string | null }>;
  const first = await page();
  assert.equal(first.messages.length, 50); assert.equal(first.messages[0]?.id, "a-73"); assert.equal(first.beforeId, "a-73");
  store.upsertMessage(message("a-live", "a"));
  const second = await page(first.beforeId!);
  assert.equal(second.messages.length, 50); assert.equal(second.messages[0]?.id, "a-23");
  const third = await page(second.beforeId!);
  assert.equal(third.messages.length, 23); assert.equal(third.messages[0]?.id, "a-0"); assert.equal(third.beforeId, null);
  assert.deepEqual([...third.messages, ...second.messages, ...first.messages].map(m => m.id), Array.from({ length: 123 }, (_, i) => `a-${i}`));
  assert.equal((await page()).messages.at(-1)?.id, "a-live");
  await assert.rejects(page("b-0"), /cursor no longer exists/);
  await assert.rejects(dispatch({ type: "conversation.history", id: "missing" }, deps), /not found/);
  await store.persist();
  const reload = new Store(join(dir, "db.json")); await reload.ready;
  assert.equal(reload.conversationMessages("a").length, 124);
});

test("history page byte limits are explicit and never truncate saved messages", async () => {
  const dir = await mkdtemp(join(tmpdir(), "conversation-history-size-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  const at = new Date().toISOString();
  store.upsertConversation({ id: "a", kind: "dm", title: "a", agentIds: [], memberIds: [], pinned: false, archived: false, unread: 0, createdAt: at, sortIndex: 0 });
  const message = (id: string, text: string): Message => ({ id, conversationId: "a", role: "user", authorId: "me", authorName: "You", text, steps: [], attachments: [], queued: false, createdAt: at, reactions: {} });
  store.upsertMessage(message("older", "older"));
  store.upsertMessage(message("oversize", "x".repeat(512 * 1024)));
  store.upsertMessage(message("recent", "recent"));
  const deps = { store } as unknown as Parameters<typeof dispatch>[1];
  const page = await dispatch({ type: "conversation.history", id: "a" }, deps) as { messages: Message[]; beforeId: string | null; omittedCount: number };
  assert.deepEqual(page.messages.map(m => m.id), ["older", "recent"]);
  assert.equal(page.beforeId, null);
  assert.equal(page.omittedCount, 1);
  assert.equal(store.message("oversize")?.text.length, 512 * 1024);
  store.upsertMessage(message("mid-one", "x".repeat(300 * 1024)));
  store.upsertMessage(message("mid-two", "y".repeat(300 * 1024)));
  const bounded = await dispatch({ type: "conversation.history", id: "a" }, deps) as { messages: Message[]; beforeId: string };
  assert.deepEqual(bounded.messages.map(m => m.id), ["mid-two"]);
  assert.equal(bounded.beforeId, "mid-two");
  const earlier = await dispatch({ type: "conversation.history", id: "a", beforeId: bounded.beforeId }, deps) as { messages: Message[]; beforeId: string };
  assert.deepEqual(earlier.messages.map(m => m.id), ["older", "recent", "mid-one"]);
  assert.equal(earlier.beforeId, null);
  assert.equal((earlier as { omittedCount?: number }).omittedCount, 1);
});

test("pages containing only oversized messages still advance to older history", async () => {
  const dir = await mkdtemp(join(tmpdir(), "conversation-oversized-pages-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  const at = new Date().toISOString();
  store.upsertConversation({ id: "a", kind: "dm", title: "a", agentIds: [], memberIds: [], pinned: false, archived: false, unread: 0, createdAt: at, sortIndex: 0 });
  const message = (id: string, text: string): Message => ({ id, conversationId: "a", role: "user", authorId: "me", authorName: "You", text, steps: [], attachments: [], queued: false, createdAt: at, reactions: {} });
  store.upsertMessage(message("older", "kept"));
  const large = "x".repeat(512 * 1024);
  for (let i = 0; i < 51; i++) store.upsertMessage(message(`large-${i}`, large));
  const deps = { store } as unknown as Parameters<typeof dispatch>[1];
  const first = await dispatch({ type: "conversation.history", id: "a" }, deps) as { messages: Message[]; beforeId: string; omittedCount: number };
  assert.equal(first.omittedCount, 50); assert.deepEqual(first.messages, []); assert.equal(first.beforeId, "large-1");
  const second = await dispatch({ type: "conversation.history", id: "a", beforeId: first.beforeId }, deps) as { messages: Message[]; beforeId: string | null; omittedCount: number };
  assert.equal(second.omittedCount, 1); assert.equal(second.beforeId, null); assert.deepEqual(second.messages.map(m => m.id), ["older"]);
  assert.equal(store.conversationMessages("a").length, 52);
});

test("fresh chats preserve prior transcripts and include labelled memory from earlier chats", async () => {
  const dir = await mkdtemp(join(tmpdir(), "conversation-fresh-context-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const { AgentRuntime } = await import("../src/runtime");
  const runtime = new AgentRuntime(store);
  const agent = await runtime.createAgent({ name: "Memory Agent", provider: "openrouter", model: "deepseek/deepseek-r1:free" });
  const earlier = runtime.ensureDm(agent.id);
  earlier.title = "Earlier research chat";
  earlier.archived = true;
  store.upsertConversation(earlier);
  const at = new Date().toISOString();
  const oldMessage: Message = {
    id: "earlier-user-message", conversationId: earlier.id, role: "user", authorId: "me", authorName: "You",
    text: "Remember that the prototype must preserve the read-only ledger workflow.", steps: [], attachments: [], queued: false, createdAt: at, reactions: {},
  };
  store.upsertMessage(oldMessage);
  store.upsertMemory({
    id: "remembered-rule", agentId: agent.id, topic: "Ledger workflow",
    summary: "The prototype must preserve the read-only ledger workflow.", sourceConversationId: earlier.id,
    createdAt: at, updatedAt: at,
  });
  const fresh = store.upsertConversation({
    ...earlier, id: "fresh-context", title: "Fresh chat", archived: false,
    createdAt: new Date(Date.now() + 1).toISOString(), sortIndex: 1,
  });
  const task: import("@opencrew/contracts").AgentTask = {
    id: "fresh-task", agentId: agent.id, conversationId: fresh.id, title: "Continue", prompt: "Continue the prototype",
    status: "queued", priority: 0, createdAt: at, continuations: 0, noProgressTurns: 0,
  };
  const reply: Message = {
    id: "fresh-reply", conversationId: fresh.id, role: "agent", authorId: agent.id, authorName: agent.name,
    text: "", steps: [], attachments: [], queued: false, createdAt: at, reactions: {},
  };
  const prompt = runtime.buildPrompt(agent, task, reply);
  assert.match(prompt, /Earlier chats with this agent \(historical, partial and unverified/);
  assert.match(prompt, /Earlier research chat · archived/);
  assert.match(prompt, /preserve the read-only ledger workflow/);
  assert.match(prompt, /Persistent notes are unverified context/);
  assert.match(prompt, /source Earlier research chat/);
  assert.equal(store.conversationMessages(earlier.id)[0]?.text, oldMessage.text, "starting fresh does not rewrite the prior transcript");
  assert.equal(store.conversationMessages(fresh.id).length, 0);
});
