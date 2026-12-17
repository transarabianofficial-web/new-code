import assert from "node:assert/strict";
import test from "node:test";
import type { Message } from "@opencrew/contracts";
import { assembleConversationHistory } from "../src/conversation-context";

function msg(id: string, role: "user" | "agent", text: string): Message {
  return { id, role, text, conversationId: "c", authorId: role, authorName: role, steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} };
}

test("bounded history preserves early user constraints and explicitly reports omissions", () => {
  const messages = [msg("first", "user", "Never publish without approval."), ...Array.from({ length: 25 }, (_, i) => msg(`a${i}`, "agent", `update ${i}`)), msg("last", "user", "x".repeat(4300) + "DO NOT DELETE")];
  const history = assembleConversationHistory(messages);
  assert.ok(history.text.includes("Never publish without approval."));
  assert.ok(history.text.includes("DO NOT DELETE"));
  assert.equal(history.omittedMessages, 6);
  assert.equal(history.truncatedMessages, 1);
  assert.match(history.text, /Context is incomplete: 6 earlier message\(s\) omitted and 1 message\(s\) shortened/);
  assert.match(history.text, /\[313 characters omitted from this message\]/);
});

test("small histories remain intact without an omission warning", () => {
  const result = assembleConversationHistory([msg("1", "user", "no deletions"), msg("2", "agent", "understood")]);
  assert.equal(result.omittedMessages, 0); assert.equal(result.truncatedMessages, 0);
  assert.ok(result.text.includes("no deletions")); assert.doesNotMatch(result.text, /Context is incomplete/);
});

test("local search recovers relevant older user instructions in chronological order", () => {
  const messages = [
    msg("first", "user", "General project briefing"),
    msg("a", "user", "General design guidance"),
    msg("b", "user", "General formatting guidance"),
    msg("constraint", "user", "For invoice reconciliation never alter the ledger."),
    ...Array.from({ length: 25 }, (_, i) => msg(`later${i}`, "agent", `unrelated update ${i}`)),
    msg("last", "user", "The invoice reconciliation must be read only."),
  ];
  const history = assembleConversationHistory(messages, "Review invoice reconciliation");
  assert.match(history.text, /Retrieved earlier user message/);
  assert.ok(history.text.indexOf("never alter the ledger") < history.text.indexOf("must be read only"));
  assert.equal(history.omittedMessages, 6);
});

test("search is scoped to user messages and remains bounded", () => {
  const messages = [msg("a", "user", "one"), msg("b", "user", "two"), msg("c", "user", "three"),
    ...Array.from({ length: 12 }, (_, i) => msg(`u${i}`, "user", `invoice constraint ${i}`)),
    msg("agent-secret", "agent", "invoice agent unverified claim"),
    ...Array.from({ length: 21 }, (_, i) => msg(`recent${i}`, "agent", `recent ${i}`))];
  const result = assembleConversationHistory(messages, "invoice");
  assert.equal((result.text.match(/Retrieved earlier user message/g) ?? []).length, 3);
  assert.doesNotMatch(result.text, /invoice agent unverified claim/);
  assert.match(result.text, /Context is incomplete/);
});
