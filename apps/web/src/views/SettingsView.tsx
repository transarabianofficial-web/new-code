import { useState } from "react";
import { Check, ExternalLink, KeyRound, RefreshCw, Server, Shield, Sliders, Trash2 } from "lucide-react";
import type { AppSettings, ProviderId } from "@opencrew/contracts";
import { PROVIDERS } from "@opencrew/contracts";
import { Badge, Button, Card, Input, SectionTitle, Select, Toggle } from "../components/ui";
import { useStore } from "../lib/store";
import { cx } from "../lib/format";

const TABS = [
  { id: "general", label: "General", icon: <Sliders size={14} /> },
  { id: "providers", label: "Providers", icon: <KeyRound size={14} /> },
  { id: "privacy", label: "Privacy", icon: <Shield size={14} /> },
  { id: "server", label: "Server", icon: <Server size={14} /> },
];

export function SettingsView() {
  const store = useStore();
  const [tab, setTab] = useState(store.view.kind === "settings" ? store.view.tab ?? "general" : "general");
  const update = (patch: Partial<AppSettings>) => void store.request({ type: "settings.update", patch });

  return (
    <div className="h-full flex min-w-0">
      <div className="w-56 shrink-0 border-r border-ink-800 p-4">
        <h1 className="text-lg font-semibold px-2 mb-4">Settings</h1>
        <div className="space-y-0.5">
          {TABS.map((item) => (
            <button key={item.id} onClick={() => setTab(item.id)}
              className={cx("w-full flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-sm transition-colors", tab === item.id ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-800/60")}>
              <span className={tab === item.id ? "text-[var(--color-accent-soft)]" : "text-ink-400"}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-8 py-8">
          {tab === "general" && <GeneralTab settings={store.settings} update={update} />}
          {tab === "providers" && <ProvidersTab />}
          {tab === "privacy" && <PrivacyTab settings={store.settings} update={update} />}
          {tab === "server" && <ServerTab />}
        </div>
      </div>
    </div>
  );
}

function GeneralTab({ settings, update }: { settings: AppSettings; update: (patch: Partial<AppSettings>) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold">General</h2>
        <p className="text-xs text-ink-400 mt-1">These preferences stay on this device and browser.</p>
      </div>

      <Card className="px-4 py-2">
        <SectionTitle>Composer</SectionTitle>
        <Toggle label="Send with Enter" description="Enter sends the message. Shift+Enter adds a newline. When off, use Cmd/Ctrl+Enter." checked={settings.sendShortcut === "enter"} onChange={(v) => update({ sendShortcut: v ? "enter" : "mod-enter" })} />
        <Toggle label="Compact message actions" description="Show React, Reply and More beside a message, and the time between messages." checked={settings.compactMessageActions} onChange={(v) => update({ compactMessageActions: v })} />
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle>Sidebar</SectionTitle>
        <div className="py-2.5">
          <label className="text-sm text-ink-100">Sort chats</label>
          <p className="text-xs text-ink-400 mt-0.5 mb-2">Manual and Recent activity turn off the Unread group.</p>
          <Select value={settings.chatSort} onChange={(e) => update({ chatSort: e.target.value as AppSettings["chatSort"] })} className="w-full">
            <option value="recent">Recent activity</option>
            <option value="manual">Manual</option>
            <option value="unread">Unread first</option>
          </Select>
        </div>
        <Toggle label="Unread in a group" description="Collect unread chats into their own section." checked={settings.unreadInGroup} onChange={(v) => update({ unreadInGroup: v })} />
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle>Agent output</SectionTitle>
        <Toggle label="Show agent steps" description="Open the thinking, tool steps and memory changes of each turn by default." checked={settings.showAgentSteps} onChange={(v) => update({ showAgentSteps: v })} />
        <Toggle label="Keep working automatically" description="Agents continue long requests while each turn makes progress." checked={settings.autoContinue} onChange={(v) => update({ autoContinue: v })} />
        <div className="grid grid-cols-2 gap-3 py-2.5">
          <div>
            <label className="text-xs text-ink-300">Max continuations</label>
            <Input type="number" value={settings.maxContinuations} onChange={(e) => update({ maxContinuations: Number(e.target.value) })} className="mt-1" />
          </div>
          <div>
            <label className="text-xs text-ink-300">Stop after no-progress turns</label>
            <Input type="number" value={settings.noProgressTurnLimit} onChange={(e) => update({ noProgressTurnLimit: Number(e.target.value) })} className="mt-1" />
          </div>
        </div>
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle>Appearance</SectionTitle>
        <div className="py-2.5">
          <label className="text-sm text-ink-100">Theme</label>
          <Select value={settings.theme} onChange={(e) => update({ theme: e.target.value as AppSettings["theme"] })} className="mt-1.5 w-full">
            <option value="system">System</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </Select>
        </div>
        <Toggle label="Blur effects" description="Menus, pickers, tooltips and cards use frosted glass. Turn off for solid surfaces." checked={settings.blurEffects} onChange={(v) => update({ blurEffects: v })} />
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle>External links</SectionTitle>
        <Toggle label="Open links in OpenCrew" description="Links in chats open in OpenCrew's browser view. Other links open in the default browser." checked={settings.openExternalLinksIn === "opencrew"} onChange={(v) => update({ openExternalLinksIn: v ? "opencrew" : "default-browser" })} />
      </Card>
    </div>
  );
}

function ProvidersTab() {
  const store = useStore();
  const [provider, setProvider] = useState<ProviderId>("opencode");
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const info = PROVIDERS.find((p) => p.id === provider);
  const accounts = store.accounts.filter((a) => a.provider === provider);
  const status = store.server?.providers.find((p) => p.provider === provider);

  const save = async () => {
    await store.request({ type: "account.upsert", account: { provider, label: label || info?.name, kind: "api-key", apiKey: key || undefined } });
    setKey("");
    setLabel("");
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold">Providers and accounts</h2>
        <p className="text-xs text-ink-400 mt-1">Bring the AI plans you already use. Keys are stored in your local data directory and redacted from exports.</p>
      </div>

      <CliInstaller />

      <Card className="p-4">
        <div className="flex items-center gap-3">
          <Select value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)} className="w-56">
            {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Badge tone={status?.installed ? "green" : "red"}>{status?.installed ? `installed ${status.version ?? ""}` : "not installed"}</Badge>
          <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "providers.status" })}><RefreshCw size={13} /> Recheck</Button>
        </div>
        {info && <p className="text-xs text-ink-400 mt-2">{info.installHint}{info.apiKeyEnv ? ` · env ${info.apiKeyEnv}` : ""}</p>}

        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 mt-4">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Account label" />
          <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder={info?.apiKeyEnv ? `${info.apiKeyEnv} value` : "API key (optional)"} type="password" />
          <Button variant="primary" onClick={() => void save()}>Add</Button>
        </div>

        <div className="mt-4 space-y-1.5">
          {accounts.map((account) => (
            <div key={account.id} className="flex items-center gap-3 rounded-lg border border-ink-800 bg-ink-900 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm">{account.label}</div>
                <div className="text-[11px] text-ink-500">{account.apiKey ? `key ${account.apiKey}` : account.kind} {account.email ? `· ${account.email}` : ""}</div>
              </div>
              <Badge tone={account.status === "connected" ? "green" : account.status === "limited" ? "yellow" : account.status === "needs-login" ? "red" : "neutral"}>{account.status}</Badge>
              <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "account.test", id: account.id })}>Test</Button>
              <Button size="icon" variant="ghost" onClick={() => void store.request({ type: "account.delete", id: account.id })}><Trash2 size={13} /></Button>
            </div>
          ))}
          {accounts.length === 0 && <p className="text-xs text-ink-500">No accounts for this provider yet.</p>}
        </div>
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle>Account pool</SectionTitle>
        <div className="py-2.5">
          <label className="text-sm text-ink-100">Pool strategy</label>
          <p className="text-xs text-ink-400 mt-0.5 mb-2">Fill first drains one account. Spread uses the account with the most headroom.</p>
          <Select value={store.settings.accountPoolStrategy} onChange={(e) => void store.request({ type: "settings.update", patch: { accountPoolStrategy: e.target.value as "fill-first" | "spread" } })} className="w-full">
            <option value="fill-first">Fill first</option>
            <option value="spread">Spread</option>
          </Select>
        </div>
        <div className="py-2.5">
          <label className="text-sm text-ink-100">Maximum accounts per provider</label>
          <Input type="number" value={store.settings.maxAccountCount} onChange={(e) => void store.request({ type: "settings.update", patch: { maxAccountCount: Number(e.target.value) } })} className="mt-1.5" />
        </div>
      </Card>
    </div>
  );
}

