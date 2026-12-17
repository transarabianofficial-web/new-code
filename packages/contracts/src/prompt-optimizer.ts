import type { MessageOptimization } from "./domain";

export type PromptIntent =
  | "fix"
  | "build"
  | "review"
  | "analyze"
  | "automate"
  | "explain"
  | "deploy"
  | "research"
  | "edit"
  | "general";

export function estimateMessageTokens(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 4));
}

export function inferMessageIntent(text: string): PromptIntent {
  const lower = text.toLowerCase();
  if (/\b(fix|debug|bug|error|issue|broken|crash|fail|resolve|patch|timeout)\b/.test(lower)) return "fix";
  if (/\b(build|create|implement|add|scaffold|generate|make|write)\b/.test(lower)) return "build";
  if (/\b(review|audit|inspect|check|verify|validate|lint|test|security)\b/.test(lower)) return "review";
  if (/\b(analyze|compare|reconcile|calculate|metric|sql|csv|report|summarize|forecast)\b/.test(lower)) return "analyze";
  if (/\b(automate|click|browser|desktop|workflow|schedule|scrape|record)\b/.test(lower)) return "automate";
  if (/\b(deploy|release|publish|docker|ship|ci\/cd|build)\b/.test(lower)) return "deploy";
  if (/\b(research|find|search|look up|explore|discover)\b/.test(lower)) return "research";
  if (/\b(edit|update|refactor|rename|change|modify|optimize|clean)\b/.test(lower)) return "edit";
  if (/\b(explain|why|how|what is|describe|clarify)\b/.test(lower)) return "explain";
  return "general";
}

/**
 * Keep user intent and formatting intact. Token counts are rough estimates, not
 * provider tokenization. Runtime context assembly removes redundant copies
 * instead of paraphrasing or dropping instructions.
 */
export function optimizeMessageForAgent(
  rawText: string,
  options?: {
    agentName?: string;
    agentRole?: string;
    agentSkills?: string[];
    enabled?: boolean;
  },
): MessageOptimization {
  const rawTokens = estimateMessageTokens(rawText);
  return {
    applied: false,
    optimizedText: rawText,
    rawTokens,
    optimizedTokens: rawTokens,
    savedTokens: 0,
    savingsPct: 0,
    intent: inferMessageIntent(rawText),
    techniques: [],
  };
}
