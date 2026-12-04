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
    const accounts = this.accountsFor(provider).filter((a) => a.status !== "error" && a.status !== "needs-login");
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

export async function providerStatuses(): Promise<
  { provider: ProviderId; installed: boolean; version?: string; binaryPath?: string; detail?: string }[]
> {
  return Promise.all(
    PROVIDERS.map(async (descriptor) => {
      if (descriptor.transport === "openai-http") {
        const adapter = adapterFor(descriptor.id);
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
    for (const m of live) {
      if (seen.has(m.id.toLowerCase())) continue;
      seen.add(m.id.toLowerCase());
      merged.unshift({
        id: m.id,
        name: m.name,
        free: provider === "ollama" || provider === "lmstudio" || m.id.endsWith(":free"),
        openSource: provider === "ollama" || provider === "lmstudio" || /deepseek|qwen|llama|gemma|mistral|nemotron|gpt-oss/i.test(m.id),
      });
    }
    return merged;
  };

  if (provider === "ollama") return mergeWithBuiltins(await listOpenAiModels(process.env.OLLAMA_URL ?? "http://127.0.0.1:11434/v1"));
  if (provider === "lmstudio") return mergeWithBuiltins(await listOpenAiModels(process.env.LMSTUDIO_URL ?? "http://127.0.0.1:1234/v1"));
  if (provider === "openrouter") {
    const live = await listOpenAiModels("https://openrouter.ai/api/v1", process.env.OPENROUTER_API_KEY);
    return mergeWithBuiltins(live.filter((m) => m.id.endsWith(":free")).slice(0, 30));
  }
  if (provider === "openai-compatible") {
    return listOpenAiModels(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", process.env.OPENAI_API_KEY);
  }
  return builtins.map((m) => ({
    id: m.id,
    name: m.name,
    free: m.free,
    openSource: m.openSource,
    description: m.description,
  }));
}