import type { ModelOption, ProviderAccount, ProviderId } from "@opencrew/contracts";
import {
  isFreeModelName,
  modelsForProvider as builtinModelsForProvider,
  providerDescriptor,
  PROVIDERS,
} from "@opencrew/contracts";
import { adapterFor } from "./providers";
import { listGeminiModels } from "./providers/gemini";
import { listAnthropicModels } from "./providers/anthropic-http";
import { listOpenCodeModels, openCodeLoggedIn } from "./providers/opencode";
import { listOpenAiModels } from "./providers/openai-http";
import type { Store } from "./store";
import { id, now } from "./util";

/** Account pools retain the configured fill-first or least-used selection strategy. */
export class AccountPool {
  constructor(private readonly store: Store) {}

  accountsFor(provider: ProviderId): ProviderAccount[] {
    return this.store.accounts
      .filter((account) => account.provider === provider)
      .sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt));
  }

  select(provider: ProviderId): ProviderAccount | undefined {
    const accounts = this.accountsFor(provider).filter((account) => account.status !== "error" && account.status !== "needs-login");
    if (accounts.length === 0) return undefined;
    if (this.store.settings.accountPoolStrategy === "spread") {
      return [...accounts].sort((a, b) => (a.usage?.usedPct ?? 0) - (b.usage?.usedPct ?? 0))[0];
    }
    return accounts[0];
  }

  markLimited(accountId: string, resetAt?: string): void {
    const account = this.store.account(accountId);
    if (!account) return;
    account.status = "limited";
    account.statusMessage = resetAt ? `Limit reached. Resets ${resetAt}` : "Limit reached";
    account.usage = { ...(account.usage ?? { usedPct: 100 }), usedPct: 100, resetAt };
    this.store.upsertAccount(account);
  }

  async refreshStatuses(): Promise<void> {
    for (const descriptor of PROVIDERS) {
      const accounts = this.accountsFor(descriptor.id);
      if (accounts.length === 0 || descriptor.transport === "acp") continue;
      for (const account of accounts) {
        const hasUnauthenticatedCustomEndpoint = descriptor.id === "openai-compatible" && Boolean(account.baseUrl?.trim());
        const hasKey = Boolean(account.apiKey || (!hasUnauthenticatedCustomEndpoint && descriptor.apiKeyEnv && process.env[descriptor.apiKeyEnv]));
        const status: { installed: boolean; version?: string; detail?: string } = await adapterFor(descriptor.id, { account }).detect().catch(() => ({ installed: false }));
        if (descriptor.authKind === "api-key" && !hasKey && !hasUnauthenticatedCustomEndpoint) {
          account.status = "needs-login";
          account.statusMessage = `Add a key for ${descriptor.name}`;
        } else if (descriptor.authKind === "none" || descriptor.authKind === "local") {
          account.status = status.installed ? "connected" : "needs-login";
          account.statusMessage = status.installed ? status.version : status.detail;
        } else {
          account.status = status.installed ? "connected" : "error";
          account.statusMessage = status.version ?? status.detail;
        }
        this.store.upsertAccount(account);
      }
    }
    const opencodeAccounts = this.accountsFor("opencode");
    if (opencodeAccounts.length > 0 && (await openCodeLoggedIn())) {
      for (const account of opencodeAccounts) {
        if (account.status === "needs-login") {
          account.status = "connected";
          this.store.upsertAccount(account);
        }
      }
    }
  }

  ensureDefaultAccounts(): void {
    for (const descriptor of PROVIDERS) {
      if (this.accountsFor(descriptor.id).length > 0) continue;
      if (descriptor.id === "openai-compatible" || descriptor.id === "lmstudio" || descriptor.id === "acp") continue;
      const account: ProviderAccount = {
        id: id("acct"),
        provider: descriptor.id,
        label: descriptor.name,
        kind: descriptor.authKind === "api-key" ? "api-key" : descriptor.authKind === "local" || descriptor.authKind === "none" ? "none" : "oauth",
        priority: 0,
        status: descriptor.apiKeyEnv && process.env[descriptor.apiKeyEnv] ? "connected" : "unknown",
        createdAt: now(),
      };
      this.store.upsertAccount(account);
    }
  }
}

export async function providerStatuses(): Promise<
  { provider: ProviderId; installed: boolean; version?: string; binaryPath?: string; detail?: string }[]
