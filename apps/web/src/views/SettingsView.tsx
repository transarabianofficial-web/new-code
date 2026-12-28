import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { AppSettings, ProviderId, SkillDraft } from "@opencrew/contracts";
import { BUILTIN_MODELS, PROVIDERS } from "@opencrew/contracts";
import { Badge, Button, Card, Input, SectionTitle, Select, Toggle } from "../components/ui";
import { Section3DIcon, SubSectionIcon, type SubIconId } from "../components/Bevel3DIcons";
import { SkillDraftReviewModal } from "../components/SkillDraftReviewModal";
import { useStore } from "../lib/store";
import { cx } from "../lib/format";
import {
  AgentDockTab,
  AppBehaviorTab,
  AppearanceTab,
  BillingTab,
  ComputerUseTab,
  DynamicIslandTab,
  InviteFriendsTab,
  KeyboardTab,
  MobileConnectTab,
  NotificationsTab,
  ProfileTab,
  UpdatesTab,
  VoiceTab,
} from "./UserSettingsTabs";

interface SettingsItem {
  id: string;
  label: string;
  icon: SubIconId;
  group: "main" | "account" | "device";
  keywords: string;
}

const USER_TABS: SettingsItem[] = [
  { id: "general", label: "General", icon: "general", group: "main", keywords: "enter send sort chats unread steps compact links analytics" },
  { id: "appearance", label: "Appearance", icon: "appearance", group: "main", keywords: "theme dark light color bubble background backdrop language size blur glass" },
  { id: "notifications", label: "Notifications", icon: "notifications", group: "main", keywords: "desktop preview sound test chime needs me" },
  { id: "voice", label: "Voice", icon: "voice", group: "main", keywords: "dictation speech spoken replies tts speed" },
  { id: "keyboard", label: "Keyboard", icon: "keyboard", group: "main", keywords: "shortcuts hotkeys ctrl k" },
  { id: "profile", label: "Profile", icon: "profile", group: "account", keywords: "tokens streak heatmap handle share edit profile" },
  { id: "billing", label: "Billing", icon: "billing", group: "account", keywords: "license credits buy packs activity plans" },
  { id: "invite", label: "Invite friends", icon: "invite", group: "account", keywords: "referral link credit" },
  { id: "mobile", label: "Mobile Connect", icon: "mobile", group: "account", keywords: "qr phone pair code link" },
  { id: "app-behavior", label: "App behavior", icon: "app-behavior", group: "device", keywords: "launch login restore background awake battery" },
  { id: "dynamic-island", label: "Dynamic Island", icon: "dynamic-island", group: "device", keywords: "pill status width display" },
  { id: "agent-dock", label: "Agent dock", icon: "agent-dock", group: "device", keywords: "edge dock size unread finished" },
  { id: "computer-use", label: "Computer Use", icon: "computer-use", group: "device", keywords: "chromium browser electron readiness" },
  { id: "updates", label: "Updates", icon: "updates", group: "device", keywords: "version track changelog restart" },
];

const SERVER_TABS: { id: string; label: string; icon: SubIconId }[] = [
  { id: "server-general", label: "General & Privacy", icon: "server-general" },
  { id: "providers", label: "Providers & Pool", icon: "providers" },
  { id: "skills-mcp", label: "Skills & MCP", icon: "skills-mcp" },
  { id: "server", label: "Server & Export", icon: "server" },
];

