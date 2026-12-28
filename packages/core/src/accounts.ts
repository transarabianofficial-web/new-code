import type { ModelOption, ProviderAccount, ProviderId } from "@opencrew/contracts";
import { modelsForProvider as builtinModelsForProvider, PROVIDERS } from "@opencrew/contracts";
import { adapterFor } from "./providers";
import { listGeminiModels } from "./providers/gemini";
import { listOpenCodeModels, openCodeLoggedIn } from "./providers/opencode";
import { listOpenAiModels } from "./providers/openai-http";
import type { Store } from "./store";
import { id, now } from "./util";

/**
 * Account pool. OpenCrew supports up to 100 accounts per provider with two strategies:
 *  - fill-first: keep using the first healthy account until it is limited.
 *  - spread: pick the account with the most headroom.
 */
export class AccountPool {
  constructor(private readonly store: Store) {}

  accountsFor(provider: ProviderId): ProviderAccount[] {
    return this.store.accounts
      .filter((a) => a.provider === provider)
      .sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt));
  }

  select(provider: ProviderId): ProviderAccount | undefined {
    const descriptor = PROVIDERS.find((entry) => entry.id === provider);
    const accounts = this.accountsFor(provider).filter((account) => {
      if (account.status === "error" || account.status === "needs-login") return false;
      if (descriptor?.authKind === "api-key" && (!account.apiKey || account.apiKey.startsWith("••••"))) return false;
      if (descriptor?.accountIdRequired && !account.accountId?.trim()) return false;
      return true;
    });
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
      const adapter = adapterFor(descriptor.id);
      if (descriptor.transport === "cli-json" || descriptor.transport === "cli-text") {
        const status = await adapter.detect().catch(() => ({ installed: false as boolean, version: undefined as string | undefined, detail: undefined as string | undefined }));
        const accounts = this.accountsFor(descriptor.id);
        if (accounts.length === 0) continue;
        for (const account of accounts) {
          if (descriptor.authKind === "none") {
            account.status = status.installed ? "connected" : "needs-login";
            account.statusMessage = status.installed ? status.version : status.detail;
          } else if (account.kind === "api-key" && !account.apiKey) {
            account.status = "needs-login";
          }
          this.store.upsertAccount(account);
        }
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
      if (descriptor.id === "openai-compatible" || descriptor.id === "lmstudio") continue;
      const account: ProviderAccount = {
        id: id("acct"),
        provider: descriptor.id,
        label: descriptor.name,
        kind: descriptor.authKind === "api-key" ? "api-key" : descriptor.authKind === "local" || descriptor.authKind === "none" ? "none" : "oauth",
        priority: 0,
        status: "unknown",
        createdAt: now(),
      };
      this.store.upsertAccount(account);
    }
  }
}

export async function providerStatuses(accounts: readonly ProviderAccount[] = []): Promise<
  { provider: ProviderId; installed: boolean; version?: string; binaryPath?: string; detail?: string }[]
> {
  const accountFor = (descriptor: (typeof PROVIDERS)[number]) => {
    const candidates = accounts.filter((account) => account.provider === descriptor.id);
    const hasKey = (account: ProviderAccount) => Boolean(account.apiKey && !account.apiKey.startsWith("••••"));
    return candidates.find((account) => hasKey(account) && (!descriptor.accountIdRequired || Boolean(account.accountId?.trim())))
      ?? candidates.find((account) => Boolean(account.accountId?.trim()))
      ?? candidates.find(hasKey);
  };
  return Promise.all(
    PROVIDERS.map(async (descriptor) => {
      if (descriptor.transport === "openai-http") {
        const account = accountFor(descriptor);
        const envKey = descriptor.apiKeyEnv ? process.env[descriptor.apiKeyEnv] : undefined;
        const envAccountId = descriptor.accountIdEnv ? process.env[descriptor.accountIdEnv] : undefined;
        if (descriptor.authKind === "api-key" && !account?.apiKey && !envKey) {
          return { provider: descriptor.id, installed: false, detail: `Add ${descriptor.name} credentials in Settings` };
        }
        if (descriptor.accountIdRequired && !account?.accountId && !envAccountId) {
          return { provider: descriptor.id, installed: false, detail: `Add ${descriptor.accountIdLabel ?? "account ID"} in Settings` };
        }
        const adapter = adapterFor(descriptor.id, { account });
        const status = await adapter.detect().catch(() => ({ installed: false }));
        return { provider: descriptor.id, ...status };
      }
      if (descriptor.transport === "acp") {
        return { provider: descriptor.id, installed: true, detail: "Configure a command per agent" };
      }
      const adapter = adapterFor(descriptor.id);
      const status = await adapter.detect().catch(() => ({ installed: false }));
      return { provider: descriptor.id, ...status };
    }),
  );
}

