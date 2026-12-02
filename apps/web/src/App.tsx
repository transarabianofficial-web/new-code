import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  CalendarClock,
  Check,
  CheckSquare,
  CircleDot,
  Globe,
  Hash,
  HelpCircle,
  KeyRound,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Pin,
  Plug,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import type { Conversation } from "@opencrew/contracts";
import { Avatar, Badge, Button, Input, Modal, StatusDot } from "./components/ui";
import { SpatialAuroraCanvas } from "./components/MotionStudio";
import {
  BuyCreditsModal,
  CHANGELOG_ENTRIES,
  CommandPaletteModal,
  KeyboardShortcutsModal,
  WhatsNewModal,
} from "./components/CommandPalette";
import { cx, timeAgo } from "./lib/format";
import { StoreProvider, useAgentTasks, useStore } from "./lib/store";
import { AgentsView } from "./views/AgentsView";
import { BrowserView } from "./views/BrowserView";
import { ChatView } from "./views/ChatView";
import { ComposioView } from "./views/ComposioView";
import { LibraryView } from "./views/LibraryView";
import { NewAgentModal } from "./views/NewAgentModal";
import { ReaView } from "./views/ReaView";
import { SettingsView } from "./views/SettingsView";
import { TasksView } from "./views/TasksView";
import { ThreadsView } from "./views/ThreadsView";
import { UsageView } from "./views/UsageView";
import { WorkflowsView } from "./views/WorkflowsView";

interface RailItemDef {
  id: string;
  label: string;
  icon: React.ReactNode;
  isActive: (viewKind: string, viewTab?: string) => boolean;
  go: (store: ReturnType<typeof useStore>) => void;
}

