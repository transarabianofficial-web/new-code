import type { ProviderAccount, ProviderId } from "@opencrew/contracts";
import { providerDescriptor } from "@opencrew/contracts";
import { AnthropicHttpAdapter } from "./anthropic-http";
import { ClaudeAdapter } from "./claude";
import { CodexAdapter } from "./codex";
import { GeminiAdapter } from "./gemini";
import { GrokAdapter } from "./grok";
import { OpenAiHttpAdapter } from "./openai-http";
import { OpenCodeAdapter } from "./opencode";
import { QwenAdapter } from "./qwen";
import type { ProviderAdapter } from "./types";

export * from "./types";
export * from "./mcp-config";
export * from "./acp";
export * from "./acp-command";
export * from "./cli-utils";
export * from "./anthropic-http";
export * from "./gemini";
export * from "./claude";
export * from "./codex";
export * from "./qwen";
export * from "./grok";
export * from "./openai-http";
export * from "./opencode";
export * from "./opencode-runtime";
export * from "./opencode-acp";
export * from "./provider-safety";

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

/** Construct native HTTP adapters from provider metadata and the selected account. */
export function adapterFor(provider: ProviderId, options: AdapterOptions = {}): ProviderAdapter {
  const existing = staticAdapters.get(provider);
  if (existing) return existing;

  const descriptor = providerDescriptor(provider);
  const account = options.account;
  const ownsCustomEndpoint = provider === "openai-compatible" && Boolean(account?.baseUrl?.trim());
  const envKey = descriptor.apiKeyEnv && !ownsCustomEndpoint ? process.env[descriptor.apiKeyEnv] : undefined;
  const apiKey = (account?.apiKey && !account.apiKey.startsWith("••••") ? account.apiKey : undefined)
    ?? envKey
    ?? (provider === "openai-compatible" && !ownsCustomEndpoint ? options.settings?.openAiApiKey ?? process.env.OPENAI_API_KEY : undefined);

  const endpointOverride = provider === "ollama"
    ? options.settings?.ollamaUrl ?? process.env.OLLAMA_URL
    : provider === "lmstudio"
      ? options.settings?.lmStudioUrl ?? process.env.LMSTUDIO_URL
      : provider === "openai-compatible"
        ? account?.baseUrl ?? options.settings?.openAiBaseUrl ?? process.env.OPENAI_BASE_URL
        : undefined;
  const baseUrl = account?.baseUrl?.trim() || endpointOverride || descriptor.apiBaseUrl;

  if (descriptor.transport === "anthropic-http") {
    return new AnthropicHttpAdapter(baseUrl ?? "https://api.anthropic.com/v1", apiKey);
  }
  if (provider === "acp") {
    return new OpenAiHttpAdapter(
      "acp",
      options.settings?.openAiBaseUrl ?? process.env.OPENAI_BASE_URL ?? "http://127.0.0.1:11434/v1",
      apiKey,
    );
  }
  if (descriptor.transport === "openai-http") {
    const fallback = provider === "openai-compatible" ? "https://api.openai.com/v1" : "";
    const headers: Record<string, string> = provider === "openrouter"
      ? { "http-referer": "https://opencrew.ai", "x-title": "OpenCrew" }
      : {};
    return new OpenAiHttpAdapter(provider, baseUrl ?? fallback, apiKey, headers);
  }
  throw new Error(`Provider ${provider} does not use a direct HTTP adapter`);
}

export function isCliProvider(provider: ProviderId): boolean {
  const descriptor = providerDescriptor(provider);
  return descriptor.transport === "cli-json" || descriptor.transport === "cli-text";
}
