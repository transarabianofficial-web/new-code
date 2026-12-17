import type { Message } from "@opencrew/contracts";
import MiniSearch from "minisearch";

const SEARCH_STOP_WORDS = new Set("the and for with from this that your you are was have has had not but can all our use using into what when how please task make should could would will then than they their them about which there these those do does did its its own".split(" "));

/** Bounded context with explicit loss accounting; no automatic summarization. */
export function assembleConversationHistory(messages: Message[], query = ""): {
  text: string; omittedMessages: number; truncatedMessages: number;
} {
  const recent = messages.slice(-20);
  const earlier = messages.slice(0, Math.max(0, messages.length - recent.length));
  // Preserve the earliest user instructions when they fall outside the recent window.
  const retainedEarlier = earlier.filter((m) => m.role === "user").slice(0, 3);
  // Search only prior user messages in this conversation, locally and within a
  // fixed budget. Search results are historical context, not verified facts.
  const retained = new Set(retainedEarlier);
  const candidates = earlier.slice(-500).filter((m) => m.role === "user" && !retained.has(m));
  const terms = (query.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
    .filter((word) => !SEARCH_STOP_WORDS.has(word)).slice(0, 32);
  const matches = new Set<Message>();
  if (terms.length && candidates.length) {
    const search = new MiniSearch<{ id: number; text: string }>({ fields: ["text"] });
    search.addAll(candidates.map((message, id) => ({ id, text: message.text.slice(0, 8_000) })));
    for (const hit of search.search(terms.join(" "), { combineWith: "OR" }).slice(0, 3)) {
      const candidate = candidates[Number(hit.id)];
      if (candidate) matches.add(candidate);
    }
  }
  // Preserve original order so later user corrections follow older instructions.
  const selected = [...earlier.filter((m) => retained.has(m) || matches.has(m)), ...recent];
  const omittedMessages = messages.length - selected.length;
  let truncatedMessages = 0;
  const parts = selected.map((message) => {
    const limit = message.role === "user" ? 4_000 : 2_000;
    let text = message.text;
    if (text.length > limit) {
      truncatedMessages++;
      const head = Math.ceil(limit / 2), tail = Math.floor(limit / 2);
      text = `${text.slice(0, head)}\n[${text.length - limit} characters omitted from this message]\n${text.slice(-tail)}`;
    }
    const warning = message.role === "agent" && message.stopReason === "cancelled"
      ? "[Cancelled agent turn; output may be partial or produced after cancellation and is not evidence of completion] "
      : "";
    return `${matches.has(message) ? "[Retrieved earlier user message; check for later corrections] " : ""}${warning}${message.authorName}: ${text}`;
  });
  const warning = omittedMessages || truncatedMessages
    ? `Context is incomplete: ${omittedMessages} earlier message(s) omitted and ${truncatedMessages} message(s) shortened. Do not assume missing instructions; ask the user for relevant missing details when necessary.`
    : "";
  return { text: [warning, ...parts].filter(Boolean).join("\n\n"), omittedMessages, truncatedMessages };
}