> {
  return Promise.all(PROVIDERS.map(async (descriptor) => {
    if (descriptor.transport === "acp") {
      return { provider: descriptor.id, installed: true, detail: "Configure a command per agent" };
    }
    if (descriptor.transport === "openai-http" || descriptor.transport === "anthropic-http") {
      if (descriptor.authKind === "local") {
        const status = await adapterFor(descriptor.id).detect().catch(() => ({ installed: false }));
        return { provider: descriptor.id, ...status };
      }
      const hasEnvironmentKey = Boolean(descriptor.apiKeyEnv && process.env[descriptor.apiKeyEnv]);
      return {
        provider: descriptor.id,
        installed: true,
        detail: hasEnvironmentKey ? "Direct API integration available" : "Add an API key in Provider Accounts",
      };
    }
    const status = await adapterFor(descriptor.id).detect().catch(() => ({ installed: false }));
    return { provider: descriptor.id, ...status };
  }));
}

function openSourceModel(idValue: string): boolean {
  return /deepseek|qwen|llama|gemma|mistral|nemotron|gpt-oss|glm|phi|codestral/i.test(idValue);
}

export async function modelsForProvider(
  provider: ProviderId,
  account?: ProviderAccount,
): Promise<{ id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[]> {
  if (provider === "opencode") return listOpenCodeModels();
  if (provider === "gemini") return listGeminiModels();
  const descriptor = providerDescriptor(provider);
  const builtins: ModelOption[] = [...builtinModelsForProvider(provider)];
  const mergeWithBuiltins = (live: { id: string; name: string }[]) => {
    const seen = new Set(builtins.map((model) => model.id.toLowerCase()));
    const merged: { id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[] = builtins.map((model) => ({
      id: model.id,
      name: model.name,
      free: model.free,
      openSource: model.openSource,
      description: model.description,
    }));
    for (const model of live) {
      if (seen.has(model.id.toLowerCase())) continue;
      seen.add(model.id.toLowerCase());
      merged.unshift({
        id: model.id,
        name: model.name,
        free: provider === "ollama" || provider === "lmstudio" || isFreeModelName(model.id),
        openSource: provider === "ollama" || provider === "lmstudio" || openSourceModel(model.id),
      });
    }
    return merged;
  };

  const ownsCustomEndpoint = provider === "openai-compatible" && Boolean(account?.baseUrl?.trim());
  const apiKey = account?.apiKey && !account.apiKey.startsWith("••••")
    ? account.apiKey
    : !ownsCustomEndpoint && descriptor.apiKeyEnv ? process.env[descriptor.apiKeyEnv] : undefined;
  const baseUrl = account?.baseUrl?.trim()
    || (provider === "openai-compatible" ? process.env.OPENAI_BASE_URL : undefined)
    || (provider === "ollama" ? process.env.OLLAMA_URL ?? "http://127.0.0.1:11434/v1" : undefined)
    || (provider === "lmstudio" ? process.env.LMSTUDIO_URL ?? "http://127.0.0.1:1234/v1" : undefined)
    || descriptor.apiBaseUrl;

  if (descriptor.transport === "anthropic-http") {
    const live = await listAnthropicModels(baseUrl ?? "https://api.anthropic.com/v1", apiKey);
    return mergeWithBuiltins(live);
  }
  if (descriptor.transport === "openai-http" && baseUrl) {
    // Remote providers that require a key retain their curated/free catalog when no
    // account is configured. An explicitly configured compatible endpoint may be
    // unauthenticated, as is common for local vLLM/llama.cpp/LocalAI servers.
    const hasUnauthenticatedCustomEndpoint = provider === "openai-compatible" && Boolean(account?.baseUrl?.trim() || process.env.OPENAI_BASE_URL?.trim());
    if (descriptor.authKind === "api-key" && !apiKey && !hasUnauthenticatedCustomEndpoint) return mergeWithBuiltins([]);
    const extraHeaders: Record<string, string> = provider === "openrouter"
      ? { "http-referer": "https://opencrew.ai", "x-title": "OpenCrew" }
      : {};
    const live = await listOpenAiModels(baseUrl, apiKey, extraHeaders);
    // Groq's /models endpoint also includes transcription, speech, and guard models.
    const chatModels = provider === "groq"
      ? live.filter(({ id: modelId }) => !/(?:whisper|orpheus|prompt.?guard)/i.test(modelId))
      : live;
    return mergeWithBuiltins(chatModels);
  }
  return mergeWithBuiltins([]);
}