export async function modelsForProvider(
  provider: ProviderId,
  account?: ProviderAccount,
  fetcher: typeof fetch = fetch,
): Promise<{ id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[]> {
  if (provider === "opencode") return listOpenCodeModels();
  if (provider === "gemini") return listGeminiModels();

  const builtins: ModelOption[] = [...builtinModelsForProvider(provider)];
  const mergeWithBuiltins = (live: { id: string; name: string }[]) => {
    const seen = new Set(builtins.map((m) => m.id.toLowerCase()));
    const merged: { id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[] = builtins.map((m) => ({
      id: m.id,
      name: m.name,
      free: m.free,
      openSource: m.openSource,
      description: m.description,
    }));
    for (const model of live) {
      if (seen.has(model.id.toLowerCase())) continue;
      seen.add(model.id.toLowerCase());
      merged.unshift({
        id: model.id,
        name: model.name,
        free: provider === "ollama" || provider === "lmstudio" || (provider === "openrouter" && model.id.endsWith(":free")),
        openSource: provider === "ollama" || provider === "lmstudio" || provider === "cloudflare" || /deepseek|qwen|llama|gemma|mistral|nemotron|gpt-oss/i.test(model.id),
      });
    }
    return merged;
  };
  const credential = usableApiKey(account);

  if (provider === "ollama") {
    return mergeWithBuiltins(await listOpenAiModels(process.env.OLLAMA_URL ?? "http://127.0.0.1:11434/v1", undefined, fetcher));
  }
  if (provider === "lmstudio") {
    return mergeWithBuiltins(await listOpenAiModels(process.env.LMSTUDIO_URL ?? "http://127.0.0.1:1234/v1", undefined, fetcher));
  }
  if (provider === "openrouter") {
    const key = credential ?? process.env.OPENROUTER_API_KEY;
    if (!key) return mergeWithBuiltins([]);
    const live = await listOpenAiModels("https://openrouter.ai/api/v1", key, fetcher);
    return mergeWithBuiltins(live.filter((model) => model.id.endsWith(":free")).slice(0, 30));
  }
  if (provider === "groq") {
    const key = credential ?? process.env.GROQ_API_KEY;
    if (!key) return mergeWithBuiltins([]);
    return mergeWithBuiltins(await listOpenAiModels("https://api.groq.com/openai/v1", key, fetcher));
  }
  if (provider === "nvidia") {
    const key = credential ?? process.env.NVIDIA_API_KEY;
    if (!key) return mergeWithBuiltins([]);
    return mergeWithBuiltins(await listOpenAiModels("https://integrate.api.nvidia.com/v1", key, fetcher));
  }
  if (provider === "deepseek") {
    const key = credential ?? process.env.DEEPSEEK_API_KEY;
    if (!key) return mergeWithBuiltins([]);
    return mergeWithBuiltins(await listOpenAiModels(process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com", key, fetcher));
  }
  if (provider === "glm") {
    const key = credential ?? process.env.GLM_API_KEY;
    if (!key) return mergeWithBuiltins([]);
    return mergeWithBuiltins(await listOpenAiModels(process.env.GLM_BASE_URL ?? "https://open.bigmodel.cn/api/paas/v4", key, fetcher));
  }
  if (provider === "tokenrouter") {
    const key = credential ?? process.env.TOKENROUTER_API_KEY;
    if (!key) return mergeWithBuiltins([]);
    return mergeWithBuiltins(await listOpenAiModels(process.env.TOKENROUTER_BASE_URL ?? "https://api.tokenrouter.io/v1", key, fetcher));
  }
  if (provider === "cloudflare") {
    const key = credential ?? process.env.CLOUDFLARE_API_TOKEN;
    const accountId = account?.accountId?.trim() || process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    if (!key || !accountId) return mergeWithBuiltins([]);
    const baseUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1`;
    return mergeWithBuiltins(await listOpenAiModels(baseUrl, key, fetcher));
  }
  if (provider === "openai-compatible") {
    return listOpenAiModels(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", process.env.OPENAI_API_KEY, fetcher);
  }
  return builtins.map((model) => ({
    id: model.id,
    name: model.name,
    free: model.free,
    openSource: model.openSource,
    description: model.description,
  }));
}

function usableApiKey(account?: ProviderAccount): string | undefined {
  const key = account?.apiKey?.trim();
  return key && !key.startsWith("••••") ? key : undefined;
}
