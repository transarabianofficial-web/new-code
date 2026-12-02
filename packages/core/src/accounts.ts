import type { ProviderAccount, ProviderId } from "@opencrew/contracts";
import { PROVIDERS } from "@opencrew/contracts";
import { adapterFor } from "./providers";
import { listOpenCodeModels, openCodeLoggedIn } from "./providers/opencode";
import { listOpenAiModels } from "./providers/openai-http";
import type { Store } from "./store";
import { id, now } from "./util";

/**
 * Account pool. OpenBot supports up to 100 accounts per provider with two strategies:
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
  const out = [];
  for (const descriptor of PROVIDERS) {
    if (descriptor.transport === "openai-http") {
      const adapter = adapterFor(descriptor.id);
      const status = await adapter.detect().catch(() => ({ installed: false }));
      out.push({ provider: descriptor.id, ...status });
      continue;
    }
    if (descriptor.transport === "acp") {
      out.push({ provider: descriptor.id, installed: true, detail: "Configure a command per agent" });
      continue;
    }
    const adapter = adapterFor(descriptor.id);
    const status = await adapter.detect().catch(() => ({ installed: false }));
    out.push({ provider: descriptor.id, ...status });
  }
  return out;
}

export async function modelsForProvider(provider: ProviderId): Promise<{ id: string; name: string; free?: boolean }[]> {
  if (provider === "opencode") return listOpenCodeModels();
  if (provider === "ollama") return listOpenAiModels(process.env.OLLAMA_URL ?? "http://127.0.0.1:11434/v1");
  if (provider === "lmstudio") return listOpenAiModels(process.env.LMSTUDIO_URL ?? "http://127.0.0.1:1234/v1");
  if (provider === "openai-compatible") {
    return listOpenAiModels(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", process.env.OPENAI_API_KEY);
  }
  const { modelsForProvider: builtin } = await import("@opencrew/contracts");
  return builtin(provider).map((m) => ({ id: m.id, name: m.name, free: m.free }));
}