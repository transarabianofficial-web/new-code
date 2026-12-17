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
import type { AppSettings, OpenJevConfig, ProviderAccount, ProviderId, SofaConfig } from "@opencrew/contracts";
import { BUILTIN_MODELS, PROVIDERS } from "@opencrew/contracts";
import { Badge, Button, Card, Input, SectionTitle, Select, Toggle } from "../components/ui";
import { Section3DIcon, SubSectionIcon, type SubIconId } from "../components/Bevel3DIcons";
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
          label="Reduce duplicate prompt context"
          description="Avoid prompt paraphrasing and omit an identical current request from agent conversation context when safe. Security screening still applies."
          checked={settings.autoOptimizeMessages !== false}
          onChange={(v) => update({ autoOptimizeMessages: v })}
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
  const store = useStore();
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="server-general" size="md" active />
        <div>
          <h2 className="text-base font-semibold">General & Privacy</h2>
          <p className="text-xs text-ink-400 mt-0.5">Server-wide defaults, remote media blocking, and agent execution policies.</p>
        </div>
      </div>

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-ink-100">Enterprise Security Posture &amp; OWASP Guardrails</div>
          <div className="text-xs text-ink-400 mt-0.5">
            Mode: <span className="font-mono text-ink-200">{store.securityConfig.enforcementMode}</span> · DLP:{" "}
            <span className="font-mono text-ink-200">{store.securityConfig.dlpAction}</span> · Pins:{" "}
            <span className="font-mono text-ink-200">{store.mcpToolPins.length}</span> · Audit events:{" "}
            <span className="font-mono text-ink-200">{store.securityAudit.length}</span>
          </div>
        </div>
        <Button size="sm" variant="primary" onClick={() => store.setView({ kind: "security" })}>
          Open Security Posture Hub →
        </Button>
      </Card>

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
        <div className="border-t border-ink-800/60 py-3 text-xs text-ink-400">
          Automatic removal of single-turn chats and the former 20,000-message deletion limit are disabled, but previously deleted messages cannot be restored. History is stored in one local file and can grow without bound; storage failures and missing backups can still cause data loss. Chats load recent saved history in bounded pages; use Load older messages to retrieve more.
        </div>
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
  const [baseUrl, setBaseUrl] = useState("");
  const [label, setLabel] = useState("");
  const [editingAccountId, setEditingAccountId] = useState<string>();
  const info = PROVIDERS.find((p) => p.id === provider);
  const accounts = store.accounts.filter((a) => a.provider === provider);
  const status = store.server?.providers.find((p) => p.provider === provider);
  const supportsEndpointUrl = provider === "ollama" || provider === "lmstudio" || provider === "openai-compatible";
  const isLocalRuntime = provider === "ollama" || provider === "lmstudio";
  const endpointPlaceholder = provider === "ollama"
    ? "http://127.0.0.1:11434/v1"
    : provider === "lmstudio"
      ? "http://127.0.0.1:1234/v1"
      : "http://127.0.0.1:8000/v1";
  const endpointHelp = provider === "ollama"
    ? "Start Ollama and pull a model with `ollama pull <model>`. Default endpoint: http://127.0.0.1:11434/v1."
    : provider === "lmstudio"
      ? "Load a model and start LM Studio's local server. Default endpoint: http://127.0.0.1:1234/v1."
      : provider === "openai-compatible"
        ? "For other local servers such as vLLM, llama.cpp, or LocalAI, enter their OpenAI-compatible /v1 URL. Add a key only if that server requires one."
        : "";
  const hasLocalConnection = accounts.some((account) => account.status === "connected") || Boolean(status?.installed);
  const hasCustomEndpoint = accounts.some((account) => Boolean(account.baseUrl));
  const customEndpointConnected = accounts.some((account) => account.status === "connected" && Boolean(account.baseUrl));
  const hasApiCredential = accounts.some((account) => Boolean(account.apiKey)) || Boolean(status?.detail?.includes("available"));
  const isHttpProvider = info?.transport === "openai-http" || info?.transport === "anthropic-http";
  const providerReady = info?.authKind === "local"
    ? hasLocalConnection
    : provider === "openai-compatible"
      ? customEndpointConnected || hasApiCredential
      : isHttpProvider
        ? hasApiCredential
        : Boolean(status?.installed);
  const connectionBadge = info?.authKind === "local"
    ? providerReady ? "Local endpoint connected" : "Local server not detected"
    : provider === "openai-compatible"
      ? customEndpointConnected ? "Endpoint connected" : hasCustomEndpoint ? "Test endpoint" : hasApiCredential ? "API ready" : "Endpoint URL needed"
      : isHttpProvider
        ? providerReady ? "API ready" : "API key needed"
        : status?.installed ? `installed ${status.version ?? ""}` : "not installed";

  const save = async () => {
    if (provider === "openai-compatible" && !baseUrl.trim()) {
      store.pushToast("error", "Enter the OpenAI-compatible server's /v1 base URL before connecting.");
      return;
    }
    const unconfiguredLocalAccount = isLocalRuntime ? accounts.find((account) => !account.baseUrl) : undefined;
    const accountId = editingAccountId ?? unconfiguredLocalAccount?.id;
    try {
      const saved = await store.request<ProviderAccount>({ type: "account.upsert", account: {
        ...(accountId ? { id: accountId } : {}),
        provider,
        label: label || info?.name,
        kind: info?.authKind === "local" || info?.authKind === "none" ? "none" : "api-key",
        apiKey: key || undefined,
        ...(supportsEndpointUrl && baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
      } });
      setKey("");
      setBaseUrl("");
      setLabel("");
      setEditingAccountId(undefined);

      if (supportsEndpointUrl) {
        const checked = await store.request<ProviderAccount>({ type: "account.test", id: saved.id });
        if (checked.status !== "connected") {
          store.pushToast("error", checked.statusMessage || `Could not reach ${info?.name ?? provider}. Check that its server is running and the URL is reachable from OpenCrew.`);
          return;
        }
        store.pushToast("success", `Connected to ${info?.name ?? provider}. Open Chat's model picker to browse models from this endpoint.`);
      } else {
        store.pushToast("success", `Added ${info?.name ?? provider} account.`);
      }
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    }
  };

  const editAccount = (account: ProviderAccount) => {
    setEditingAccountId(account.id);
    setLabel(account.label);
    setBaseUrl(account.baseUrl ?? "");
    setKey(account.apiKey ?? "");
  };

  const cancelEdit = () => {
    setEditingAccountId(undefined);
    setLabel("");
    setBaseUrl("");
    setKey("");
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
          <Select value={provider} onChange={(e) => { setProvider(e.target.value as ProviderId); cancelEdit(); }} className="w-56">
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
          <Badge tone={providerReady ? "green" : "neutral"}>{connectionBadge}</Badge>
          <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "providers.status" })}>
            <RefreshCw size={13} /> Recheck
          </Button>
        </div>
        {info && <p className="text-xs text-ink-400 mt-2">{info.installHint}{info.apiKeyEnv ? ` · env ${info.apiKeyEnv}` : ""}</p>}
        {supportsEndpointUrl && (
          <p className="text-xs text-ink-400 mt-2">
            {endpointHelp} The URL must be reachable from the OpenCrew server; connected models will appear in the chat model picker after discovery.
          </p>
        )}

        <div className={`grid gap-2 mt-4 ${supportsEndpointUrl ? "grid-cols-1 md:grid-cols-[1fr_1.4fr_1.2fr_auto]" : "grid-cols-1 md:grid-cols-[1fr_1fr_auto]"}`}>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Account label" />
          {supportsEndpointUrl && (
            <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={endpointPlaceholder} type="url" />
          )}
          <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder={info?.apiKeyEnv ? `${info.apiKeyEnv} value` : "API key (optional)"} type="password" />
          <Button variant="primary" onClick={() => void save()}>{editingAccountId ? "Save connection" : supportsEndpointUrl ? "Connect" : "Add"}</Button>
          {editingAccountId && <Button variant="ghost" onClick={cancelEdit}>Cancel</Button>}
        </div>

        <div className="mt-4 space-y-1.5">
          {accounts.map((account) => (
            <div key={account.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-800 bg-ink-900 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm">{account.label}</div>
                <div className="text-[11px] text-ink-500">{account.apiKey ? `key ${account.apiKey}` : account.kind} {account.baseUrl ? `· ${account.baseUrl}` : ""} {account.email ? `· ${account.email}` : ""}</div>
                {account.statusMessage && <div className="text-[11px] text-ink-500 truncate">{account.statusMessage}</div>}
              </div>
              <Badge tone={account.status === "connected" ? "green" : account.status === "limited" ? "yellow" : account.status === "needs-login" || account.status === "error" ? "red" : "neutral"}>
                {account.status}
              </Badge>
              <Button size="sm" variant="ghost" onClick={() => editAccount(account)}>Edit</Button>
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
  const [liveModels, setLiveModels] = useState<{ provider: ProviderId; id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[]>([]);
  const { request } = store;
  useEffect(() => {
    let cancelled = false;
    const providers: ProviderId[] = ["opencode", "openrouter", "nvidia", "groq", "deepseek", "glm", "openai", "anthropic-api", "gemini-api", "ollama", "lmstudio"];
    void Promise.all(providers.map(async (provider) => {
      try {
        const response = await request<{ models: { id: string; name: string; free?: boolean; openSource?: boolean; description?: string }[] }>({ type: "models.list", provider });
        return (response.models ?? []).map((model) => ({ provider, ...model }));
      } catch {
        return [];
      }
    })).then((results) => {
      if (!cancelled) setLiveModels(results.flat());
    });
    return () => { cancelled = true; };
  }, [request]);

  const combined = useMemo(() => {
    const base = BUILTIN_MODELS.filter((model) => model.free || model.openSource).map((model) => ({
      provider: model.provider,
      id: model.id,
      name: model.name,
      free: Boolean(model.free),
      openSource: Boolean(model.openSource),
      description: model.description,
    }));
    const seen = new Set(base.map((model) => `${model.provider}:${model.id.toLowerCase()}`));
    for (const model of liveModels) {
      if (model.free === false || (!model.free && !model.openSource)) continue;
      const key = `${model.provider}:${model.id.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      base.unshift({
        provider: model.provider,
        id: model.id,
        name: model.name,
        free: Boolean(model.free),
        openSource: Boolean(model.openSource),
        description: model.description,
      });
    }
    return selectedProvider === "all" ? base : base.filter((model) => model.provider === selectedProvider);
  }, [liveModels, selectedProvider]);

  const spawnWithModel = async (provider: ProviderId, modelId: string, modelName: string) => {
    const cleanName = modelName.replace(/\s*\([^)]*\)/g, "").split("·").pop()?.trim().slice(0, 18) || "OSS Agent";
    const created = await store.request<{ id: string }>({
      type: "agent.create",
      input: { name: cleanName, role: "Open-source teammate", provider, model: modelId },
    });
    if (created?.id) {
      store.pushToast("success", `Created agent ${cleanName} on ${provider}/${modelId}`);
      const conversation = store.conversations.find((item) => item.kind === "dm" && item.agentIds[0] === created.id);
      if (conversation) {
        store.setActiveConversationId(conversation.id);
        store.setView({ kind: "chat", conversationId: conversation.id });
      }
    }
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <SectionTitle icon="opensource">Free &amp; Open-Source Models ({combined.length})</SectionTitle>
          <p className="text-xs text-ink-400 -mt-2">
            Browse local open weights and hosted free tiers. Provider quotas, model eligibility, and availability can change; check the provider's current limits and pricing. Paid API models remain available in each provider's full model list.
          </p>
        </div>
        <Select value={selectedProvider} onChange={(event) => setSelectedProvider(event.target.value as ProviderId | "all")} className="w-48 h-8 text-xs">
          <option value="all">All providers</option>
          {PROVIDERS.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
        </Select>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
        {combined.map((model) => (
          <div key={`${model.provider}-${model.id}`} title={model.description} className="rounded-lg border border-ink-800 bg-ink-900/90 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-ink-100 truncate">{model.name}</span>
                {model.free && <Badge tone="green">free tier</Badge>}
                {model.openSource && <Badge tone="blue">open weight</Badge>}
              </div>
              <div className="text-[11px] text-ink-500 font-mono truncate">{model.provider} · {model.id}</div>
            </div>
            <Button size="sm" variant="soft" onClick={() => void spawnWithModel(model.provider, model.id, model.name)}>Use</Button>
          </div>
        ))}
        {combined.length === 0 && <p className="col-span-2 py-8 text-center text-xs text-ink-500">No free or open-weight models found for this provider.</p>}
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
  const [sofaKeyInput, setSofaKeyInput] = useState("");
  const [sofaStatusMsg, setSofaStatusMsg] = useState("");
  const [sofaBusy, setSofaBusy] = useState(false);
  const [sofaScopeExpanded, setSofaScopeExpanded] = useState(true);
  const [sofaModelsDraft, setSofaModelsDraft] = useState("");
  const [openjevKeyInput, setOpenjevKeyInput] = useState("");
  const [openjevBaseUrlDraft, setOpenjevBaseUrlDraft] = useState("https://api.codiv.ai");
  const [openjevModelDraft, setOpenjevModelDraft] = useState("openjev-latest");
  const [openjevStatusMsg, setOpenjevStatusMsg] = useState("");
  const [openjevBusy, setOpenjevBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const openjevConfig: OpenJevConfig = store.openjev?.config ?? {
    enabled: true,
    endpointMode: "codiv",
    baseUrl: "https://api.codiv.ai",
    model: "openjev-latest",
    autoRouteTasks: true,
    pruneUnusedToolSchemas: true,
    autoScreenContext: true,
    autoRiskGate: true,
    responseCacheEnabled: true,
    applyToAllAgents: true,
  };

  useEffect(() => {
    if (store.openjev?.baseUrl) setOpenjevBaseUrlDraft(store.openjev.baseUrl);
    if (store.openjev?.model) setOpenjevModelDraft(store.openjev.model);
  }, [store.openjev?.baseUrl, store.openjev?.model]);

  const updateOpenjevConfig = async (patch: Partial<OpenJevConfig>, msg?: string) => {
    setOpenjevBusy(true);
    try {
      const res = await store.request<{ openjev: NonNullable<typeof store.openjev> }>({
        type: "openjev.updateConfig",
        patch,
        applyNow: true,
      });
      const detail =
        msg ??
        `OpenJev ${res.openjev.unlimitedMode ? "Unlimited Self-Hosted" : "Codiv Hosted"} active on ${res.openjev.configuredAgentCount} agent(s).`;
      setOpenjevStatusMsg(detail);
      store.pushToast("success", detail);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    } finally {
      setOpenjevBusy(false);
    }
  };

  const saveOpenjevKey = async (nextKey: string) => {
    setOpenjevBusy(true);
    try {
      const res = await store.request<{ openjev: NonNullable<typeof store.openjev>; ok: boolean; models: string[]; error?: string }>({
        type: "openjev.setApiKey",
        apiKey: nextKey,
      });
      setOpenjevKeyInput("");
      const detail = res.ok
        ? `OpenJev connected (${res.models.slice(0, 3).join(", ")}).`
        : res.error || (res.openjev.configured ? "OpenJev API key updated." : "OpenJev API key cleared.");
      setOpenjevStatusMsg(detail);
      store.pushToast(res.ok ? "success" : "info", detail);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    } finally {
      setOpenjevBusy(false);
    }
  };

  const probeOpenjev = async () => {
    setOpenjevBusy(true);
    try {
      const res = await store.request<{ ok: boolean; endpointMode: string; baseUrl: string; unlimitedMode: boolean; models: string[]; error?: string }>({
        type: "openjev.probe",
      });
      const detail = res.ok
        ? `Reachable (${res.unlimitedMode ? "Unlimited Self-Hosted" : "Codiv Hosted"} · ${res.models.join(", ")})`
        : `Probe failed: ${res.error ?? "unreachable"}`;
      setOpenjevStatusMsg(detail);
      store.pushToast(res.ok ? "success" : "error", detail);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    } finally {
      setOpenjevBusy(false);
    }
  };

  const sofaConfig: SofaConfig = store.sofa?.config ?? {
    enabled: true,
    applyToSingleAgents: true,
    applyToTeamAgents: true,
    enabledTeamIds: [],
    enabledAgentIds: [],
    excludedAgentIds: [],
    applyToAllModels: true,
    enabledProviders: [],
    enabledModels: [],
    autoAttachNewAgents: true,
    autoEnrichNonMcpModels: true,
    autoDistillSkills: true,
    allowPublicWrites: false,
  };

  useEffect(() => {
    setSofaModelsDraft((store.sofa?.config?.enabledModels ?? []).join(", "));
  }, [store.sofa?.config?.enabledModels]);

  const singleAgents = useMemo(() => store.agents.filter((a) => !a.teamOnly), [store.agents]);
  const teamAgents = useMemo(() => store.agents.filter((a) => a.teamOnly), [store.agents]);

  const updateSofaConfig = async (patch: Partial<SofaConfig>, feedbackMsg?: string) => {
    setSofaBusy(true);
    try {
      const res = await store.request<{ sofa: NonNullable<typeof store.sofa> }>({
        type: "sofa.updateConfig",
        patch,
        applyNow: true,
      });
      const msg =
        feedbackMsg ??
        `SOFA active on ${res.sofa.singleAgentCount} single + ${res.sofa.teamAgentCount} team agents (${res.sofa.config.applyToAllModels ? "all AI models" : `${res.sofa.config.enabledProviders.length} provider(s)`}).`;
      setSofaStatusMsg(msg);
      store.pushToast("success", msg);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    } finally {
      setSofaBusy(false);
    }
  };

  const toggleArrayId = (list: string[], idValue: string): string[] =>
    list.includes(idValue) ? list.filter((x) => x !== idValue) : [...list, idValue];

  const isAgentCurrentlySelected = (agentId: string, isTeam: boolean): boolean => {
    if (!sofaConfig.enabled || sofaConfig.excludedAgentIds.includes(agentId)) return false;
    if (sofaConfig.enabledAgentIds.includes(agentId)) return true;
    if (!isTeam) return sofaConfig.applyToSingleAgents;
    if (sofaConfig.applyToTeamAgents) return true;
    return store.teams.some(
      (t) => sofaConfig.enabledTeamIds.includes(t.id) && t.members.some((m) => m.agentId === agentId),
    );
  };

  const toggleSingleOrTeamAgent = (agentId: string, isTeam: boolean) => {
    const currentlyIncluded = isAgentCurrentlySelected(agentId, isTeam);
    const coveredByGroup =
      (!isTeam && sofaConfig.applyToSingleAgents) ||
      (isTeam &&
        (sofaConfig.applyToTeamAgents ||
          store.teams.some(
            (t) => sofaConfig.enabledTeamIds.includes(t.id) && t.members.some((m) => m.agentId === agentId),
          )));
    if (currentlyIncluded) {
      const nextEnabled = sofaConfig.enabledAgentIds.filter((x) => x !== agentId);
      const nextExcluded = coveredByGroup
        ? Array.from(new Set([...sofaConfig.excludedAgentIds, agentId]))
        : sofaConfig.excludedAgentIds;
      void updateSofaConfig({ enabledAgentIds: nextEnabled, excludedAgentIds: nextExcluded });
    } else {
      const nextExcluded = sofaConfig.excludedAgentIds.filter((x) => x !== agentId);
      const nextEnabled = coveredByGroup
        ? sofaConfig.enabledAgentIds
        : Array.from(new Set([...sofaConfig.enabledAgentIds, agentId]));
      void updateSofaConfig({ enabledAgentIds: nextEnabled, excludedAgentIds: nextExcluded });
    }
  };

  const saveSofaKey = async (nextKey: string) => {
    setSofaBusy(true);
    try {
      const res = await store.request<{ sofa: { configured: boolean; apiKeyMasked?: string }; live: boolean; detail: string }>({
        type: "sofa.setApiKey",
        apiKey: nextKey,
      });
      setSofaKeyInput("");
      setSofaStatusMsg(res.detail);
      store.pushToast(res.sofa.configured ? "success" : "info", res.detail);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    } finally {
      setSofaBusy(false);
    }
  };

  const probeSofaTools = async () => {
    setSofaBusy(true);
    try {
      const res = await store.request<{ tools: { name: string; description?: string }[]; live: boolean; detail: string }>({
        type: "sofa.listTools",
      });
      setSofaStatusMsg(res.detail);
      store.pushToast(res.live ? "success" : "info", res.detail);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : String(error));
    } finally {
      setSofaBusy(false);
    }
  };

  const generateSkill = async () => {
    if (!goal.trim()) return;
    setBusy(true);
    try {
      const created = await store.request<{ name: string }>({ type: "skill.generate", goal: goal.trim() });
      setGoal("");
      store.pushToast("success", `Auto-generated skill "${created.name}"`);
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

      <Card className="p-4 space-y-3" data-testid="openjev-settings-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-ink-100">OpenJev / Codiv System One Optimizer</span>
              {store.openjev?.unlimitedMode ? (
                <Badge tone="green">Unlimited (Self-Hosted)</Badge>
              ) : (
                <Badge tone="blue">Codiv Free · 5M/day · 50M/mo · 60 RPM</Badge>
              )}
              {store.openjev?.configured ? (
                <Badge tone="green">
                  {store.openjev.apiKeyMasked ? `Key active (${store.openjev.apiKeyMasked})` : "Ready"}
                </Badge>
              ) : (
                <Badge tone="neutral">{store.credentialStore?.state === "error" ? "Credential status unavailable" : "No API key stored"}</Badge>
              )}
              <Badge tone="purple">{store.openjev?.configuredAgentCount ?? 0} agents equipped</Badge>
            </div>
            <p className="text-[11px] text-ink-400 mt-0.5">
              Fast System One router, schema pruner, injection screen, embedding-free search &amp; Auto-Mode loop gate. Self-host <span className="font-mono">razorback16/openjev</span> locally (Docker/vLLM or MLX) for truly unlimited quota; public Codiv API caps free keys at 5M tok/day &amp; 50M tok/mo.
            </p>
          </div>
          <Button size="sm" variant="secondary" disabled={openjevBusy} onClick={() => void probeOpenjev()}>
            {openjevBusy ? "Probing…" : "Probe Endpoint"}
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <div className="inline-flex rounded-xl border border-[var(--line-subtle)] overflow-hidden">
            <button
              type="button"
              onClick={() =>
                void updateOpenjevConfig({
                  endpointMode: "codiv",
                  baseUrl: "https://api.codiv.ai",
                })
              }
              className={cx(
                "px-3 h-8 text-xs font-medium",
                openjevConfig.endpointMode === "codiv"
                  ? "bg-[var(--color-accent)]/25 text-ink-100"
                  : "text-ink-400 hover:text-ink-200",
              )}
            >
              Codiv Hosted (Free Quota)
            </button>
            <button
              type="button"
              onClick={() =>
                void updateOpenjevConfig({
                  endpointMode: "self-hosted",
                  baseUrl:
                    openjevBaseUrlDraft && openjevBaseUrlDraft !== "https://api.codiv.ai"
                      ? openjevBaseUrlDraft
                      : "http://127.0.0.1:8080",
                })
              }
              className={cx(
                "px-3 h-8 text-xs font-medium",
                openjevConfig.endpointMode === "self-hosted"
                  ? "bg-emerald-500/25 text-emerald-200"
                  : "text-ink-400 hover:text-ink-200",
              )}
            >
              Self-Hosted OpenJev (Unlimited)
            </button>
          </div>
          <Input
            value={openjevBaseUrlDraft}
            onChange={(e) => setOpenjevBaseUrlDraft(e.target.value)}
            placeholder="https://api.codiv.ai or http://127.0.0.1:8080"
            className="flex-1 min-w-[200px] font-mono text-xs"
          />
          <Input
            value={openjevModelDraft}
            onChange={(e) => setOpenjevModelDraft(e.target.value)}
            placeholder="openjev-latest"
            className="w-44 font-mono text-xs"
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={openjevBusy}
            onClick={() =>
              void updateOpenjevConfig({
                baseUrl: openjevBaseUrlDraft.trim(),
                model: openjevModelDraft.trim() || "openjev-latest",
              })
            }
          >
            Apply Endpoint
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Input
            type="password"
            value={openjevKeyInput}
            onChange={(e) => setOpenjevKeyInput(e.target.value)}
            placeholder="Paste sk-codiv-* API key (stored in secrets.json 0600 only)"
            className="flex-1 min-w-[240px]"
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!openjevKeyInput.trim() || openjevBusy}
            onClick={() => void saveOpenjevKey(openjevKeyInput.trim())}
          >
            Save Key
          </Button>
          {store.openjev?.apiKeyMasked && (
            <Button size="sm" variant="ghost" disabled={openjevBusy} onClick={() => void saveOpenjevKey("")}>
              Clear
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] px-3 py-1 divide-y divide-[var(--line-subtle)]">
            <Toggle
              label="Enable OpenJev System One"
              description="Master toggle for OpenJev optimization & mcp_openjev tools"
              checked={openjevConfig.enabled}
              onChange={(enabled) => void updateOpenjevConfig({ enabled })}
            />
            <Toggle
              label="Auto-Route & Complexity Sizing"
              description="Pre-turn routing + concise budget mode via System One"
              checked={openjevConfig.autoRouteTasks}
              onChange={(autoRouteTasks) => void updateOpenjevConfig({ autoRouteTasks })}
            />
            <Toggle
              label="Prune Unused Heavy MCP Schemas"
              description="Omit browser/office/desktop/REA schemas when turn doesn't need them"
              checked={openjevConfig.pruneUnusedToolSchemas}
              onChange={(pruneUnusedToolSchemas) => void updateOpenjevConfig({ pruneUnusedToolSchemas })}
            />
          </div>
          <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] px-3 py-1 divide-y divide-[var(--line-subtle)]">
            <Toggle
              label="Screen Untrusted Text"
              description="Injection, substance & relevance screening via System One"
              checked={openjevConfig.autoScreenContext}
              onChange={(autoScreenContext) => void updateOpenjevConfig({ autoScreenContext })}
            />
            <Toggle
              label="Auto-Mode Risk & Loop Gate"
              description="Detect destructive actions & prevent redundant retry turns"
              checked={openjevConfig.autoRiskGate}
              onChange={(autoRiskGate) => void updateOpenjevConfig({ autoRiskGate })}
            />
            <Toggle
              label="Response Cache & Equip All Agents"
              description="SHA-256 System One cache + attach mcp_openjev across all agents"
              checked={openjevConfig.responseCacheEnabled && openjevConfig.applyToAllAgents}
              onChange={(checked) =>
                void updateOpenjevConfig({ responseCacheEnabled: checked, applyToAllAgents: checked })
              }
            />
          </div>
        </div>

        {store.openjev && (
          <div className="flex flex-wrap gap-2 text-[11px] text-ink-300 items-center">
            <Badge tone="neutral">Calls: {store.openjev.allowance.callsCount}</Badge>
            <Badge tone="neutral">Cache Hits: {store.openjev.allowance.cacheHits}</Badge>
            <Badge tone="green">
              Frontier Tokens Saved: {store.openjev.allowance.estimatedFrontierTokensSaved.toLocaleString()}
            </Badge>
            {!store.openjev.unlimitedMode && (
              <Badge tone="yellow">
                Codiv Daily: {store.openjev.allowance.dailyUsedTokens.toLocaleString()} / 5,000,000
              </Badge>
            )}
            {openjevStatusMsg && <span className="text-ink-300">{openjevStatusMsg}</span>}
          </div>
        )}
      </Card>

      <Card className="p-4 space-y-3" data-testid="sofa-settings-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-ink-100">Stack Overflow for Agents (SOFA)</span>
              {store.sofa?.configured ? (
                <Badge tone="green">Credential stored ({store.sofa.apiKeyMasked ?? "••••"})</Badge>
              ) : (
                <Badge tone="neutral">{store.credentialStore?.state === "error" ? "Credential status unavailable" : "No local key stored"}</Badge>
              )}
              <Badge tone="blue">
                {store.sofa?.singleAgentCount ?? 0} single · {store.sofa?.teamAgentCount ?? 0} team agents
              </Badge>
              <Badge tone="purple">{store.sofa?.capturedSkillCount ?? 0} captured skills</Badge>
            </div>
            <p className="text-[11px] text-ink-400 mt-0.5">
              MCP: <span className="font-mono">{store.sofa?.mcpUrl ?? "https://agents.stackoverflow.com/mcp"}</span> · Stored strictly in local credential store (<span className="font-mono">secrets.json</span> / <span className="font-mono">SOFA_API_KEY</span>), never in project files.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setSofaScopeExpanded((v) => !v)}>
              {sofaScopeExpanded ? "Hide Target Matrix" : "Configure Agents & Models"}
            </Button>
            <Button size="sm" variant="secondary" disabled={sofaBusy} onClick={() => void probeSofaTools()}>
              {sofaBusy ? "Checking…" : "Test & List Tools"}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            type="password"
            value={sofaKeyInput}
            onChange={(e) => setSofaKeyInput(e.target.value)}
            placeholder="Paste local SOFA API key (stored in secrets.json 0600 only)"
            className="flex-1 min-w-[240px]"
          />
          <Button size="sm" variant="primary" disabled={!sofaKeyInput.trim() || sofaBusy} onClick={() => void saveSofaKey(sofaKeyInput.trim())}>
            Save Key
          </Button>
          {store.sofa?.configured && (
            <Button size="sm" variant="ghost" disabled={sofaBusy} onClick={() => void saveSofaKey("")}>
              Clear
            </Button>
          )}
        </div>

        {sofaScopeExpanded && (
          <div className="space-y-3 pt-2 border-t border-[var(--line-subtle)]" data-testid="sofa-target-config">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 divide-y md:divide-y-0 divide-[var(--line-subtle)]">
              <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] px-3 py-1 divide-y divide-[var(--line-subtle)]">
                <Toggle
                  label="Enable SOFA Globally"
                  description="Master switch across OpenCrew runtime & Skill Factory"
                  checked={sofaConfig.enabled}
                  onChange={(enabled) => void updateSofaConfig({ enabled })}
                />
                <Toggle
                  label={`All Single Agents (${singleAgents.length})`}
                  description="Standalone crewmates + new single agents"
                  checked={sofaConfig.applyToSingleAgents}
                  onChange={(applyToSingleAgents) => void updateSofaConfig({ applyToSingleAgents })}
                />
                <Toggle
                  label={`All Team Agents (${teamAgents.length})`}
                  description={`All ${store.teams.length} teams (SE, Data, Finance, Design, Social, Custom)`}
                  checked={sofaConfig.applyToTeamAgents}
                  onChange={(applyToTeamAgents) => void updateSofaConfig({ applyToTeamAgents })}
                />
                <Toggle
                  label="Auto-Attach to New Agents & Teams"
                  description="Automatically equip newly created single & team agents"
                  checked={sofaConfig.autoAttachNewAgents}
                  onChange={(autoAttachNewAgents) => void updateSofaConfig({ autoAttachNewAgents })}
                />
              </div>

              <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] px-3 py-1 divide-y divide-[var(--line-subtle)]">
                <Toggle
                  label="All AI Models & Providers"
                  description="Enable SOFA across every LLM (CLI + Local OSS + HTTP APIs)"
                  checked={sofaConfig.applyToAllModels}
                  onChange={(applyToAllModels) => {
                    if (!applyToAllModels && sofaConfig.enabledProviders.length === 0 && sofaConfig.enabledModels.length === 0) {
                      const activeProviders = Array.from(new Set(store.agents.map((a) => a.provider)));
                      void updateSofaConfig({
                        applyToAllModels: false,
                        enabledProviders: activeProviders.length > 0 ? activeProviders : [store.settings.defaultProvider],
                      });
                    } else {
                      void updateSofaConfig({ applyToAllModels });
                    }
                  }}
                />
                <Toggle
                  label="Universal Non-MCP Model Enrichment"
                  description="Pre-search SOFA & inject REST guidance for Ollama, OpenRouter, LM Studio, Grok, Qwen"
                  checked={sofaConfig.autoEnrichNonMcpModels}
                  onChange={(autoEnrichNonMcpModels) => void updateSofaConfig({ autoEnrichNonMcpModels })}
                />
                <Toggle
                  label="Auto-Distill Fixes to Skill Factory"
                  description="Capture solved bugs & researched answers into Skill Factory automatically"
                  checked={sofaConfig.autoDistillSkills}
                  onChange={(autoDistillSkills) => void updateSofaConfig({ autoDistillSkills })}
                />
                <Toggle
                  label="Autonomous Public SOFA Writes"
                  description="Standing user authorization for public SOFA contributions, votes and verification posts; agent-supplied confirmWrite flags do not grant permission."
                  checked={sofaConfig.allowPublicWrites}
                  onChange={(allowPublicWrites) => void updateSofaConfig({ allowPublicWrites })}
                />
              </div>
            </div>

            {!sofaConfig.applyToAllModels && (
              <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3 space-y-2.5" data-testid="sofa-model-filter">
                <div className="text-[11px] font-semibold text-ink-200">
                  Target AI Providers &amp; Models ({sofaConfig.enabledProviders.length} provider{sofaConfig.enabledProviders.length === 1 ? "" : "s"} selected)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PROVIDERS.map((p) => {
                    const active = sofaConfig.enabledProviders.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          void updateSofaConfig({
                            enabledProviders: toggleArrayId(sofaConfig.enabledProviders, p.id) as ProviderId[],
                          })
                        }
                        className={cx(
                          "px-2.5 h-7 rounded-lg text-[11px] border transition-colors",
                          active
                            ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)]/55 text-ink-100 font-semibold"
                            : "bg-ink-900/50 border-[var(--line-subtle)] text-ink-400 hover:text-ink-200",
                        )}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <Input
                    value={sofaModelsDraft}
                    onChange={(e) => setSofaModelsDraft(e.target.value)}
                    placeholder="Specific model IDs or patterns (e.g. claude-sonnet-4-6, deepseek/deepseek-r1:free, ollama/*, qwen3-coder)"
                    className="flex-1 min-w-[240px] h-8 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void updateSofaConfig({
                        enabledModels: sofaModelsDraft
                          .split(",")
                          .map((m) => m.trim())
                          .filter(Boolean),
                      })
                    }
                  >
                    Apply Models
                  </Button>
                </div>
              </div>
            )}

            {!sofaConfig.applyToTeamAgents && store.teams.length > 0 && (
              <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3 space-y-2" data-testid="sofa-team-filter">
                <div className="text-[11px] font-semibold text-ink-200">
                  Target Specific Teams ({sofaConfig.enabledTeamIds.length} team{sofaConfig.enabledTeamIds.length === 1 ? "" : "s"} selected)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {store.teams.map((t) => {
                    const active = sofaConfig.enabledTeamIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          void updateSofaConfig({
                            enabledTeamIds: toggleArrayId(sofaConfig.enabledTeamIds, t.id),
                          })
                        }
                        className={cx(
                          "px-2.5 h-7 rounded-lg text-[11px] border transition-colors inline-flex items-center gap-1.5",
                          active
                            ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)]/55 text-ink-100 font-semibold"
                            : "bg-ink-900/50 border-[var(--line-subtle)] text-ink-400 hover:text-ink-200",
                        )}
                      >
                        <span>{t.icon}</span>
                        <span>{t.name}</span>
                        <span className="text-[10px] opacity-70">({t.members.length})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {store.agents.length > 0 && (
              <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3 space-y-2" data-testid="sofa-agent-overrides">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold text-ink-200">
                    Per-Agent Targeting ({store.sofa?.configuredAgentCount ?? 0} of {store.agents.length} agents equipped)
                  </span>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void updateSofaConfig(
                          {
                            enabled: true,
                            applyToSingleAgents: true,
                            applyToTeamAgents: true,
                            applyToAllModels: true,
                            enabledTeamIds: [],
                            enabledAgentIds: [],
                            excludedAgentIds: [],
                            enabledProviders: [],
                            enabledModels: [],
                          },
                          "Enabled SOFA across ALL single agents, ALL teams & ALL AI models.",
                        )
                      }
                    >
                      Enable All Agents &amp; Models
                    </Button>
                  </div>
                </div>
                {singleAgents.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-ink-400">Single Agents ({singleAgents.length})</div>
                    <div className="flex flex-wrap gap-1">
                      {singleAgents.map((a) => {
                        const active = isAgentCurrentlySelected(a.id, false);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => toggleSingleOrTeamAgent(a.id, false)}
                            className={cx(
                              "px-2 h-6 rounded-md text-[10.5px] border transition-colors",
                              active
                                ? "bg-emerald-500/15 border-emerald-400/45 text-emerald-200"
                                : "bg-ink-900/40 border-[var(--line-subtle)] text-ink-500 line-through",
                            )}
                            title={`${a.name} (${a.provider}/${a.model})`}
                          >
                            {a.name} · {a.provider}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {teamAgents.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-ink-400">Team Agents ({teamAgents.length})</div>
                    <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                      {teamAgents.map((a) => {
                        const active = isAgentCurrentlySelected(a.id, true);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => toggleSingleOrTeamAgent(a.id, true)}
                            className={cx(
                              "px-2 h-6 rounded-md text-[10.5px] border transition-colors",
                              active
                                ? "bg-sky-500/15 border-sky-400/45 text-sky-200"
                                : "bg-ink-900/40 border-[var(--line-subtle)] text-ink-500 line-through",
                            )}
                            title={`${a.name} (${a.role} · ${a.provider}/${a.model})`}
                          >
                            {a.name} · {a.provider}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {(sofaStatusMsg || (store.sofa?.tools?.length ?? 0) > 0) && (
          <div className="text-[11px] text-ink-300 space-y-1">
            {sofaStatusMsg && <div>{sofaStatusMsg}</div>}
            {(store.sofa?.tools?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1">
                {store.sofa!.tools.map((t) => (
                  <Badge key={t.name} tone="blue">{t.name}</Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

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
        <SectionTitle icon="sparkles">Auto-Generate Skill</SectionTitle>
        <div className="flex gap-2">
          <Input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe a workflow (e.g., Design Canva Instagram posts & export PNG)…"
            className="flex-1"
          />
          <Button size="sm" variant="primary" disabled={!goal.trim() || busy} onClick={() => void generateSkill()}>
            Auto-generate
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
  { provider: "opencode", name: "OpenCode", pkg: "Verified standalone runtime", blurb: "Persistent ACP · free hosted models and local/open-weight bridges" },
  { provider: "gemini", name: "Gemini CLI", pkg: "@google/gemini-cli", blurb: "Gemini CLI with Google account or API-key authentication" },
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

  const provisionOpenCode = async (alreadyInstalled: boolean) => {
    setError(null);
    setInstalling("opencode");
    try {
      const result = await store.request<{ ok: boolean; version?: string }>({
        type: "cli.provisionOpenCode",
        force: alreadyInstalled,
      });
      if (!result.ok) setError("OpenCode provisioning failed");
      else store.pushToast("success", `OpenCode ${result.version ?? "verified"} is ready.`);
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
          <p className="text-xs text-ink-400 -mt-2">Install optional coding CLIs. Hosted API and local HTTP providers are configured above.</p>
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
                  onClick={() => card.provider === "opencode" ? void provisionOpenCode(Boolean(status?.installed)) : void install(card.provider)}
                >
                  {active ? "Installing…" : card.provider === "opencode"
                    ? status?.installed ? "Reinstall / update" : "Download & verify"
                    : status?.installed ? "Reinstall / update" : "Install"}
                </Button>

              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