export function SettingsView() {
  const store = useStore();
  const initialScope = store.view.kind === "settings" ? store.view.scope ?? "user" : "user";
  const initialTab = store.view.kind === "settings" ? store.view.tab ?? (initialScope === "server" ? "providers" : "general") : "general";

  const [scope, setScope] = useState<"user" | "server">(initialScope);
  const [tab, setTab] = useState<string>(initialTab);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (store.view.kind === "settings") {
      if (store.view.scope) setScope(store.view.scope);
      if (store.view.tab) setTab(store.view.tab);
    }
  }, [store.view]);

  const update = (patch: Partial<AppSettings>) => void store.request({ type: "settings.update", patch });

  const filteredUserTabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return USER_TABS;
    return USER_TABS.filter((t) => t.label.toLowerCase().includes(q) || t.keywords.includes(q));
  }, [search]);

  const switchToServer = (targetTab = "providers") => {
    setScope("server");
    setTab(targetTab);
  };

  const switchToUser = (targetTab = "general") => {
    setScope("user");
    setTab(targetTab);
  };

  return (
    <div className="h-full flex flex-col min-w-0 bg-transparent">
      {/* Page 7 top bar */}
      <header className="h-11 shrink-0 border-b border-[var(--line-subtle)] px-4 flex items-center justify-between bg-ink-900/65 glass">
        <div className="flex items-center gap-1">
          <button
            onClick={store.goBack}
            disabled={!store.canGoBack}
            className="h-7 w-7 rounded-md flex items-center justify-center text-ink-400 hover:text-ink-100 disabled:opacity-30"
            aria-label="Back"
          >
            <ArrowLeft size={14} />
          </button>
          <button
            onClick={store.goForward}
            disabled={!store.canGoForward}
            className="h-7 w-7 rounded-md flex items-center justify-center text-ink-400 hover:text-ink-100 disabled:opacity-30"
            aria-label="Forward"
          >
            <ArrowRight size={14} />
          </button>
        </div>
        <button
          onClick={() => store.setView({ kind: "chat", conversationId: store.activeConversationId ?? undefined })}
          className="h-7 w-7 rounded-md flex items-center justify-center text-ink-400 hover:text-ink-100 hover:bg-ink-800"
          aria-label="Close settings"
        >
          <X size={15} />
        </button>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* Sidebar */}
        <aside className="w-64 shrink-0 border-r bevel-panel flex flex-col min-h-0">
          {scope === "user" ? (
            <>
              <div className="p-4 pb-2 space-y-3">
                <div className="flex items-center gap-2.5 px-1">
                  <Section3DIcon name="settings" size="sm" active />
                  <h1 className="text-base font-semibold">Your settings</h1>
                </div>
                <div className="relative">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search settings…"
                    className="pl-8 h-8 text-xs"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-4">
                {(["main", "account", "device"] as const).map((group) => {
                  const groupItems = filteredUserTabs.filter((item) => item.group === group);
                  if (groupItems.length === 0) return null;
                  return (
                    <div key={group} className="space-y-0.5">
                      {group !== "main" && (
                        <div className="px-2.5 py-1 text-[11px] font-medium text-ink-500">
                          {group === "account" ? "Account" : "This computer"}
                        </div>
                      )}
                      {groupItems.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => setTab(item.id)}
                          className={cx(
                            "w-full flex items-center gap-2.5 px-2 h-8 rounded-lg text-xs transition-colors",
                            tab === item.id ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-300 hover:bg-ink-800/60",
                          )}
                        >
                          <SubSectionIcon name={item.icon} size="sm" active={tab === item.id} />
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>

              <div className="p-3 border-t border-ink-800">
                <button
                  onClick={() => switchToServer("server-general")}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-ink-800 bg-ink-900 hover:bg-ink-800 transition-colors text-left"
                >
                  <SubSectionIcon name="server" size="sm" active />
                  <span className="text-xs font-medium text-ink-200 flex-1 truncate">Local server settings</span>
                  <ChevronRight size={14} className="text-ink-400" />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="p-4 pb-3 space-y-3 border-b border-ink-800/70">
                <button
                  onClick={() => switchToUser("general")}
                  className="flex items-center gap-1.5 text-xs text-ink-400 hover:text-ink-100"
                >
                  <ArrowLeft size={13} /> Back to your settings
                </button>
                <div className="flex items-center gap-2.5">
                  <SubSectionIcon name="server" size="sm" active />
                  <h1 className="text-sm font-semibold">Local server settings</h1>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-0.5">
                {SERVER_TABS.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id)}
                    className={cx(
                      "w-full flex items-center gap-2.5 px-2 h-8 rounded-lg text-xs transition-colors",
                      tab === item.id ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-300 hover:bg-ink-800/60",
                    )}
                  >
                    <SubSectionIcon name={item.icon} size="sm" active={tab === item.id} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </aside>

        {/* Content Pane */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-8 py-8">
            {tab === "general" && <UserGeneralTab settings={store.settings} update={update} />}
            {tab === "appearance" && <AppearanceTab settings={store.settings} update={update} />}
            {tab === "notifications" && <NotificationsTab settings={store.settings} update={update} />}
            {tab === "voice" && <VoiceTab settings={store.settings} update={update} />}
            {tab === "keyboard" && <KeyboardTab />}
            {tab === "profile" && <ProfileTab />}
            {tab === "billing" && <BillingTab />}
            {tab === "invite" && <InviteFriendsTab />}
            {tab === "mobile" && <MobileConnectTab />}
            {tab === "app-behavior" && <AppBehaviorTab settings={store.settings} update={update} />}
            {tab === "dynamic-island" && <DynamicIslandTab settings={store.settings} update={update} />}
            {tab === "agent-dock" && <AgentDockTab settings={store.settings} update={update} />}
            {tab === "computer-use" && <ComputerUseTab />}
            {tab === "updates" && <UpdatesTab settings={store.settings} update={update} />}

            {tab === "server-general" && <ServerPrivacyAndGeneralTab settings={store.settings} update={update} />}
            {tab === "providers" && <ProvidersTab />}
            {tab === "skills-mcp" && <SkillsAndMcpTab />}
            {tab === "server" && <ServerTab />}
          </div>
        </div>
      </div>
    </div>
  );
}

function UserGeneralTab({ settings, update }: { settings: AppSettings; update: (patch: Partial<AppSettings>) => void }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="general" size="md" active />
        <div>
          <h2 className="text-base font-semibold">General</h2>
          <p className="text-xs text-ink-400 mt-0.5">Preferences for conversations, layout, and permissions on this device.</p>
        </div>
      </div>

      <Card className="px-4 py-2">
        <SectionTitle icon="conversations">Conversations</SectionTitle>
        <div className="py-2.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-ink-100">Send shortcut</div>
            <div className="text-xs text-ink-400">Choose whether Enter sends or inserts a newline.</div>
          </div>
          <Select
            value={settings.sendShortcut}
            onChange={(e) => update({ sendShortcut: e.target.value as AppSettings["sendShortcut"] })}
            className="w-40"
          >
            <option value="enter">Enter to send</option>
            <option value="mod-enter">Ctrl/Cmd + Enter</option>
          </Select>
        </div>
        <div className="py-2.5 flex items-center justify-between gap-4 border-t border-ink-800/60">
          <div>
            <div className="text-sm text-ink-100">Sort chats</div>
            <div className="text-xs text-ink-400">Unread in a group collects unread chats at the top.</div>
          </div>
          <Select
            value={settings.unreadInGroup && settings.chatSort === "unread" ? "unread" : settings.chatSort}
            onChange={(e) => {
              const v = e.target.value as AppSettings["chatSort"];
              update({ chatSort: v, unreadInGroup: v === "unread" });
            }}
            className="w-40"
          >
            <option value="unread">Unread in a group</option>
            <option value="recent">Recent activity</option>
            <option value="manual">Manual</option>
          </Select>
        </div>
        <Toggle
          label="Show agent steps"
          description="Display thinking, commands and tool calls inside replies."
          checked={settings.showAgentSteps}
          onChange={(v) => update({ showAgentSteps: v })}
        />
        <Toggle
          label="Compact message actions"
          description="Show React, Reply and Copy cleanly on hover."
          checked={settings.compactMessageActions}
          onChange={(v) => update({ compactMessageActions: v })}
        />
        <div className="py-2.5 flex items-center justify-between gap-4 border-t border-ink-800/60">
          <div>
            <div className="text-sm text-ink-100">Open external links in</div>
          </div>
          <Select
            value={settings.openExternalLinksIn}
            onChange={(e) => update({ openExternalLinksIn: e.target.value as AppSettings["openExternalLinksIn"] })}
            className="w-40"
          >
            <option value="default-browser">Default browser</option>
            <option value="opencrew">OpenCrew Browser</option>
          </Select>
        </div>
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle icon="permissions">Permissions</SectionTitle>
        <Toggle
          label="Link analytics to my account"
          description="Chats, files and prompts are never sent. Keep off for anonymous local install metrics only."
          checked={settings.linkAnalyticsToAccount}
          onChange={(v) => update({ linkAnalyticsToAccount: v })}
        />
      </Card>
    </div>
  );
}

function ServerPrivacyAndGeneralTab({ settings, update }: { settings: AppSettings; update: (patch: Partial<AppSettings>) => void }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="server-general" size="md" active />
        <div>
          <h2 className="text-base font-semibold">General & Privacy</h2>
          <p className="text-xs text-ink-400 mt-0.5">Server-wide defaults, remote media blocking, and agent execution policies.</p>
        </div>
      </div>

      <Card className="px-4 py-2">
        <SectionTitle icon="privacy">Privacy</SectionTitle>
        <Toggle
          label="Load remote content in chats"
          description="Off by default. Chats will not fetch remote images from external websites until you click Load once."
          checked={settings.loadRemoteContent}
          onChange={(v) => update({ loadRemoteContent: v })}
        />
        <Toggle
          label="Allow agents to use the network"
          description="Agents can read/change files, run commands and access the network."
          checked={settings.allowAgentNetwork}
          onChange={(v) => update({ allowAgentNetwork: v })}
        />
        <Toggle
          label="Auto-connect Virtual Browser to agents"
          description="Automatically attach Virtual Browser MCP and keep browser preview ready for every agent."
          checked={settings.autoConnectBrowser}
          onChange={(v) => update({ autoConnectBrowser: v })}
        />
        <Toggle
          label="Auto-remove uncontinued single-turn topic chats"
          description="Automatically memorize single-exchange topics across memory and remove clutter threads unless Starred, Saved, or Pinned."
          checked={settings.autoPruneSingleTurnChats}
          onChange={(v) => update({ autoPruneSingleTurnChats: v })}
        />
      </Card>

      <Card className="px-4 py-2">
        <SectionTitle icon="automation">Auto-continuation</SectionTitle>
        <Toggle
          label="Keep working automatically"
          description="Continue long tasks automatically until done or no-progress cap is reached."
          checked={settings.autoContinue}
          onChange={(v) => update({ autoContinue: v })}
        />
        <div className="grid grid-cols-2 gap-3 py-2.5 border-t border-ink-800/60">
          <div>
            <label className="text-xs text-ink-300">Max continuations</label>
            <Input
              type="number"
              value={settings.maxContinuations}
              onChange={(e) => update({ maxContinuations: Number(e.target.value) })}
              className="mt-1"
            />
          </div>
          <div>
            <label className="text-xs text-ink-300">No-progress turn limit</label>
            <Input
              type="number"
              value={settings.noProgressTurnLimit}
              onChange={(e) => update({ noProgressTurnLimit: Number(e.target.value) })}
              className="mt-1"
            />
          </div>
        </div>
      </Card>
    </div>
  );
}

function ProvidersTab() {
  const store = useStore();
  const [provider, setProvider] = useState<ProviderId>("opencode");
  const [key, setKey] = useState("");
  const [accountId, setAccountId] = useState("");
  const [label, setLabel] = useState("");
  const info = PROVIDERS.find((p) => p.id === provider);
  const requiresApiKey = info?.authKind === "api-key";
  const missingRequiredFields = (requiresApiKey && !key.trim()) || (info?.accountIdRequired === true && !accountId.trim());
  const accounts = store.accounts.filter((a) => a.provider === provider);
  const status = store.server?.providers.find((p) => p.provider === provider);

  const save = async () => {
    if (missingRequiredFields) return;
    await store.request({ type: "account.upsert", account: {
      provider,
      label: label || info?.name,
      kind: requiresApiKey ? "api-key" : "none",
      apiKey: key.trim() || undefined,
      accountId: accountId.trim() || undefined,
    } });
    setKey("");
    setAccountId("");
    setLabel("");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Section3DIcon name="providers" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Providers & Account Pool</h2>
          <p className="text-xs text-ink-400 mt-0.5">Bring up to 100 accounts per provider with automatic Fill first or Spread routing.</p>
        </div>
      </div>

      <CliInstaller />

      <Card className="p-4">
        <div className="flex items-center gap-3">
          <Select value={provider} onChange={(e) => {
            setProvider(e.target.value as ProviderId);
            setKey("");
            setAccountId("");
            setLabel("");
          }} className="w-56">
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
          <Badge tone={status?.installed ? "green" : "red"}>{status?.installed ? `installed ${status.version ?? ""}` : "not installed"}</Badge>
          <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "providers.status" })}>
            <RefreshCw size={13} /> Recheck
          </Button>
        </div>
        {info && <p className="text-xs text-ink-400 mt-2">{info.installHint}{info.apiKeyEnv ? ` · env ${info.apiKeyEnv}` : ""}</p>}

        <div className={cx(
          "grid grid-cols-1 gap-2 mt-4",
          info?.accountIdRequired ? "sm:grid-cols-[1fr_1fr_1fr_auto]" : "sm:grid-cols-[1fr_1fr_auto]",
        )}>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Account label" />
          <Input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={info?.apiKeyEnv ? `${info.apiKeyEnv} token` : "API key (optional)"}
            type="password"
            autoComplete="new-password"
          />
          {info?.accountIdRequired && (
            <Input
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder={info.accountIdLabel ?? "Account ID"}
              autoComplete="off"
            />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={missingRequiredFields}>Add</Button>
        </div>

        <div className="mt-4 space-y-1.5">
          {accounts.map((account) => (
            <div key={account.id} className="flex items-center gap-3 rounded-lg border border-ink-800 bg-ink-900 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm">{account.label}</div>
                <div className="text-[11px] text-ink-500">
                  {account.apiKey ? `key ${account.apiKey}` : account.kind}
                  {account.accountId ? ` · account ID ${account.accountId}` : ""}
                  {account.email ? ` · ${account.email}` : ""}
                </div>
              </div>
              <Badge tone={account.status === "connected" ? "green" : account.status === "limited" ? "yellow" : account.status === "needs-login" ? "red" : "neutral"}>
                {account.status}
              </Badge>
              <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "account.test", id: account.id })}>Test</Button>
              <Button size="icon" variant="ghost" onClick={() => void store.request({ type: "account.delete", id: account.id })}><Trash2 size={13} /></Button>
            </div>
          ))}
          {accounts.length === 0 && <p className="text-xs text-ink-500">No accounts for this provider yet.</p>}
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle icon="pool">Account pool</SectionTitle>
        <div className="py-2.5">
          <label className="text-sm text-ink-100">Pool strategy</label>
          <p className="text-xs text-ink-400 mt-0.5 mb-2">Fill first drains one account. Spread picks the account with the most headroom.</p>
          <Select
            value={store.settings.accountPoolStrategy}
            onChange={(e) => void store.request({ type: "settings.update", patch: { accountPoolStrategy: e.target.value as "fill-first" | "spread" } })}
            className="w-full"
          >
            <option value="fill-first">Fill first</option>
            <option value="spread">Spread</option>
          </Select>
        </div>
        <div className="py-2.5">
          <label className="text-sm text-ink-100">Maximum accounts per provider</label>
          <Input
            type="number"
            value={store.settings.maxAccountCount}
            onChange={(e) => void store.request({ type: "settings.update", patch: { maxAccountCount: Number(e.target.value) } })}
            className="mt-1.5"
          />
        </div>
      </Card>

      <FreeModelsDirectory />
    </div>
  );
}

