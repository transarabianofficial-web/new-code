import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@opencrew/contracts";
import { Store } from "../src/store";

test("conversation-local history indexes serve bounded pages and stay coherent after updates/replacements", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-history-index-"));
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  const at = new Date().toISOString();
  store.upsertConversation({
    id: "large", kind: "dm", title: "Large history", agentIds: [], memberIds: [],
    pinned: false, archived: false, unread: 0, createdAt: at, sortIndex: 0,
  });
  const message = (id: string, conversationId: string, text = id): Message => ({
    id, conversationId, role: "user", authorId: "me", authorName: "You", text,
    steps: [], attachments: [], queued: false, createdAt: at, reactions: {},
  });
  const history = Array.from({ length: 20_000 }, (_, index) => message(`large-${index}`, "large"));
  store.replaceConversationMessages("large", history);

  const page = store.conversationMessageWindow("large", "large-19000", 50);
  assert.equal(page.messages.length, 50);
  assert.equal(page.messages[0]?.id, "large-18950");
  assert.equal(page.messages.at(-1)?.id, "large-18999");
  assert.equal(page.hasMore, true);
  assert.equal(store.message("large-19000")?.id, "large-19000");

  const edited = { ...store.message("large-19999")!, text: "Updated most recent message" };
  store.upsertMessage(edited);
  assert.equal(store.conversationMessages("large").at(-1)?.text, "Updated most recent message");
  store.replaceConversationMessages("large", history.slice(-10));
  assert.equal(store.conversationMessages("large").length, 10);
  assert.equal(store.message("large-19999")?.text, "large-19999", "replacement rebuilds message and position indexes");
});
