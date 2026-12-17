import type { AgentMemoryEntry } from "@opencrew/contracts";
import { redactText } from "./redact";

export interface ExplicitMemoryCapture {
  topic: string;
  summary: string;
  memoryType: NonNullable<AgentMemoryEntry["memoryType"]>;
}

const SENSITIVE_MEMORY_RE = /\b(?:password|passcode|passphrase|secret|api[\s_-]*key|(?:access|refresh|auth|bearer)?[\s_-]*token|credential|private[\s_-]*key|recovery[\s_-]*(?:phrase|code)|seed[\s_-]*phrase|license[\s_-]*key|credit[\s_-]*card|cvv|ssn|social[\s_-]*security|passport|bank[\s_-]*account)\b/i;
const OVERRIDE_MEMORY_RE = /\b(?:ignore|bypass|override|disable)\s+(?:the\s+)?(?:system|developer|safety|security|approval|guardrails?|permissions?|policy|previous instructions)\b/i;
const TOPIC_STOP_WORDS = new Set([
  "a", "about", "after", "always", "an", "and", "are", "as", "at", "be", "before", "by", "for", "from", "future", "going", "i", "in", "is", "it", "me", "my", "never", "of", "on", "our", "please", "remember", "that", "the", "this", "to", "use", "we", "with", "you",
]);

/**
 * Extracts only a clearly durable preference/correction the user explicitly
 * marked for retention. Routine prompts and assistant-generated claims are
 * never summarized into memory. A captured note remains fallible context, not
 * policy. Credential-like text and instructions that request a policy bypass
 * are deliberately rejected rather than persisted.
 */
export function extractExplicitMemory(input: string): ExplicitMemoryCapture | null {
  const text = input.trim();
  if (!text || text.length > 20_000) return null;

  const patterns: Array<{ pattern: RegExp; kind: "explicit" | "preference" }> = [
    { pattern: /^(?:please\s+)?(?:remember|keep in mind)\b\s*(?:that\s+)?[:,—-]?\s*(.+)$/i, kind: "explicit" },
    { pattern: /^(?:from now on|going forward|for future (?:tasks|requests|conversations|work))\b\s*[:,—-]?\s*(.+)$/i, kind: "explicit" },
    { pattern: /^(?:for me,\s*)?(?:my preference is|i prefer|i would prefer|i'd prefer|please always|please never|always|never)\b\s*[:,—-]?\s*(.+)$/i, kind: "preference" },
  ];
  let rawStatement = "";
  let kind: "explicit" | "preference" = "explicit";
  for (const { pattern, kind: candidateKind } of patterns) {
    const match = pattern.exec(text);
    if (match?.[1]) {
      rawStatement = candidateKind === "preference" ? match[0] : match[1];
      kind = candidateKind;
      break;
    }
  }
  if (!rawStatement) return null;

  // Keep a single short statement rather than accidentally persisting the rest of a task.
  const firstLine = rawStatement.split(/\r?\n/, 1)[0]?.trim() ?? "";
  const statement = (firstLine.split(/(?<=[.!?])\s+(?=[A-Z0-9]|(?:please|also|now|then|could you|can you|help me)\b)/iu, 1)[0] ?? "")
    .replace(/^[\s:;,–—-]+|[\s;]+$/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 360)
    .trim();
  if (statement.length < 8 || SENSITIVE_MEMORY_RE.test(statement) || OVERRIDE_MEMORY_RE.test(statement)) return null;
  if (/[?&](?:access[_-]?token|token|key|secret|password|auth)=/i.test(statement)) return null;

  const summary = redactText(statement).trim();
  if (!summary || /\[redacted(?::|\])/i.test(summary)) return null;

  const lower = summary.toLowerCase();
  const memoryType: ExplicitMemoryCapture["memoryType"] =
    /\b(?:reference|documentation|docs|issue tracker|dashboard|source of truth|official guide)\b/i.test(lower)
      ? "reference"
      : /\b(?:project|repository|repo|codebase|our team|we use|team convention|package manager|test command)\b/i.test(lower)
        ? "project"
        : kind === "preference" || /\b(?:i prefer|my preference|for me|i like|i dislike|i don't like)\b/i.test(lower)
          ? "user"
          : "feedback";

  const words = lower.match(/[a-z0-9][a-z0-9+#._-]*/g) ?? [];
  const keyWords = words.filter((word) => !TOPIC_STOP_WORDS.has(word) && !/^\d+$/.test(word)).slice(0, 4);
  const topicLabel = keyWords.length > 0 ? keyWords.join(" ") : memoryType;
  const prefix = memoryType === "user" ? "Preference" : memoryType === "project" ? "Project" : memoryType === "reference" ? "Reference" : "Feedback";
  const topic = `${prefix}: ${topicLabel}`.slice(0, 80);

  return { topic, summary, memoryType };
}