function FreeModelsDirectory() {
  const store = useStore();
  const [selectedProvider, setSelectedProvider] = useState<ProviderId | "all">("all");
  const [liveOpencode, setLiveOpencode] = useState<{ id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[]>([]);

  const { request } = store;
  useEffect(() => {
    let cancelled = false;
    void request<{ models: { id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[] }>({
      type: "models.list",
      provider: "opencode",
    })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.models)) setLiveOpencode(res.models);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [request]);

  const combined = useMemo(() => {
    const base = BUILTIN_MODELS.filter((m) => m.free || m.openSource).map((m) => ({
      provider: m.provider,
      id: m.id,
      name: m.name,
      free: Boolean(m.free),
      openSource: Boolean(m.openSource),
      description: m.description,
    }));
    const seen = new Set(base.map((m) => `${m.provider}:${m.id.toLowerCase()}`));
    for (const m of liveOpencode) {
      if (m.free === false) continue;
      if (!m.free && !m.openSource) continue;
      const key = `opencode:${m.id.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      base.unshift({
        provider: "opencode",
        id: m.id,
        name: m.name,
        free: Boolean(m.free),
        openSource: Boolean(m.openSource),
        description: m.description,
      });
    }
    return selectedProvider === "all" ? base : base.filter((m) => m.provider === selectedProvider);
  }, [liveOpencode, selectedProvider]);

  const spawnWithModel = async (prov: ProviderId, modelId: string, modelName: string) => {
    const cleanName = modelName.replace(/\s*\([^)]*\)/g, "").split("·").pop()?.trim().slice(0, 18) || "OSS Agent";
    const created = await store.request<{ id: string }>({
      type: "agent.create",
      input: {
        name: cleanName,
        role: "Open-source teammate",
        provider: prov,
        model: modelId,
      },
    });
    if (created?.id) {
      store.pushToast("success", `Created agent ${cleanName} on ${prov}/${modelId}`);
      const conv = store.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === created.id);
      if (conv) {
        store.setActiveConversationId(conv.id);
        store.setView({ kind: "chat", conversationId: conv.id });
      }
    }
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <SectionTitle icon="opensource">Free &amp; Open-Source Models ({combined.length})</SectionTitle>
          <p className="text-xs text-ink-400 -mt-2">
            Zero-cost &amp; open-weight models integrated into OpenCode, Gemini, Claude, Codex (--oss), Qwen Code, OpenRouter &amp; Ollama.
          </p>
        </div>
        <Select
          value={selectedProvider}
          onChange={(e) => setSelectedProvider(e.target.value as ProviderId | "all")}
          className="w-44 h-8 text-xs"
        >
          <option value="all">All CLIs &amp; runtimes</option>
          {(["opencode", "openrouter", "ollama", "groq", "nvidia", "deepseek", "glm", "tokenrouter", "cloudflare", "gemini", "claude", "codex", "qwen", "lmstudio"] as ProviderId[]).map((pid) => (
            <option key={pid} value={pid}>
              {PROVIDERS.find((p) => p.id === pid)?.name ?? pid}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
        {combined.map((m) => (
          <div key={`${m.provider}-${m.id}`} className="rounded-lg border border-ink-800 bg-ink-900/90 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-ink-100 truncate">{m.name}</span>
                {m.free && <Badge tone="green">free</Badge>}
                {m.openSource && <Badge tone="blue">OSS</Badge>}
              </div>
              <div className="text-[11px] text-ink-500 font-mono truncate">{m.provider} · {m.id}</div>
            </div>
            <Button size="sm" variant="soft" onClick={() => void spawnWithModel(m.provider, m.id, m.name)}>
              Use
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}

function SkillsAndMcpTab() {
  const store = useStore();
  const [goal, setGoal] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualDesc, setManualDesc] = useState("");
  const [manualInstructions, setManualInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [skillDraft, setSkillDraft] = useState<SkillDraft | null>(null);

  const generateSkill = async () => {
    if (!goal.trim()) return;
    setBusy(true);
    try {
      const draft = await store.request<SkillDraft>({ type: "skill.generate", goal: goal.trim() });
      setSkillDraft(draft);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Could not generate a skill draft");
    } finally {
      setBusy(false);
    }
  };

  const addManualSkill = async () => {
    if (!manualName.trim()) return;
    setBusy(true);
    try {
      const created = await store.request<{ name: string }>({
        type: "skill.upsert",
        skill: {
          name: manualName.trim(),
          description: manualDesc.trim() || "Custom teammate skill",
          instructions: manualInstructions.trim() || `Follow ${manualName.trim()} steps carefully.`,
          targets: ["agents", "claude", "gemini"],
        },
      });
      setManualName("");
      setManualDesc("");
      setManualInstructions("");
      store.pushToast("success", `Added skill "${created.name}"`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Section3DIcon name="skills" size="md" active />
          <div>
            <h2 className="text-base font-semibold">Skills &amp; MCP</h2>
            <p className="text-xs text-ink-400 mt-0.5">Shared skills, Composio app integrations, and MCP servers with per-agent isolation.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={() => store.setView({ kind: "skills" })}>
            <Section3DIcon name="skills" size="xs" />
            Open Skill Factory
          </Button>
          <Button size="sm" variant="primary" onClick={() => store.setView({ kind: "composio" })}>
            <Section3DIcon name="composio" size="xs" />
            Open Composio Hub
          </Button>
        </div>
      </div>

      <Card className="px-4 py-2 divide-y divide-[var(--line-subtle)]">
        <div className="py-2">
          <SectionTitle icon="mcp">MCP Servers ({store.mcpServers.length})</SectionTitle>
        </div>
        {store.mcpServers.map((srv) => (
          <Toggle
            key={srv.id}
            label={srv.name}
            description={`${srv.transport} · ${srv.command ?? srv.url ?? ""}`}
            checked={srv.enabled}
            onChange={(enabled) =>
              void store.request({
                type: "mcp.upsert",
                server: { ...srv, enabled },
              })
            }
          />
        ))}
      </Card>

      <Card className="p-4 space-y-3">
        <SectionTitle icon="sparkles">Generate Skill Draft for Review</SectionTitle>
        <div className="flex gap-2">
          <Input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe a workflow (e.g., Design Canva Instagram posts & export PNG)…"
            className="flex-1"
          />
          <Button size="sm" variant="primary" disabled={!goal.trim() || busy} onClick={() => void generateSkill()}>
            Generate draft
          </Button>
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <SectionTitle icon="add-skill">Add Skill Manually</SectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Input value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Skill name" />
          <Input value={manualDesc} onChange={(e) => setManualDesc(e.target.value)} placeholder="Short description" />
        </div>
        <textarea
          value={manualInstructions}
          onChange={(e) => setManualInstructions(e.target.value)}
          rows={3}
          placeholder="Instructions injected into agent prompt & AGENTS.md"
          className="w-full px-3 py-2 rounded-xl bg-[var(--input-bg)] border border-[var(--line-strong)] text-xs text-ink-100 placeholder:text-ink-500"
        />
        <div className="flex justify-end">
          <Button size="sm" variant="secondary" disabled={!manualName.trim() || busy} onClick={() => void addManualSkill()}>
            Add skill
          </Button>
        </div>
      </Card>

      <Card className="p-4 space-y-2">
        <SectionTitle icon="skills-mcp">Skills ({store.skills.length})</SectionTitle>
        {store.skills.map((skill) => (
          <div key={skill.id} className="flex items-center justify-between py-2 border-t border-[var(--line-subtle)] text-xs gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-ink-100">{skill.name}</div>
              <div className="text-ink-400 truncate">{skill.description}</div>
            </div>
            {skill.builtin ? (
              <Badge tone="purple">built-in</Badge>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "skill.delete", id: skill.id })}>
                <Trash2 size={12} />
              </Button>
            )}
          </div>
        ))}
      </Card>

      <SkillDraftReviewModal
        draft={skillDraft}
        assignableAgents={store.agents}
        onClose={() => setSkillDraft(null)}
        onSaved={(saved, assignedAgentIds) => {
          setSkillDraft(null);
          setGoal("");
          store.pushToast(
            "success",
            assignedAgentIds.length > 0
              ? `Saved reviewed skill "${saved.name}" and assigned it to ${assignedAgentIds.length} teammate(s).`
              : `Saved reviewed skill "${saved.name}" in Skill Factory.`,
          );
        }}
      />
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
      <div className="flex items-center gap-3">
        <SubSectionIcon name="server" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Server & Export</h2>
          <p className="text-xs text-ink-400 mt-0.5">The local server hosts the workspace and streams agent activity.</p>
        </div>
      </div>
      <Card className="p-4 space-y-3">
        <Row label="Status" value={<Badge tone={store.connected ? "green" : "red"}>{store.connected ? "connected" : "offline"}</Badge>} />
        <Row label="Version" value={store.server?.version ?? "0.1.0"} />
        <Row label="Platform" value={store.server?.platform ?? "unknown"} />
        <Row label="Data directory" value={<span className="font-mono text-xs">{store.server?.dataDir}</span>} />
        <Row label="Started" value={store.server?.startedAt ? new Date(store.server.startedAt).toLocaleString() : "—"} />
        <div className="flex items-center gap-2 pt-1">
          <Input value={port} onChange={(e) => setPort(e.target.value)} className="w-32" />
          <Button size="sm" variant="secondary" onClick={() => void store.request({ type: "settings.update", patch: { serverPort: Number(port) } })}>
            Save port
          </Button>
          <span className="text-[11px] text-ink-500">Restart required.</span>
        </div>
      </Card>
      <Card className="p-4">
        <SectionTitle icon="data">Data</SectionTitle>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => void exportData()}>
            <ExternalLink size={13} /> Export redacted JSON
          </Button>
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
  { provider: "opencode", name: "OpenCode", pkg: "opencode acp · v2.4.4 verified", blurb: "Persistent ACP JSON-RPC · 12+ free cloud LLMs (0 account needed)" },
  { provider: "gemini", name: "Gemini CLI", pkg: "@google/gemini-cli", blurb: "Gemini + local open-weight Gemma routing" },
  { provider: "claude", name: "Claude Code", pkg: "@anthropic-ai/claude-code", blurb: "Anthropic CLI + Ollama/OpenRouter OSS bridge" },
  { provider: "codex", name: "Codex CLI", pkg: "@openai/codex", blurb: "OpenAI CLI + --oss local Ollama/LM Studio" },
  { provider: "qwen", name: "Qwen Code", pkg: "@qwen-code/qwen-code", blurb: "Apache-2.0 CLI with free Qwen3 Coder OAuth" },
  { provider: "grok", name: "Grok CLI", pkg: "@vibe-kit/grok-cli", blurb: "xAI Grok terminal coding agent" },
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
          <SectionTitle icon="terminal">Agent CLIs</SectionTitle>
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
              <div className="flex gap-2 mt-2.5">
                <Button
                  size="sm"
                  variant={status?.installed ? "soft" : "secondary"}
                  className="flex-1"
                  disabled={installing !== null}
                  onClick={() => void install(card.provider)}
                >
                  {active ? "Installing…" : status?.installed ? "Reinstall / update" : "Install"}
                </Button>
                {card.provider === "opencode" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={installing !== null}
                    title="Download & SHA-256 verify official OpenCode v2.4.4 release binary into local runtime cache"
                    onClick={() => {
                      setError(null);
                      setInstalling("opencode");
                      void store
                        .request<{ ok: boolean; version?: string }>({ type: "cli.provisionOpenCode" })
                        .then((r) => store.pushToast("success", `OpenCode ${r.version ?? "v2.4.4"} verified via SHA-256 & ready over ACP.`))
                        .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                        .finally(() => setInstalling(null));
                    }}
                  >
                    v2.4.4 SHA-256
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
