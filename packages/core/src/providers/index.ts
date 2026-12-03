import type { ProviderAccount, ProviderId } from "@opencrew/contracts";
import { ClaudeAdapter } from "./claude";
import { CodexAdapter } from "./codex";
import { GeminiAdapter } from "./gemini";
import { GrokAdapter } from "./grok";
import { OpenAiHttpAdapter } from "./openai-http";
import { OpenCodeAdapter } from "./opencode";
import { QwenAdapter } from "./qwen";
import type { ProviderAdapter } from "./types";

export * from "./types";
export * from "./acp";
export * from "./opencode";
export * from "./opencode-runtime";
export * from "./opencode-acp";
export * from "./gemini";
export * from "./claude";
export * from "./codex";
export * from "./qwen";
export * from "./grok";
export * from "./openai-http";

const staticAdapters = new Map<ProviderId, ProviderAdapter>([
  ["opencode", new OpenCodeAdapter()],
  ["gemini", new GeminiAdapter()],
  ["claude", new ClaudeAdapter()],
  ["codex", new CodexAdapter()],
  ["qwen", new QwenAdapter()],
  ["grok", new GrokAdapter()],
]);

export interface AdapterOptions {
  account?: ProviderAccount;
  settings?: {
    ollamaUrl?: string;
    lmStudioUrl?: string;
    openAiBaseUrl?: string;
    openAiApiKey?: string;
  };
}

/**
 * Resolve the adapter for a provider. HTTP providers need runtime config (base URL/key),
 * so they're constructed per-call; CLI providers are singletons.
 */
export function adapterFor(provider: ProviderId, options: AdapterOptions = {}): ProviderAdapter {
  const existing = staticAdapters.get(provider);
  if (existing) return existing;

  if (provider === "openrouter") {
    return new OpenAiHttpAdapter(
      "openrouter",
      "https://openrouter.ai/api/v1",
      options.account?.apiKey ?? process.env.OPENROUTER_API_KEY,
    );
  }
  if (provider === "ollama") {
    return new OpenAiHttpAdapter("ollama", options.settings?.ollamaUrl ?? "http://127.0.0.1:11434/v1");
  }
  if (provider === "lmstudio") {
    return new OpenAiHttpAdapter("lmstudio", options.settings?.lmStudioUrl ?? "http://127.0.0.1:1234/v1");
  }
  if (provider === "openai-compatible") {
    return new OpenAiHttpAdapter(
      "openai-compatible",
      options.settings?.openAiBaseUrl ?? process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
      options.account?.apiKey ?? options.settings?.openAiApiKey ?? process.env.OPENAI_API_KEY,
    );
  }
  // "acp" is handled by the AcpRunner in the runtime, not a plain adapter.
  return staticAdapters.get("opencode")!;
}

export function isCliProvider(provider: ProviderId): boolean {
  return staticAdapters.has(provider);
}