function PrivacyTab({ settings, update }: { settings: AppSettings; update: (patch: Partial<AppSettings>) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold">Privacy</h2>
        <p className="text-xs text-ink-400 mt-1">Local-first. Chats, files and prompts stay on this computer.</p>
      </div>
      <Card className="px-4 py-2">
        <SectionTitle>Remote content</SectionTitle>
        <Toggle label="Load remote content in chats" description="While off, chats load nothing from other web sites until you click." checked={settings.loadRemoteContent} onChange={(v) => update({ loadRemoteContent: v })} />
      </Card>
      <Card className="px-4 py-2">
        <SectionTitle>Analytics</SectionTitle>
        <Toggle label="Link analytics to my account" description="On: usage and reliability metadata goes to OpenCrew's self-hosted analytics with your account ID and email, with the websites that you and your agents visit, tool use and a daily summary of your setup. Off: only basic usage, such as turns and token counts, goes with a random install ID. Chats, files and prompts are never sent." checked={settings.linkAnalyticsToAccount} onChange={(v) => update({ linkAnalyticsToAccount: v })} />
      </Card>
      <Card className="px-4 py-2">
        <SectionTitle>Agent permissions</SectionTitle>
        <Toggle label="Allow agents to use the network" description="Agents can read and change files, run commands and use the network. Give them only tasks you trust, and keep backups." checked={settings.allowAgentNetwork} onChange={(v) => update({ allowAgentNetwork: v })} />
      </Card>
    </div>
  );
}