const PINNABLE_ITEMS: RailItemDef[] = [
  { id: "workflows", label: "Workflows", icon: <Workflow size={17} />, isActive: (k, t) => k === "workflows" && t !== "schedule", go: (s) => s.setView({ kind: "workflows", tab: "canvas" }) },
  { id: "threads", label: "Threads", icon: <CheckSquare size={17} />, isActive: (k) => k === "threads", go: (s) => s.setView({ kind: "threads" }) },
  { id: "composio", label: "Composio Apps", icon: <Plug size={17} />, isActive: (k) => k === "composio", go: (s) => s.setView({ kind: "composio" }) },
  { id: "schedule", label: "Schedule", icon: <CalendarClock size={17} />, isActive: (k, t) => k === "workflows" && t === "schedule", go: (s) => s.setView({ kind: "workflows", tab: "schedule" }) },
  { id: "usage", label: "Usage", icon: <BarChart3 size={17} />, isActive: (k) => k === "usage", go: (s) => s.setView({ kind: "usage" }) },
  { id: "library", label: "Library", icon: <Archive size={17} />, isActive: (k) => k === "library", go: (s) => s.setView({ kind: "library" }) },
  { id: "providers", label: "Providers", icon: <KeyRound size={17} />, isActive: (k, t) => k === "settings" && t === "providers", go: (s) => s.setView({ kind: "settings", scope: "server", tab: "providers" }) },
  { id: "browser", label: "Browser", icon: <Globe size={17} />, isActive: (k) => k === "browser", go: (s) => s.setView({ kind: "browser" }) },
  { id: "tasks", label: "Tasks", icon: <Zap size={17} />, isActive: (k) => k === "tasks", go: (s) => s.setView({ kind: "tasks" }) },
  { id: "rea", label: "REA Lab", icon: <Sparkles size={17} />, isActive: (k) => k === "rea", go: (s) => s.setView({ kind: "rea" }) },
];

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const store = useStore();
  const [newAgentOpen, setNewAgentOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [chatTab, setChatTab] = useState<"all" | "unread" | "saved">("all");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [buyCreditsOpen, setBuyCreditsOpen] = useState(false);
  const [addServerOpen, setAddServerOpen] = useState(false);
  const [chatSearchTrigger, setChatSearchTrigger] = useState(0);
  const [promoDismissed, setPromoDismissed] = useState(() => localStorage.getItem("opencrew.promoDismissed") === "1");

  // Default to the first DM once the snapshot arrives.
  useEffect(() => {
    if (!store.activeConversationId && store.conversations.length > 0) {
      const firstDm = store.conversations.find((c) => c.kind === "dm") ?? store.conversations[0]!;
      store.setActiveConversationId(firstDm.id);
    }
  }, [store.conversations, store.activeConversationId]);

  // Apply appearance tokens dynamically.
  useEffect(() => {
    document.documentElement.classList.toggle("no-blur", !store.settings.blurEffects);
  }, [store.settings.blurEffects]);

  useEffect(() => {
    const root = document.documentElement;
    const isLight =
      store.settings.theme === "light" ||
      (store.settings.theme === "system" && !matchMedia("(prefers-color-scheme: dark)").matches);
    root.setAttribute("data-theme", isLight ? "light" : "dark");
    root.style.setProperty("--chat-color", store.settings.chatColor || "#db2777");
    root.style.setProperty("--logo-color", store.settings.logoColor || "#c4b5fd");
    root.style.fontSize = `${store.settings.interfaceSize || 100}%`;
  }, [store.settings.theme, store.settings.chatColor, store.settings.logoColor, store.settings.interfaceSize]);

  // Global keyboard shortcuts matching Page 11!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (mod && e.key === "/") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (mod && e.key.toLowerCase() === "b" && !e.shiftKey) {
        e.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setNewAgentOpen(true);
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        store.setView({ kind: "threads" });
        return;
      }
      if (mod && e.key.toLowerCase() === "f" && store.view.kind === "chat") {
        e.preventDefault();
        setChatSearchTrigger((n) => n + 1);
        return;
      }
      if (e.shiftKey && e.key === "Escape") {
        e.preventDefault();
        window.dispatchEvent(new Event("opencrew:focus-composer"));
        return;
      }
      if (e.altKey && e.key === "ArrowLeft" && !e.shiftKey) {
        e.preventDefault();
        store.goBack();
        return;
      }
      if (e.altKey && e.key === "ArrowRight" && !e.shiftKey) {
        e.preventDefault();
        store.goForward();
        return;
      }
      if (e.altKey && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        const list = store.conversations.filter((c) => !c.archived);
        if (list.length === 0) return;
        const idx = list.findIndex((c) => c.id === store.activeConversationId);
        const nextIdx =
          e.key === "ArrowUp"
            ? (idx - 1 + list.length) % list.length
            : (idx + 1) % list.length;
        const target = list[nextIdx]!;
        store.setActiveConversationId(target.id);
        store.setView({ kind: "chat", conversationId: target.id });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [store]);

  const sortedConversations = useMemo(() => {
    const list = [...store.conversations].filter((c) => !c.archived);
    const tabFiltered =
      chatTab === "unread"
        ? list.filter((c) => c.unread > 0)
        : chatTab === "saved"
          ? list.filter((c) => c.starred || c.saved)
          : list;
    const filtered = query
      ? tabFiltered.filter(
          (c) =>
            c.title.toLowerCase().includes(query.toLowerCase()) ||
            c.lastMessagePreview?.toLowerCase().includes(query.toLowerCase()),
        )
      : tabFiltered;
    if (store.settings.chatSort === "manual") return filtered.sort((a, b) => a.sortIndex - b.sortIndex);
    if (store.settings.chatSort === "unread") {
      return filtered.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));
    }
    return filtered.sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  }, [store.conversations, query, chatTab, store.settings.chatSort]);

  const savedCount = store.conversations.filter((c) => !c.archived && (c.starred || c.saved)).length;
  const resolvedTheme: "dark" | "light" =
    store.settings.theme === "light" ||
    (store.settings.theme === "system" && typeof matchMedia !== "undefined" && !matchMedia("(prefers-color-scheme: dark)").matches)
      ? "light"
      : "dark";

  const pinnedIds = store.settings.pinnedNavItems?.length
    ? Array.from(new Set([...store.settings.pinnedNavItems, "composio"]))
    : ["workflows", "threads", "composio", "usage", "library", "browser"];
  const pinnedRailItems = PINNABLE_ITEMS.filter((item) => pinnedIds.includes(item.id));
  const unreadConvs = sortedConversations.filter((c) => c.unread > 0);
  const readConvs = sortedConversations.filter((c) => c.unread === 0);
  const showUnreadGroup = store.settings.unreadInGroup && chatTab === "all" && unreadConvs.length > 0;
  const activeViewTab = store.view.kind === "workflows" ? store.view.tab : store.view.kind === "settings" ? store.view.tab : undefined;
  const inFullScreenSettings = store.view.kind === "settings";
  const currentServer = store.servers.find((s) => s.local) ?? store.servers[0];

  const togglePinNav = (navId: string) => {
    const next = pinnedIds.includes(navId) ? pinnedIds.filter((x) => x !== navId) : [...pinnedIds, navId];
    void store.request({ type: "settings.update", patch: { pinnedNavItems: next } });
  };

  const cycleSort = () => {
    const order: ("recent" | "unread" | "manual")[] = ["recent", "unread", "manual"];
    const next = order[(order.indexOf(store.settings.chatSort) + 1) % order.length]!;
    void store.request({ type: "settings.update", patch: { chatSort: next } });
    store.pushToast("info", `Chat sort: ${next}`);
  };

  const closeAllPopovers = () => {
    setMoreMenuOpen(false);
    setHelpMenuOpen(false);
    setServerMenuOpen(false);
  };

  return (
    <div className="h-full flex bg-transparent text-ink-100 relative" onClick={closeAllPopovers}>
      <SpatialAuroraCanvas theme={resolvedTheme} />

      {/* Live Dynamic Island (Page 18) */}
      {store.settings.dynamicIslandEnabled && <DynamicIslandOverlay />}

      {/* Live Agent Dock (Page 19) */}
      {store.settings.agentDockEnabled && <AgentDockOverlay />}

      {/* Full-screen Settings mode (Pages 7-21) OR Main 3-tier workspace */}
      {inFullScreenSettings ? (
        <main className="flex-1 min-w-0 relative z-10">
          <SettingsView />
        </main>
      ) : (
        <>
          {/* Tier 1: Leftmost Slim Icon Rail */}
          <nav
            className="w-[56px] shrink-0 border-r border-[var(--line-subtle)] bg-ink-950/75 glass flex flex-col items-center py-2.5 gap-1.5 z-30"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Original 3D App Brand Logo */}
            <button
              onClick={() => store.setView({ kind: "chat", conversationId: store.activeConversationId ?? undefined })}
              className="h-9 w-9 rounded-xl overflow-hidden border border-[var(--line-strong)] shadow-md hover:scale-105 transition-transform mb-1 bg-ink-900"
              title="OpenCrew Home"
            >
              <img src="/brand-logo.png" alt="OpenCrew" className="w-full h-full object-cover" draggable={false} />
            </button>

            {/* Primary Chats/Agents icon */}
            <RailButton
              active={store.view.kind === "chat" || store.view.kind === "agents"}
              label="Chats & Agents"
              onClick={() => store.setView({ kind: "chat", conversationId: store.activeConversationId ?? undefined })}
            >
              <MessageSquare size={17} />
            </RailButton>

            {/* Pinned workspace views */}
            {pinnedRailItems.map((item) => (
              <RailButton
                key={item.id}
                active={item.isActive(store.view.kind, activeViewTab)}
                label={item.label}
                onClick={() => item.go(store)}
              >
                {item.icon}
              </RailButton>
            ))}

            {/* "..." More Popover (Page 6) */}
            <div className="relative">
              <RailButton
                active={moreMenuOpen}
                label="More views"
                onClick={() => {
                  setHelpMenuOpen(false);
                  setServerMenuOpen(false);
                  setMoreMenuOpen((v) => !v);
                }}
              >
                <MoreHorizontal size={17} />
              </RailButton>

              {moreMenuOpen && (
                <div className="absolute left-12 top-0 z-50 w-56 rounded-xl border border-ink-700 glass-popover p-1.5 shadow-2xl space-y-0.5">
                  {PINNABLE_ITEMS.map((item) => {
                    const isPinned = pinnedIds.includes(item.id);
                    return (
                      <div key={item.id} className="flex items-center gap-1 rounded-lg hover:bg-ink-800/80 pr-1.5">
                        <button
                          onClick={() => {
                            item.go(store);
                            setMoreMenuOpen(false);
                          }}
                          className="flex-1 flex items-center gap-2.5 px-2.5 py-2 text-xs text-ink-200 hover:text-ink-100 text-left"
                        >
                          <span className="text-ink-400">{item.icon}</span>
                          <span>{item.label}</span>
                        </button>
                        <button
                          onClick={() => togglePinNav(item.id)}
                          title={isPinned ? "Unpin from rail" : "Pin to rail"}
                          className={cx("h-6 w-6 rounded flex items-center justify-center", isPinned ? "text-ink-200" : "text-ink-600 hover:text-ink-300")}
                        >
                          <Pin size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Utility Stack */}
            <div className="mt-auto flex flex-col items-center gap-1.5 w-full">
              {/* Credits sparkle pill */}
              <button
                onClick={() => setBuyCreditsOpen(true)}
                className="flex flex-col items-center gap-0.5 py-1 px-1.5 rounded-lg hover:bg-ink-800/70 transition-colors"
                title={`Credits: ${store.profile.credits}`}
              >
                <Sparkles size={14} className="text-[var(--color-accent-soft)]" />
                <span className="text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-ink-800 text-ink-200 border border-ink-700">
                  {store.profile.credits}
                </span>
              </button>

              {/* Help "?" Popover (Page 23) */}
              <div className="relative">
                <RailButton
                  active={helpMenuOpen}
                  label="Help & What's new"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setServerMenuOpen(false);
                    setHelpMenuOpen((v) => !v);
                  }}
                >
                  <HelpCircle size={17} />
                </RailButton>

                {helpMenuOpen && (
                  <div className="absolute left-12 bottom-0 z-50 w-72 rounded-xl border border-ink-700 glass-popover p-2 shadow-2xl space-y-2">
                    <div className="px-2 py-1 text-[11px] font-semibold text-ink-400">What's new</div>
                    <div className="space-y-1">
                      {CHANGELOG_ENTRIES.map((c) => (
                        <button
                          key={c.title}
                          onClick={() => {
                            setHelpMenuOpen(false);
                            setChangelogOpen(true);
                          }}
                          className="w-full px-2 py-1.5 rounded-lg hover:bg-ink-800 text-left flex items-center justify-between gap-2"
                        >
                          <span className="text-xs text-ink-200 truncate">{c.title}</span>
                          <span className="text-[10px] text-ink-500 shrink-0">{c.date}</span>
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        setHelpMenuOpen(false);
                        setChangelogOpen(true);
                      }}
                      className="w-full px-2 py-1.5 rounded-lg hover:bg-ink-800 text-xs text-[var(--color-accent-soft)] text-left"
                    >
                      Full changelog →
                    </button>
                    <div className="border-t border-ink-700/70 pt-1.5 space-y-0.5 text-xs">
                      <button
                        onClick={() => { setHelpMenuOpen(false); setShortcutsOpen(true); }}
                        className="w-full px-2 py-1.5 rounded-lg hover:bg-ink-800 text-left text-ink-300"
                      >
                        Keyboard shortcuts
                      </button>
                      <button
                        onClick={() => { setHelpMenuOpen(false); store.setView({ kind: "settings", scope: "user", tab: "billing" }); }}
                        className="w-full px-2 py-1.5 rounded-lg hover:bg-ink-800 text-left text-ink-300"
                      >
                        What are credits?
                      </button>
                      <button
                        onClick={() => { setHelpMenuOpen(false); store.setView({ kind: "settings", scope: "user", tab: "computer-use" }); }}
                        className="w-full px-2 py-1.5 rounded-lg hover:bg-ink-800 text-left text-ink-300"
                      >
                        Computer Use & Virtual Browser
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Settings gear */}
              <RailButton
                active={false}
                label="Your settings"
                onClick={() => store.setView({ kind: "settings", scope: "user", tab: "general" })}
              >
                <Settings size={17} />
              </RailButton>

              {/* Server Switcher Avatar (Page 22) */}
              <div className="relative pt-0.5">
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setHelpMenuOpen(false);
                    setServerMenuOpen((v) => !v);
                  }}
                  style={{ backgroundColor: currentServer?.color || "#ea580c" }}
                  className="h-8 w-8 rounded-lg text-white font-bold text-xs flex items-center justify-center shadow hover:opacity-90 transition-opacity"
                  title={currentServer?.name ?? "Server"}
                >
                  {(currentServer?.name ?? "O").slice(0, 1).toUpperCase()}
                </button>

                {serverMenuOpen && (
                  <div className="absolute left-12 bottom-0 z-50 w-64 rounded-xl border border-ink-700 glass-popover p-2 shadow-2xl space-y-2">
                    <div className="px-2 py-1.5 flex items-center justify-between text-xs">
                      <span className="text-ink-400">Your credits</span>
                      <span className="font-semibold text-ink-100 flex items-center gap-1">
                        <Sparkles size={11} className="text-[var(--color-accent-soft)]" />
                        {store.profile.credits}
                      </span>
                    </div>
                    <div className="px-2 pb-1 flex items-center justify-between">
                      <span className="text-xs text-ink-300">Buy credits</span>
                      <button
                        onClick={() => { setServerMenuOpen(false); setBuyCreditsOpen(true); }}
                        className="px-2.5 h-6 rounded-full bg-[var(--color-accent)] text-white text-[11px] font-medium hover:opacity-90"
                      >
                        Get
                      </button>
                    </div>

                    <div className="border-t border-ink-700/70 pt-2">
                      <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-500">Servers</div>
                      {store.servers.map((srv) => (
                        <div key={srv.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-ink-800 text-xs">
                          <span
                            style={{ backgroundColor: srv.color }}
                            className="h-5 w-5 rounded text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                          >
                            {srv.name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="flex-1 truncate text-ink-100">{srv.name}</span>
                          {srv.connected && <Check size={12} className="text-emerald-400" />}
                        </div>
                      ))}
                      <button
                        onClick={() => { setServerMenuOpen(false); setAddServerOpen(true); }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-ink-800 text-xs text-ink-300 text-left mt-0.5"
                      >
                        <Plus size={13} /> Add a server
                      </button>
                    </div>

                    <div className="border-t border-ink-700/70 pt-1.5 space-y-0.5 text-xs">
                      <button
                        onClick={() => {
                          setServerMenuOpen(false);
                          store.setView({ kind: "settings", scope: "server", tab: "server-general" });
                        }}
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-ink-800 text-ink-200"
                      >
                        <span>Server settings</span>
                        <span className="text-ink-500">›</span>
                      </button>
                      <button
                        onClick={() => {
                          setServerMenuOpen(false);
                          store.setView({ kind: "agents" });
                        }}
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-ink-800 text-ink-200"
                      >
                        <span>Manage teammates</span>
                        <span className="text-ink-500">›</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </nav>

          {/* Tier 2: Collapsible Conversations Sidebar (Pages 1 & 3) */}
          <aside
            className={cx(
              "shrink-0 border-r border-[var(--line-subtle)] bg-ink-900/65 glass flex flex-col transition-all overflow-hidden",
              sidebarOpen ? "w-[276px]" : "w-0 border-0",
            )}
          >
            {/* Top Search + Filter + New Agent */}
            <div className="p-3 pb-2 flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="pl-8 h-8 text-xs"
                />
              </div>
              <button
                onClick={cycleSort}
                title={`Sort: ${store.settings.chatSort}`}
                className="h-8 w-8 shrink-0 rounded-lg border border-ink-800 bg-ink-950/60 hover:bg-ink-800 flex items-center justify-center text-ink-400 hover:text-ink-100"
              >
                <SlidersHorizontal size={13} />
              </button>
              <button
                onClick={() => setNewAgentOpen(true)}
                title="New AI teammate (Ctrl+Shift+E)"
                className="h-8 w-8 shrink-0 rounded-lg border border-ink-800 bg-ink-950/60 hover:bg-ink-800 flex items-center justify-center text-ink-300 hover:text-ink-100"
              >
                <Plus size={14} />
              </button>
            </div>

            {/* All | Unread | Saved Tabs */}
            <div className="px-3 pb-2 flex items-center gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "unread", label: "Unread" },
                  { id: "saved", label: savedCount > 0 ? `Saved (${savedCount})` : "Saved" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setChatTab(t.id)}
                  className={cx(
                    "px-2 h-7 rounded-lg text-[11px] transition-colors whitespace-nowrap",
                    chatTab === t.id ? "bg-[var(--chip-hover)] text-ink-100 font-medium" : "text-ink-400 hover:text-ink-200",
                  )}
                >
                  {t.label}
                </button>
              ))}
              <button
                onClick={() => store.setView({ kind: "agents" })}
                className="ml-auto text-[11px] text-ink-400 hover:text-ink-200 px-1.5 h-7 rounded-lg hover:bg-[var(--chip-hover)]"
              >
                Crew ({store.agents.length})
              </button>
            </div>

            {/* Conversation List */}
            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
              {showUnreadGroup && (
                <>
                  <div className="px-2 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                    Unread ({unreadConvs.length})
                  </div>
                  {unreadConvs.map((c) => (
                    <ConversationRow
                      key={c.id}
                      conversation={c}
                      active={store.view.kind === "chat" && store.activeConversationId === c.id}
                      onClick={() => {
                        store.setActiveConversationId(c.id);
                        store.setView({ kind: "chat", conversationId: c.id });
                      }}
                    />
                  ))}
                  {readConvs.length > 0 && (
                    <div className="px-2 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-500">
                      Recent
                    </div>
                  )}
                </>
              )}

              {(showUnreadGroup ? readConvs : sortedConversations).map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  active={store.view.kind === "chat" && store.activeConversationId === conversation.id}
                  onClick={() => {
                    store.setActiveConversationId(conversation.id);
                    store.setView({ kind: "chat", conversationId: conversation.id });
                  }}
                />
              ))}

              {sortedConversations.length === 0 && (
                <div className="px-3 py-8 text-center text-xs text-ink-500">
                  {chatTab === "unread"
                    ? "No unread chats."
                    : chatTab === "saved"
                      ? "No starred or saved chats yet. Use ★ or Save in chat headers."
                      : "No chats yet. Click + to add an agent."}
                </div>
              )}
            </div>

            {/* Dismissible bottom card matching Page 1 */}
            {!promoDismissed && (
              <div className="p-3 pt-1">
                <div className="relative rounded-2xl border border-[var(--line-subtle)] surface-card p-3 flex items-center gap-3">
                  <Avatar value="/avatars/browser-core.png" size={36} color="#0ea5e9" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-ink-100">Agents in Browser</div>
                    <button
                      onClick={() => store.setView({ kind: "browser" })}
                      className="text-[11px] text-[var(--color-accent-soft)] hover:underline"
                    >
                      Open Virtual Browser →
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setPromoDismissed(true);
                      localStorage.setItem("opencrew.promoDismissed", "1");
                    }}
                    className="text-ink-500 hover:text-ink-200 self-start"
                    aria-label="Dismiss card"
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            )}
          </aside>

          {/* Tier 3: Main Content Area */}
          <div className="flex-1 min-w-0 flex flex-col relative z-10">
            {/* Global Top Bar (History arrows + Sidebar toggle + Search trigger) */}
            <div className="h-11 shrink-0 border-b border-[var(--line-subtle)] px-3.5 flex items-center gap-1.5 bg-ink-950/60 backdrop-blur-xl">
              <button
                onClick={store.goBack}
                disabled={!store.canGoBack}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)] disabled:opacity-30 transition-colors"
                title="Back (Alt+←)"
              >
                <ArrowLeft size={14} />
              </button>
              <button
                onClick={store.goForward}
                disabled={!store.canGoForward}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)] disabled:opacity-30 transition-colors"
                title="Forward (Alt+→)"
              >
                <ArrowRight size={14} />
              </button>
              <button
                onClick={() => setSidebarOpen((v) => !v)}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)] transition-colors"
                title="Toggle sidebar (Ctrl+B)"
              >
                <PanelLeft size={14} />
              </button>

              <div className="ml-auto flex items-center gap-2.5">
                <span className="text-[11px] text-ink-400 flex items-center gap-1.5 px-2.5 h-7 rounded-full bg-[var(--chip-bg)] border border-[var(--line-subtle)]">
                  <StatusDot status={store.connected ? "idle" : "error"} />
                  <span className="hidden sm:inline">{store.connected ? "Live" : "Reconnecting…"}</span>
                </span>
                <button
                  onClick={() => setPaletteOpen(true)}
                  className="h-7 px-3 rounded-full border border-[var(--line-subtle)] bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] text-[11px] text-ink-300 hover:text-ink-100 flex items-center gap-2 transition-colors"
                >
                  <Search size={11} />
                  <span className="hidden md:inline">Command</span>
                  <kbd className="text-[10px] font-mono text-ink-400">⌘K</kbd>
                </button>
              </div>
            </div>

            <main className="flex-1 min-h-0">
              {store.view.kind === "chat" && <ChatView searchTrigger={chatSearchTrigger} />}
              {store.view.kind === "workflows" && <WorkflowsView />}
              {store.view.kind === "threads" && <ThreadsView />}
              {store.view.kind === "composio" && <ComposioView />}
              {store.view.kind === "usage" && <UsageView />}
              {store.view.kind === "library" && <LibraryView />}
              {store.view.kind === "tasks" && <TasksView />}
              {store.view.kind === "agents" && <AgentsView onNew={() => setNewAgentOpen(true)} />}
              {store.view.kind === "rea" && <ReaView />}
              {store.view.kind === "browser" && <BrowserView />}
            </main>
          </div>
        </>
      )}

      {/* Global Modals & Overlays */}
      <NewAgentModal open={newAgentOpen} onClose={() => setNewAgentOpen(false)} />
      <CommandPaletteModal open={paletteOpen} onClose={() => setPaletteOpen(false)} onNewAgent={() => setNewAgentOpen(true)} />
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <WhatsNewModal open={changelogOpen} onClose={() => setChangelogOpen(false)} />
      <BuyCreditsModal open={buyCreditsOpen} onClose={() => setBuyCreditsOpen(false)} />
      <AddServerModal open={addServerOpen} onClose={() => setAddServerOpen(false)} />
      <Toasts />
    </div>
  );
}

function RailButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cx(
        "h-9 w-9 rounded-xl flex items-center justify-center transition-all duration-150",
        active
          ? "bg-[var(--color-accent)]/20 text-ink-100 border border-[var(--color-accent)]/45 shadow-[0_0_16px_-4px_color-mix(in_oklab,var(--color-accent)_65%,transparent)]"
          : "text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
      )}
    >
      {children}
    </button>
  );
}

function ConversationRow({ conversation, active, onClick }: { conversation: Conversation; active: boolean; onClick: () => void }) {
  const store = useStore();
  const agent = store.agents.find((a) => a.id === conversation.agentIds[0]);
  const tasks = useAgentTasks(agent?.id);
  const running = tasks.some((t) => t.status === "running");

  return (
    <button
      onClick={onClick}
      className={cx(
        "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-all border",
        active
          ? "bg-[var(--chip-bg)] border-[var(--line-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          : "border-transparent hover:bg-[var(--chip-hover)]",
      )}
    >
      <div className="relative shrink-0">
        {conversation.kind === "channel" ? (
          <div className="h-9 w-9 rounded-xl bg-ink-800 border border-[var(--line-strong)] flex items-center justify-center text-ink-300">
            <Hash size={15} />
          </div>
        ) : (
          <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={36} color={agent?.color} />
        )}
        {running && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-amber-400 border-2 border-ink-900 pulse-dot" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className={cx("text-xs uppercase tracking-wide truncate", conversation.unread > 0 ? "font-semibold text-ink-100" : "font-medium text-ink-200")}>
            {conversation.title}
          </span>
          {conversation.starred && <Star size={10} className="text-amber-400 fill-amber-400 shrink-0" />}
          {conversation.saved && <Bookmark size={10} className="text-sky-400 fill-sky-400 shrink-0" />}
          {conversation.pinned && <CircleDot size={9} className="text-ink-500 shrink-0" />}
          <span className="ml-auto text-[10px] text-ink-500 shrink-0">{timeAgo(conversation.lastMessageAt)}</span>
        </div>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-[11px] text-ink-400 truncate">
            {conversation.lastMessagePreview ?? (agent ? `${agent.provider}/${agent.model}` : "No messages yet")}
          </span>
          {conversation.unread > 0 && (
            <span className="ml-auto h-4 min-w-4 px-1 rounded-full bg-[var(--color-accent)] text-white text-[10px] flex items-center justify-center shrink-0">
              {conversation.unread}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function DynamicIslandOverlay() {
  const store = useStore();
  const workingAgent = store.agents.find((a) => a.status === "working" || a.status === "queued");
  if (!workingAgent && !store.settings.dynamicIslandIdle) return null;
  const widthPx = Math.round(220 * ((store.settings.dynamicIslandWidth || 100) / 100));

  return (
    <button
      onClick={() => {
        if (workingAgent) {
          const dm = store.conversations.find((c) => c.agentIds[0] === workingAgent.id);
          if (dm) {
            store.setActiveConversationId(dm.id);
            store.setView({ kind: "chat", conversationId: dm.id });
          }
        }
      }}
      style={{ width: `${widthPx}px` }}
      className="fixed top-1.5 left-1/2 -translate-x-1/2 z-50 h-7 px-3 rounded-full bg-black/90 border border-ink-700/80 shadow-xl flex items-center justify-center gap-2 text-[11px] text-ink-100 hover:border-ink-500 transition-all"
    >
      <span className={cx("h-2 w-2 rounded-full shrink-0", workingAgent ? "bg-amber-400 pulse-dot" : "bg-emerald-400")} />
      <span className="truncate">
        {workingAgent ? `${workingAgent.name} · ${workingAgent.statusMessage || "Working"}` : `OpenCrew · ${store.agents.length} ready`}
      </span>
    </button>
  );
}

function AgentDockOverlay() {
  const store = useStore();
  const scale = (store.settings.agentDockSize || 100) / 100;
  return (
    <div
      style={{ transform: `translateY(-50%) scale(${scale})` }}
      className={cx(
        "fixed top-1/2 z-40 rounded-2xl border border-ink-700 glass-popover p-1.5 shadow-2xl flex flex-col gap-1.5",
        store.settings.agentDockEdge === "left" ? "left-16" : "right-3",
      )}
    >
      {store.agents.slice(0, 8).map((agent) => {
        const unread = store.conversations.some((c) => c.agentIds.includes(agent.id) && c.unread > 0);
        return (
          <button
            key={agent.id}
            onClick={() => {
              const dm = store.conversations.find((c) => c.agentIds.includes(agent.id));
              if (dm) {
                store.setActiveConversationId(dm.id);
                store.setView({ kind: "chat", conversationId: dm.id });
              }
            }}
            title={`${agent.name} · ${agent.status}`}
            className="relative rounded-xl hover:scale-105 transition-transform"
          >
            <Avatar value={agent.avatar} size={32} color={agent.color} />
            {agent.status === "working" && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 border border-ink-900 pulse-dot" />}
            {unread && store.settings.agentDockShowUnread && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--color-accent)] border border-ink-900" />}
          </button>
        );
      })}
    </div>
  );
}

function AddServerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const submit = async () => {
    if (!name.trim() || !url.trim()) return;
    await store.request({ type: "server.add", name: name.trim(), url: url.trim() });
    setName("");
    setUrl("");
    onClose();
    store.pushToast("success", "Server added to switcher.");
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a server" width="max-w-sm">
      <div className="space-y-4">
        <div>
          <label className="text-xs text-ink-300">Server name</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Production Studio" className="mt-1" autoFocus />
        </div>
        <div>
          <label className="text-xs text-ink-300">Server URL</label>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://crew.example.com" className="mt-1" />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={!name.trim() || !url.trim()}>
            Add server
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useStore();
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => dismissToast(toasts[0]!.id), 5_000);
    return () => clearTimeout(timer);
  }, [toasts, dismissToast]);
  return (
    <div className="fixed bottom-5 right-5 z-50 space-y-2 w-[340px]">
      {toasts.map((toast) => (
        <div key={toast.id} className="glass-popover border border-ink-700 rounded-xl px-4 py-3 text-sm shadow-xl flex items-start gap-2 fade-in">
          <span className={toast.level === "error" ? "text-red-400" : toast.level === "success" ? "text-emerald-400" : "text-sky-400"}>●</span>
          <span className="flex-1 text-ink-100">{toast.text}</span>
          <button onClick={() => dismissToast(toast.id)} className="text-ink-400 hover:text-ink-100">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
