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
    tokenRouterBaseUrl?: string;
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
    const apiKey = usableAccountKey(options.account) ?? process.env.OPENROUTER_API_KEY;
    return new OpenAiHttpAdapter(
      "openrouter",
      "https://openrouter.ai/api/v1",
      apiKey,
      apiKey ? undefined : "Add an OpenRouter API key in Settings to use this provider.",
    );
  }
  if (provider === "groq") {
    const apiKey = usableAccountKey(options.account) ?? process.env.GROQ_API_KEY;
    return new OpenAiHttpAdapter(
      "groq",
      "https://api.groq.com/openai/v1",
      apiKey,
      apiKey ? undefined : "Add a Groq API key in Settings to use this provider.",
    );
  }
  if (provider === "nvidia") {
    const apiKey = usableAccountKey(options.account) ?? process.env.NVIDIA_API_KEY;
    return new OpenAiHttpAdapter(
      "nvidia",
      "https://integrate.api.nvidia.com/v1",
      apiKey,
      apiKey ? undefined : "Add an NVIDIA API key in Settings to use this provider.",
    );
  }
  if (provider === "deepseek") {
    const apiKey = usableAccountKey(options.account) ?? process.env.DEEPSEEK_API_KEY;
    return new OpenAiHttpAdapter(
      "deepseek",
      process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com",
      apiKey,
      apiKey ? undefined : "Add a DeepSeek API key in Settings to use this provider.",
    );
  }
  if (provider === "glm") {
    const apiKey = usableAccountKey(options.account) ?? process.env.GLM_API_KEY;
    return new OpenAiHttpAdapter(
      "glm",
      process.env.GLM_BASE_URL ?? "https://open.bigmodel.cn/api/paas/v4",
      apiKey,
      apiKey ? undefined : "Add a GLM API key in Settings to use this provider.",
    );
  }
  if (provider === "tokenrouter") {
    const apiKey = usableAccountKey(options.account) ?? process.env.TOKENROUTER_API_KEY;
    return new OpenAiHttpAdapter(
      "tokenrouter",
      options.settings?.tokenRouterBaseUrl ?? process.env.TOKENROUTER_BASE_URL ?? "https://api.tokenrouter.io/v1",
      apiKey,
      apiKey ? undefined : "Add a TokenRouter API key in Settings to use this provider.",
    );
  }
  if (provider === "cloudflare") {
    const accountId = options.account?.accountId?.trim() || process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const apiKey = usableAccountKey(options.account) ?? process.env.CLOUDFLARE_API_TOKEN;
    const configurationError = !accountId
      ? "Add your Cloudflare Account ID in Settings to use Workers AI."
      : !apiKey
        ? "Add a Cloudflare API token in Settings to use Workers AI."
        : undefined;
    const baseUrl = accountId
      ? `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1`
      : "";
    return new OpenAiHttpAdapter("cloudflare", baseUrl, apiKey, configurationError);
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

function usableAccountKey(account: ProviderAccount | undefined): string | undefined {
  const value = account?.apiKey?.trim();
  return value && !value.startsWith("••••") ? value : undefined;
}

export function isCliProvider(provider: ProviderId): boolean {
  return staticAdapters.has(provider);
}