function ServerTab() {
  const store = useStore();
  const [port, setPort] = useState(String(store.settings.serverPort));
  const exportData = async () => {
    const base = location.origin;
    const response = await fetch(`${base}/api/export`);
    const blob = new Blob([JSON.stringify(await response.json(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `opencrew-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold">Server</h2>
        <p className="text-xs text-ink-400 mt-1">The local server hosts the workspace and streams agent activity.</p>
      </div>
      <Card className="p-4 space-y-3">
        <Row label="Status" value={<Badge tone={store.connected ? "green" : "red"}>{store.connected ? "connected" : "offline"}</Badge>} />
        <Row label="Version" value={store.server?.version ?? "0.1.0"} />
        <Row label="Platform" value={store.server?.platform ?? "unknown"} />
        <Row label="Data directory" value={<span className="font-mono text-xs">{store.server?.dataDir}</span>} />
        <Row label="Started" value={store.server?.startedAt ? new Date(store.server.startedAt).toLocaleString() : "—"} />
        <div className="flex items-center gap-2 pt-1">
          <Input value={port} onChange={(e) => setPort(e.target.value)} className="w-32" />
          <Button size="sm" variant="secondary" onClick={() => void store.request({ type: "settings.update", patch: { serverPort: Number(port) } })}>Save port</Button>
          <span className="text-[11px] text-ink-500">Restart required.</span>
        </div>
      </Card>
      <Card className="p-4">
        <SectionTitle>Data</SectionTitle>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => void exportData()}><ExternalLink size={13} /> Export redacted JSON</Button>
        </div>
        <p className="text-[11px] text-ink-500 mt-2">Exports never include API keys. Secrets are redacted before download.</p>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-ink-400">{label}</span>
      <span className="text-sm text-ink-100 text-right">{value}</span>
    </div>
  );
}


const CLI_CARDS: { provider: ProviderId; name: string; pkg: string; blurb: string }[] = [
  { provider: "opencode", name: "OpenCode", pkg: "opencode-ai", blurb: "Free models, no account needed" },
  { provider: "gemini", name: "Gemini CLI", pkg: "@google/gemini-cli", blurb: "Google's open-source terminal agent" },
  { provider: "claude", name: "Claude Code", pkg: "@anthropic-ai/claude-code", blurb: "Anthropic's coding agent" },
  { provider: "codex", name: "Codex CLI", pkg: "@openai/codex", blurb: "OpenAI's coding agent" },
];

function CliInstaller() {
  const store = useStore();
  const [installing, setInstalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const install = async (provider: ProviderId) => {
    setError(null);
    setInstalling(provider);
    try {
      const result = (await store.request({ type: "cli.install", provider })) as { ok: boolean; error?: string };
      if (!result.ok) setError(result.error ?? "Install failed");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstalling(null);
    }
  };

  const installAll = async () => {
    setError(null);
    setInstalling("all");
    try {
      await store.request({ type: "cli.installAll" });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstalling(null);
    }
  };

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <SectionTitle>Agent CLIs</SectionTitle>
          <p className="text-xs text-ink-400 -mt-2">Install the coding agents OpenCrew drives. They run on this computer.</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => void installAll()} disabled={installing !== null}>
          {installing === "all" ? "Installing…" : "Install all"}
        </Button>
      </div>
      {error && <div className="mb-3 text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">{error}</div>}
      <div className="grid grid-cols-2 gap-2.5">
        {CLI_CARDS.map((card) => {
          const status = store.server?.providers.find((p) => p.provider === card.provider);
          const progress = store.cliProgress[card.provider];
          const active = installing === card.provider || (installing === "all" && progress?.phase !== "done" && progress?.phase !== "error" && Boolean(progress));
          return (
            <div key={card.provider} className="rounded-xl border border-ink-800 bg-ink-900 p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{card.name}</span>
                <Badge tone={status?.installed ? "green" : "neutral"}>{status?.installed ? status.version ?? "installed" : "missing"}</Badge>
              </div>
              <p className="text-[11px] text-ink-500 mt-0.5">{card.blurb}</p>
              <p className="text-[10px] text-ink-600 font-mono mt-0.5">{card.pkg}</p>
              {progress && progress.phase !== "done" && progress.phase !== "error" && (
                <div className="mt-2">
                  <div className="h-1 rounded-full bg-ink-800 overflow-hidden">
                    <div className="h-full bg-[var(--color-accent)] transition-all" style={{ width: `${progress.percent}%` }} />
                  </div>
                  <p className="text-[10px] text-ink-400 mt-1 truncate">{progress.message}</p>
                </div>
              )}
              {progress?.phase === "error" && <p className="text-[10px] text-red-400 mt-1.5 line-clamp-2">{progress.message}</p>}
              <Button
                size="sm"
                variant={status?.installed ? "soft" : "secondary"}
                className="mt-2.5 w-full"
                disabled={installing !== null}
                onClick={() => void install(card.provider)}
              >
                {active ? "Installing…" : status?.installed ? "Reinstall / update" : "Install"}
              </Button>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-ink-500 mt-3">
        Installs into <span className="font-mono">~/.opencrew</span> without sudo. Add <span className="font-mono">~/.opencrew/bin</span> to your PATH if a CLI is not detected.
      </p>
    </Card>
  );
}
