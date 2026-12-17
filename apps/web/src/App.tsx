import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Hash,
  PanelLeft,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { TEAM_CATEGORIES, type Conversation } from "@opencrew/contracts";
import { Avatar, Button, Input, Modal, StatusDot } from "./components/ui";
import { Section3DIcon, SubSectionIcon, type SectionIconId } from "./components/Bevel3DIcons";
import { MotionPopover, MotionViewShell, triggerAnimePop } from "./components/MotionStudio";
import {
  BuyCreditsModal,
  CHANGELOG_ENTRIES,
  CommandPaletteModal,
  KeyboardShortcutsModal,
  WhatsNewModal,
} from "./components/CommandPalette";
import { cx, safeHexColor, timeAgo } from "./lib/format";
import { StoreProvider, isTeamOnlyAgent, useAgentTasks, useStandaloneAgents, useStore } from "./lib/store";
import { AgentsView } from "./views/AgentsView";
import { BrowserView } from "./views/BrowserView";
import { ChatView } from "./views/ChatView";
import { CommandCenterView } from "./views/CommandCenterView";
import { ComposioView } from "./views/ComposioView";
import { ComputerUseView } from "./views/ComputerUseView";
import { LibraryView } from "./views/LibraryView";
import { MarketplaceView } from "./views/MarketplaceView";
import { NewAgentModal } from "./views/NewAgentModal";
import { ReaView } from "./views/ReaView";
import { SecurityView } from "./views/SecurityView";
import { SettingsView } from "./views/SettingsView";
import { SkillsView } from "./views/SkillsView";
import { TasksView } from "./views/TasksView";
import { TeamsView } from "./views/TeamsView";
import { ThreadsView } from "./views/ThreadsView";
import { UsageView } from "./views/UsageView";
import { WorkflowsView } from "./views/WorkflowsView";

interface RailItemDef {
  id: string;
  label: string;
  icon3d: SectionIconId;
  isActive: (viewKind: string, viewTab?: string) => boolean;
  go: (store: ReturnType<typeof useStore>) => void;
}

const PINNABLE_ITEMS: RailItemDef[] = [
  { id: "command-center", label: "Command Center", icon3d: "tasks", isActive: (k) => k === "command-center", go: (s) => s.setView({ kind: "command-center" }) },
  { id: "marketplace", label: "Marketplace", icon3d: "credits", isActive: (k) => k === "marketplace", go: (s) => s.setView({ kind: "marketplace" }) },
  { id: "teams", label: "Teams", icon3d: "teams", isActive: (k) => k === "teams", go: (s) => s.setView({ kind: "teams" }) },
  { id: "workflows", label: "Workflows", icon3d: "workflows", isActive: (k, t) => k === "workflows" && t !== "schedule", go: (s) => s.setView({ kind: "workflows", tab: "canvas" }) },
  { id: "threads", label: "Threads", icon3d: "threads", isActive: (k) => k === "threads", go: (s) => s.setView({ kind: "threads" }) },
  { id: "skills", label: "Skill Factory", icon3d: "skills", isActive: (k) => k === "skills", go: (s) => s.setView({ kind: "skills" }) },
  { id: "composio", label: "Composio Apps", icon3d: "composio", isActive: (k) => k === "composio", go: (s) => s.setView({ kind: "composio" }) },
  { id: "schedule", label: "Schedule", icon3d: "schedule", isActive: (k, t) => k === "workflows" && t === "schedule", go: (s) => s.setView({ kind: "workflows", tab: "schedule" }) },
  { id: "usage", label: "Usage", icon3d: "usage", isActive: (k) => k === "usage", go: (s) => s.setView({ kind: "usage" }) },
  { id: "library", label: "Library", icon3d: "library", isActive: (k) => k === "library", go: (s) => s.setView({ kind: "library" }) },
  { id: "providers", label: "Providers", icon3d: "providers", isActive: (k, t) => k === "settings" && t === "providers", go: (s) => s.setView({ kind: "settings", scope: "server", tab: "providers" }) },
  { id: "browser", label: "Browser", icon3d: "browser", isActive: (k) => k === "browser", go: (s) => s.setView({ kind: "browser" }) },
  { id: "computer", label: "Computer Use", icon3d: "agents", isActive: (k) => k === "computer", go: (s) => s.setView({ kind: "computer" }) },
  { id: "tasks", label: "Tasks", icon3d: "tasks", isActive: (k) => k === "tasks", go: (s) => s.setView({ kind: "tasks" }) },
  { id: "rea", label: "Craft & REA", icon3d: "rea", isActive: (k) => k === "rea", go: (s) => s.setView({ kind: "rea" }) },
  { id: "security", label: "Security Posture", icon3d: "providers", isActive: (k) => k === "security", go: (s) => s.setView({ kind: "security" }) },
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
  const [teamsSectionOpen, setTeamsSectionOpen] = useState(true);
  const [collapsedSidebarCats, setCollapsedSidebarCats] = useState<Record<string, boolean>>({});
  const standaloneAgents = useStandaloneAgents();

  useEffect(() => {
    if (!store.activeConversationId && store.conversations.length > 0) {
      const teamConvIds = new Set(store.teams.map((t) => t.conversationId));
      const standaloneDm = store.conversations.find((c) => {
        if (c.kind !== "dm" || c.teamId || teamConvIds.has(c.id)) return false;
        const ag = store.agents.find((a) => a.id === c.agentIds[0]);
        return !isTeamOnlyAgent(ag);
      });
      const firstDm = standaloneDm ?? store.conversations.find((c) => c.kind === "dm") ?? store.conversations[0]!;
      store.setActiveConversationId(firstDm.id);
    }
  }, [store.conversations, store.activeConversationId, store.teams, store.agents]);

  useEffect(() => {
    document.documentElement.classList.toggle("no-blur", !store.settings.blurEffects);
  }, [store.settings.blurEffects]);

  useEffect(() => {
    const root = document.documentElement;
    const isLight =
      store.settings.theme === "light" ||
      (store.settings.theme === "system" && !matchMedia("(prefers-color-scheme: dark)").matches);
    root.setAttribute("data-theme", isLight ? "light" : "dark");
    root.style.setProperty("--chat-color", safeHexColor(store.settings.chatColor, "#6c5ce7"));
    root.style.setProperty("--logo-color", safeHexColor(store.settings.logoColor, "#c4b5fd"));
    root.style.fontSize = `${store.settings.interfaceSize || 100}%`;
  }, [store.settings.theme, store.settings.chatColor, store.settings.logoColor, store.settings.interfaceSize]);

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
    const teamChannelIds = new Set(store.teams.map((t) => t.conversationId));
    const list = [...store.conversations].filter((c) => {
      if (c.archived) return false;
      if (c.teamId || teamChannelIds.has(c.id)) return false;
      if (c.kind === "dm" && c.agentIds.length === 1) {
        const ag = store.agents.find((a) => a.id === c.agentIds[0]);
        if (isTeamOnlyAgent(ag)) return false;
      }
      return true;
    });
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
  }, [store.conversations, store.teams, store.agents, query, chatTab, store.settings.chatSort]);

  const savedCount = store.conversations.filter((c) => !c.archived && (c.starred || c.saved)).length;
  const pendingApprovalCount = store.approvals.filter((a) => a.status === "pending").length;
  const pinnedIds = store.settings.pinnedNavItems?.length
    ? store.settings.pinnedNavItems
    : ["command-center", "marketplace", "teams", "workflows", "rea", "skills", "usage", "browser"];
  const pinnedRailItems = PINNABLE_ITEMS.filter((item) => pinnedIds.includes(item.id));
  const unreadConvs = sortedConversations.filter((c) => c.unread > 0);
  const readConvs = sortedConversations.filter((c) => c.unread === 0);
  const showUnreadGroup = store.settings.unreadInGroup && chatTab === "all" && unreadConvs.length > 0;
  const activeViewTab = store.view.kind === "workflows" ? store.view.tab : store.view.kind === "settings" ? store.view.tab : undefined;
  const inFullScreenSettings = store.view.kind === "settings";
  const currentServer = store.servers.find((s) => s.local) ?? store.servers[0];
  const viewKey = `${store.view.kind}-${activeViewTab ?? ""}`;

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
    <div className="h-full flex bg-ink-950 text-ink-100 relative" onClick={closeAllPopovers}>
      {store.settings.dynamicIslandEnabled && <DynamicIslandOverlay />}
      {store.settings.agentDockEnabled && <AgentDockOverlay />}

      {inFullScreenSettings ? (
        <main className="flex-1 min-w-0 relative z-10">
          <SettingsView />
        </main>
      ) : (
        <>
          {/* Tier 1: Leftmost 3D Beveled Section Icon Rail */}
          <nav
            className="w-[64px] shrink-0 border-r bevel-panel flex flex-col items-center py-2.5 gap-1.5 z-30"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Brand Logo */}
            <button
              onClick={(e) => {
                triggerAnimePop(e.currentTarget);
                store.setView({ kind: "chat", conversationId: store.activeConversationId ?? undefined });
              }}
              className="h-10 w-10 rounded-2xl bevel-tile overflow-hidden hover:scale-105 transition-transform mb-1 bg-ink-900"
              title="OpenCrew Home"
            >
              <img src="/brand-logo.png" alt="OpenCrew" className="w-full h-full object-cover" draggable={false} />
            </button>

            <RailButton
              active={store.view.kind === "chat"}
              label="Chats"
              icon3d="chat"
              onClick={() => store.setView({ kind: "chat", conversationId: store.activeConversationId ?? undefined })}
            />

            <RailButton
              active={store.view.kind === "agents"}
              label="Agents"
              icon3d="agents"
              onClick={() => store.setView({ kind: "agents" })}
            />

            {pinnedRailItems.map((item) => (
              <RailButton
                key={item.id}
                active={item.isActive(store.view.kind, activeViewTab)}
                label={item.label}
                icon3d={item.icon3d}
                onClick={() => item.go(store)}
              />
            ))}

            {/* "..." More Views Popover */}
            <div className="relative">
              <RailButton
                active={moreMenuOpen}
                label="More views"
                icon3d="more"
                onClick={() => {
                  setHelpMenuOpen(false);
                  setServerMenuOpen(false);
                  setMoreMenuOpen((v) => !v);
                }}
              />

              <MotionPopover open={moreMenuOpen} className="absolute left-14 top-0 z-50 w-60 rounded-2xl glass-popover p-2 space-y-1">
                {PINNABLE_ITEMS.map((item) => {
                  const isPinned = pinnedIds.includes(item.id);
                  return (
                    <div key={item.id} className="flex items-center gap-1.5 rounded-xl hover:bg-[var(--chip-hover)] pr-1.5">
                      <button
                        onClick={() => {
                          item.go(store);
                          setMoreMenuOpen(false);
                        }}
                        className="flex-1 flex items-center gap-2.5 px-2 py-1.5 text-xs font-medium text-ink-200 hover:text-ink-100 text-left"
                      >
                        <Section3DIcon name={item.icon3d} size="xs" />
                        <span>{item.label}</span>
                      </button>
                      <button
                        onClick={() => togglePinNav(item.id)}
                        title={isPinned ? "Unpin from rail" : "Pin to rail"}
                        className={cx("h-6 w-6 rounded-lg flex items-center justify-center", isPinned ? "text-ink-100" : "text-ink-500 hover:text-ink-300")}
                      >
                        <Pin size={12} />
                      </button>
                    </div>
                  );
                })}
              </MotionPopover>
            </div>

            {/* Bottom Utility Stack */}
            <div className="mt-auto flex flex-col items-center gap-1.5 w-full pt-1">
              <button
                onClick={(e) => {
                  triggerAnimePop(e.currentTarget);
                  setBuyCreditsOpen(true);
                }}
                className="flex flex-col items-center gap-1 py-1 px-1.5 rounded-xl hover:bg-[var(--chip-hover)] transition-colors"
                title={`Credits: ${store.profile.credits}`}
              >
                <Section3DIcon name="credits" size="xs" />
                <span className="text-[10px] font-semibold px-1.5 rounded-full bevel-pill text-ink-100 flex items-center gap-0.5">
                  <Sparkles size={8} className="text-[var(--color-accent-soft)]" />
                  {store.profile.credits}
                </span>
              </button>

              <div className="relative">
                <RailButton
                  active={helpMenuOpen}
                  label="Help & What's new"
                  icon3d="help"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setServerMenuOpen(false);
                    setHelpMenuOpen((v) => !v);
                  }}
                />

                <MotionPopover open={helpMenuOpen} className="absolute left-14 bottom-0 z-50 w-72 rounded-2xl glass-popover p-2.5 space-y-2">
                  <div className="px-2 py-1 flex items-center gap-2 text-[11px] font-semibold text-ink-300">
                    <SubSectionIcon name="changelog" size="xs" />
                    <span>What's new</span>
                  </div>
                  <div className="space-y-1">
                    {CHANGELOG_ENTRIES.map((c) => (
                      <button
                        key={c.title}
                        onClick={() => {
                          setHelpMenuOpen(false);
                          setChangelogOpen(true);
                        }}
                        className="w-full px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-left flex items-center justify-between gap-2"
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
                    className="w-full px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-xs text-[var(--color-accent-soft)] text-left flex items-center gap-2"
                  >
                    <SubSectionIcon name="sparkles" size="xs" />
                    <span>Full changelog →</span>
                  </button>
                  <div className="border-t border-[var(--line-subtle)] pt-1.5 space-y-0.5 text-xs">
                    <button
                      onClick={() => { setHelpMenuOpen(false); setShortcutsOpen(true); }}
                      className="w-full px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-left text-ink-200 flex items-center gap-2"
                    >
                      <SubSectionIcon name="shortcuts" size="xs" />
                      <span>Keyboard shortcuts</span>
                    </button>
                    <button
                      onClick={() => { setHelpMenuOpen(false); store.setView({ kind: "settings", scope: "user", tab: "billing" }); }}
                      className="w-full px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-left text-ink-200 flex items-center gap-2"
                    >
                      <SubSectionIcon name="credits" size="xs" />
                      <span>What are credits?</span>
                    </button>
                    <button
                      onClick={() => { setHelpMenuOpen(false); store.setView({ kind: "settings", scope: "user", tab: "computer-use" }); }}
                      className="w-full px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-left text-ink-200 flex items-center gap-2"
                    >
                      <SubSectionIcon name="computer-use" size="xs" />
                      <span>Computer Use &amp; Virtual Browser</span>
                    </button>
                  </div>
                </MotionPopover>
              </div>

              <RailButton
                active={false}
                label="Your settings"
                icon3d="settings"
                onClick={() => store.setView({ kind: "settings", scope: "user", tab: "general" })}
              />

              <div className="relative pt-0.5">
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setHelpMenuOpen(false);
                    setServerMenuOpen((v) => !v);
                  }}
                  style={{ backgroundColor: safeHexColor(currentServer?.color, "#ea580c") }}
                  className="h-8 w-8 rounded-xl bevel-tile text-white font-bold text-xs flex items-center justify-center hover:scale-105 transition-transform"
                  title={currentServer?.name ?? "Server"}
                >
                  {(currentServer?.name ?? "O").slice(0, 1).toUpperCase()}
                </button>

                <MotionPopover open={serverMenuOpen} className="absolute left-14 bottom-0 z-50 w-64 rounded-2xl glass-popover p-2.5 space-y-2">
                  <div className="px-2 py-1.5 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-ink-300">
                      <SubSectionIcon name="credits" size="xs" />
                      <span>Your credits</span>
                    </span>
                    <span className="font-semibold text-ink-100 flex items-center gap-1">
                      <Sparkles size={11} className="text-[var(--color-accent-soft)]" />
                      {store.profile.credits}
                    </span>
                  </div>
                  <div className="px-2 pb-1 flex items-center justify-between">
                    <span className="text-xs text-ink-300">Buy credits</span>
                    <button
                      onClick={() => { setServerMenuOpen(false); setBuyCreditsOpen(true); }}
                      className="px-2.5 h-6 rounded-full btn-primary-sheen text-white text-[11px] font-medium"
                    >
                      Get
                    </button>
                  </div>

                  <div className="border-t border-[var(--line-subtle)] pt-2">
                    <div className="px-2 pb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                      <SubSectionIcon name="server" size="xs" />
                      <span>Servers</span>
                    </div>
                    {store.servers.map((srv) => (
                      <div key={srv.id} className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-xs">
                        <span
                          style={{ backgroundColor: safeHexColor(srv.color, "#3b82f6") }}
                          className="h-5 w-5 rounded-lg bevel-tile text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                        >
                          {srv.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="flex-1 truncate text-ink-100">{srv.name}</span>
                        {srv.connected && <Check size={12} className="text-emerald-400" />}
                      </div>
                    ))}
                    <button
                      onClick={() => { setServerMenuOpen(false); setAddServerOpen(true); }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-xs text-ink-300 text-left mt-0.5"
                    >
                      <SubSectionIcon name="add-skill" size="xs" />
                      <span>Add a server</span>
                    </button>
                  </div>

                  <div className="border-t border-[var(--line-subtle)] pt-1.5 space-y-0.5 text-xs">
                    <button
                      onClick={() => {
                        setServerMenuOpen(false);
                        store.setView({ kind: "settings", scope: "server", tab: "server-general" });
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-ink-200"
                    >
                      <span className="flex items-center gap-2">
                        <SubSectionIcon name="server-general" size="xs" />
                        <span>Server settings</span>
                      </span>
                      <span className="text-ink-500">›</span>
                    </button>
                    <button
                      onClick={() => {
                        setServerMenuOpen(false);
                        store.setView({ kind: "agents" });
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-xl hover:bg-[var(--chip-hover)] text-ink-200"
                    >
                      <span className="flex items-center gap-2">
                        <SubSectionIcon name="teammates" size="xs" />
                        <span>Manage teammates</span>
                      </span>
                      <span className="text-ink-500">›</span>
                    </button>
                  </div>
                </MotionPopover>
              </div>
            </div>
          </nav>

          {/* Tier 2: Collapsible Beveled Conversations Sidebar */}
          <aside
            className={cx(
              "shrink-0 border-r bevel-panel flex flex-col transition-all overflow-hidden",
              sidebarOpen ? "w-[280px]" : "w-0 border-0",
            )}
          >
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
                className="h-8 w-8 shrink-0 rounded-xl bevel-btn flex items-center justify-center text-ink-300 hover:text-ink-100"
              >
                <SlidersHorizontal size={13} />
              </button>
              <button
                onClick={(e) => {
                  triggerAnimePop(e.currentTarget);
                  setNewAgentOpen(true);
                }}
                title="New AI teammate (Ctrl+Shift+E)"
                className="h-8 w-8 shrink-0 rounded-xl btn-primary-sheen text-white flex items-center justify-center"
              >
                <Plus size={14} />
              </button>
            </div>

            <div className="px-2.5 pb-2 flex items-center gap-0.5">
              {(
                [
                  { id: "all", label: "All", icon: "all" as const },
                  { id: "unread", label: "Unread", icon: "unread" as const },
                  { id: "saved", label: savedCount > 0 ? `Saved (${savedCount})` : "Saved", icon: "saved" as const },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setChatTab(t.id)}
                  className={cx(
                    "px-1.5 h-7 rounded-xl text-[10.5px] transition-all whitespace-nowrap inline-flex items-center gap-1",
                    chatTab === t.id ? "bevel-pill text-ink-100 font-semibold" : "text-ink-400 hover:text-ink-200",
                  )}
                >
                  <SubSectionIcon name={t.icon} size="xs" active={chatTab === t.id} />
                  <span>{t.label}</span>
                </button>
              ))}
              <button
                onClick={() => store.setView({ kind: "agents" })}
                className="ml-auto text-[10.5px] text-ink-300 hover:text-ink-100 px-1.5 h-7 rounded-xl hover:bg-[var(--chip-hover)] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <SubSectionIcon name="teammates" size="xs" />
                <span>Crew ({standaloneAgents.length})</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
              {/* Teams main section -> Team Categories -> Individual Teams */}
              {chatTab === "all" && store.teams.length > 0 && (
                <div className="pb-2 mb-1 border-b border-[var(--line-subtle)]/70">
                  <div className="flex items-center justify-between px-1.5 py-1">
                    <button
                      type="button"
                      onClick={() => setTeamsSectionOpen((v) => !v)}
                      className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-300 hover:text-ink-100"
                    >
                      {teamsSectionOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      <span>Teams</span>
                      <span className="text-[10px] font-normal text-ink-500">({store.teams.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => store.setView({ kind: "teams" })}
                      className="text-[10px] text-[var(--color-accent-soft)] hover:underline font-medium"
                    >
                      Studio →
                    </button>
                  </div>
                  {teamsSectionOpen && (
                    <div className="mt-1 space-y-1.5 pl-1">
                      {TEAM_CATEGORIES.map((cat) => {
                        const catTeams = store.teams.filter((t) => {
                          const catMatch =
                            t.category === cat.label ||
                            (cat.id === "software-engineering" && t.domain === "software-engineering") ||
                            (cat.id === "data-analysis" && t.domain === "data-analysis") ||
                            (cat.id === "accounting" && t.domain === "accounting") ||
                            (cat.id === "graphic-design" && t.domain === "graphic-design") ||
                            (cat.id === "social-media-marketing" && t.domain === "social-media-marketing") ||
                            (cat.id === "custom" && t.domain === "custom" && !TEAM_CATEGORIES.slice(0, 5).some((c) => c.label === t.category));
                          if (!catMatch) return false;
                          if (!query) return true;
                          return (
                            t.name.toLowerCase().includes(query.toLowerCase()) ||
                            cat.label.toLowerCase().includes(query.toLowerCase())
                          );
                        });
                        if (catTeams.length === 0) return null;
                        const catCollapsed = Boolean(collapsedSidebarCats[cat.id]);
                        return (
                          <div key={cat.id} className="space-y-0.5">
                            <div className="w-full flex items-center justify-between px-1 py-0.5 rounded-lg hover:bg-[var(--chip-hover)]">
                              <button
                                type="button"
                                aria-label={`Toggle ${cat.label}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedSidebarCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }));
                                }}
                                className="p-0.5 rounded text-ink-400 hover:text-ink-100 shrink-0"
                              >
                                {catCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCollapsedSidebarCats((prev) => ({ ...prev, [cat.id]: false }));
                                  if (catTeams[0]) store.setView({ kind: "teams", teamId: catTeams[0].id });
                                }}
                                className="flex-1 flex items-center justify-between px-1 text-[10.5px] font-medium text-ink-400 hover:text-ink-100 min-w-0 text-left"
                              >
                                <span className="truncate">{cat.label}</span>
                                <span className="text-[9.5px] text-ink-500 ml-1 shrink-0">{catTeams.length}</span>
                              </button>
                            </div>
                            {!catCollapsed && (
                              <div className="pl-2.5 space-y-0.5">
                                {catTeams.map((team) => {
                                  const isSelected =
                                    store.view.kind === "teams" && store.view.teamId === team.id;
                                  return (
                                    <button
                                      key={team.id}
                                      type="button"
                                      onClick={() => store.setView({ kind: "teams", teamId: team.id })}
                                      className={cx(
                                        "w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl text-xs transition-all text-left",
                                        isSelected
                                          ? "bevel-card text-ink-100 font-medium"
                                          : "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                                      )}
                                    >
                                      <span className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-xs shrink-0">{team.icon}</span>
                                        <span className="truncate">{team.name}</span>
                                      </span>
                                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[var(--chip-bg)] text-ink-400 shrink-0">
                                        {team.members.length}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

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

            {!promoDismissed && (
              <div className="p-3 pt-1">
                <div className="relative rounded-2xl bevel-card p-3 flex items-center gap-3">
                  <Section3DIcon name="browser" size="sm" active />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-ink-100">Agents in Browser</div>
                    <button
                      onClick={() => store.setView({ kind: "browser" })}
                      className="text-[11px] text-[var(--color-accent-soft)] hover:underline font-medium"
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
            <div className="h-12 shrink-0 border-b bevel-panel px-3.5 flex items-center gap-1.5">
              <button
                onClick={store.goBack}
                disabled={!store.canGoBack}
                className="h-8 w-8 rounded-xl bevel-btn flex items-center justify-center text-ink-300 hover:text-ink-100 disabled:opacity-30"
                title="Back (Alt+←)"
              >
                <ArrowLeft size={14} />
              </button>
              <button
                onClick={store.goForward}
                disabled={!store.canGoForward}
                className="h-8 w-8 rounded-xl bevel-btn flex items-center justify-center text-ink-300 hover:text-ink-100 disabled:opacity-30"
                title="Forward (Alt+→)"
              >
                <ArrowRight size={14} />
              </button>
              <button
                onClick={() => setSidebarOpen((v) => !v)}
                className="h-8 w-8 rounded-xl bevel-btn flex items-center justify-center text-ink-300 hover:text-ink-100"
                title="Toggle sidebar (Ctrl+B)"
              >
                <PanelLeft size={14} />
              </button>

              <div className="ml-auto flex items-center gap-2">
                <button
                  onClick={() => store.setView({ kind: "command-center" })}
                  className={cx(
                    "h-7 px-2.5 rounded-full bevel-pill text-[11px] flex items-center gap-1.5 font-medium transition-colors",
                    pendingApprovalCount > 0 ? "text-amber-200 border border-amber-400/40" : "text-ink-200 hover:text-ink-100",
                  )}
                  title="Command Center (Inbox Approvals, Fleet Audit & Shared Brain)"
                >
                  <span>Command Center</span>
                  {pendingApprovalCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-black font-bold text-[10px]">
                      {pendingApprovalCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => store.setView({ kind: "security" })}
                  className={cx(
                    "h-7 px-2.5 rounded-full bevel-pill text-[11px] hidden sm:flex items-center gap-1.5 font-medium transition-colors",
                    store.securityConfig.emergencyKillSwitch
                      ? "text-red-200 border border-red-400/50 bg-red-500/15"
                      : "text-ink-200 hover:text-ink-100",
                  )}
                  title="Security Posture, Firewall, Scanner & Enterprise Guardrails"
                >
                  <span>{store.securityConfig.emergencyKillSwitch ? "Kill Switch ON" : "Security"}</span>
                </button>
                <button
                  onClick={() => store.setView({ kind: "marketplace" })}
                  className="h-7 px-2.5 rounded-full bevel-pill text-[11px] text-ink-200 hover:text-ink-100 hidden md:flex items-center gap-1.5 font-medium"
                  title="Crew Marketplace & Dr. Eggbot Architect"
                >
                  <span>Marketplace</span>
                </button>
                <span className="text-[11px] text-ink-200 flex items-center gap-1.5 px-3 h-7 rounded-full bevel-pill font-medium">
                  <StatusDot status={store.connected ? "idle" : "error"} />
                  <span className="hidden sm:inline">{store.connected ? "Live" : "Reconnecting…"}</span>
                </span>
                <button
                  onClick={() => setPaletteOpen(true)}
                  className="h-7 px-3 rounded-full bevel-pill text-[11px] text-ink-200 hover:text-ink-100 flex items-center gap-2 font-medium"
                >
                  <Search size={11} />
                  <span className="hidden md:inline">Command</span>
                  <kbd className="text-[10px] font-mono text-ink-400">⌘K</kbd>
                </button>
              </div>
            </div>

            {store.credentialStore?.state === "error" && (
              <div role="alert" className="shrink-0 bg-amber-950 text-amber-100 px-4 py-2 text-sm flex flex-wrap gap-2 items-center">
                <span className="flex-1">The local credentials file is unreadable or invalid. Some integrations may appear unconfigured. Inspect the file and restore a trusted backup before changing credentials.</span>
                <button className="underline font-semibold" disabled={!store.connected} onClick={() => void store.request({ type: "credentials.check" }).catch((error) => store.pushToast("error", error instanceof Error ? error.message : String(error)))}>Recheck</button>
              </div>
            )}
            {store.storePersistence?.state === "save-failed" && (
              <div role="alert" className="shrink-0 bg-red-950 text-red-100 px-4 py-2 text-sm flex flex-wrap gap-2 items-center">
                <span className="flex-1">Saving the local store failed. Recent changes may be lost. Check storage and permissions; keep this app open while resolving the issue.</span>
                <button className="underline font-semibold" disabled={!store.connected} onClick={() => void store.request({ type: "store.retrySave" }).catch((error) => store.pushToast("error", error instanceof Error ? error.message : String(error)))}>Retry save</button>
              </div>
            )}
            <main className="flex-1 min-h-0 overflow-hidden">
              <MotionViewShell viewKey={viewKey}>
                {store.view.kind === "chat" && <ChatView searchTrigger={chatSearchTrigger} />}
                {store.view.kind === "command-center" && <CommandCenterView />}
                {store.view.kind === "marketplace" && <MarketplaceView />}
                {store.view.kind === "teams" && <TeamsView />}
                {store.view.kind === "workflows" && <WorkflowsView />}
                {store.view.kind === "threads" && <ThreadsView />}
                {store.view.kind === "skills" && <SkillsView />}
                {store.view.kind === "composio" && <ComposioView />}
                {store.view.kind === "usage" && <UsageView />}
                {store.view.kind === "library" && <LibraryView />}
                {store.view.kind === "tasks" && <TasksView />}
                {store.view.kind === "agents" && <AgentsView onNew={() => setNewAgentOpen(true)} />}
                {store.view.kind === "rea" && <ReaView />}
                {store.view.kind === "security" && <SecurityView />}
                {store.view.kind === "browser" && <BrowserView />}
                {store.view.kind === "computer" && <ComputerUseView />}
              </MotionViewShell>
            </main>
          </div>
        </>
      )}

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
  icon3d,
  onClick,
}: {
  active: boolean;
  label: string;
  icon3d: SectionIconId;
  onClick: () => void;
}) {
  return (
    <button
      onClick={(e) => {
        triggerAnimePop(e.currentTarget);
        onClick();
      }}
      title={label}
      aria-label={label}
      className={cx(
        "relative p-1 rounded-2xl flex items-center justify-center transition-transform duration-150 hover:scale-105 active:translate-y-[1px]",
      )}
    >
      {active && (
        <motion.span
          layoutId="rail-active-bevel"
          transition={{ type: "spring", stiffness: 520, damping: 34 }}
          className="absolute inset-0 rounded-2xl ring-2 ring-[var(--color-accent)] bg-[var(--color-accent)]/16 shadow-[0_0_16px_color-mix(in_oklab,var(--color-accent)_55%,transparent)]"
        />
      )}
      <Section3DIcon name={icon3d} size="sm" active={active} className="relative z-10" />
    </button>
  );
}

function ConversationRow({ conversation, active, onClick }: { conversation: Conversation; active: boolean; onClick: () => void }) {
  const store = useStore();
  const agent = store.agents.find((a) => a.id === conversation.agentIds[0]);
  const tasks = useAgentTasks(agent?.id);
  const running = tasks.some((t) => t.status === "running" || t.status === "queued") || agent?.status === "working" || agent?.status === "queued";

  return (
    <button
      data-agent-track="1"
      onClick={onClick}
      className={cx(
        "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-2xl text-left transition-all border",
        active
          ? "bevel-card border-[var(--color-accent)]/45"
          : "border-transparent hover:bg-[var(--chip-hover)]",
      )}
    >
      <div className="relative shrink-0">
        {conversation.kind === "channel" ? (
          <div className="h-11 w-11 rounded-xl bevel-tile bg-ink-800 flex items-center justify-center text-ink-100">
            <Hash size={17} />
          </div>
        ) : (
          <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={48} color={agent?.color} status={running ? "working" : agent?.status} />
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
            {conversation.lastMessagePreview ?? (agent ? `${agent.role} · ${agent.skills.length} skills` : "No messages yet")}
          </span>
          {conversation.unread > 0 && (
            <span className="ml-auto h-4 min-w-4 px-1 rounded-full btn-primary-sheen text-white text-[10px] flex items-center justify-center shrink-0">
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
  const standaloneAgents = useStandaloneAgents();
  const workingAgent = store.agents.find((a) => a.status === "working" || a.status === "queued");
  if (!workingAgent && !store.settings.dynamicIslandIdle) return null;
  const widthPx = Math.round(220 * ((store.settings.dynamicIslandWidth || 100) / 100));

  return (
    <button
      onClick={() => {
        if (workingAgent) {
          const team = store.teams.find((t) => t.members.some((m) => m.agentId === workingAgent.id));
          if (team && isTeamOnlyAgent(workingAgent)) {
            store.setView({ kind: "teams", teamId: team.id });
            return;
          }
          const dm = store.conversations.find((c) => c.agentIds[0] === workingAgent.id);
          if (dm) {
            store.setActiveConversationId(dm.id);
            store.setView({ kind: "chat", conversationId: dm.id });
          }
        }
      }}
      style={{ width: `${widthPx}px` }}
      className="fixed top-1.5 left-1/2 -translate-x-1/2 z-50 h-7 px-3 rounded-full bevel-pill flex items-center justify-center gap-2 text-[11px] text-ink-100 transition-all"
    >
      <span className={cx("h-2 w-2 rounded-full shrink-0", workingAgent ? "bg-amber-400 pulse-dot" : "bg-emerald-400")} />
      <span className="truncate">
        {workingAgent ? `${workingAgent.name} · ${workingAgent.statusMessage || "Working"}` : `OpenCrew · ${standaloneAgents.length} ready`}
      </span>
    </button>
  );
}

function AgentDockOverlay() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const scale = (store.settings.agentDockSize || 100) / 100;
  return (
    <div
      style={{ transform: `translateY(-50%) scale(${scale})` }}
      className={cx(
        "fixed top-1/2 z-40 rounded-2xl glass-popover p-1.5 flex flex-col gap-1.5",
        store.settings.agentDockEdge === "left" ? "left-18" : "right-3",
      )}
    >
      {standaloneAgents.slice(0, 8).map((agent) => {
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
            <Avatar value={agent.avatar} size={40} color={agent.color} status={agent.status} />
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
        <div key={toast.id} className="glass-popover rounded-2xl px-4 py-3 text-sm flex items-start gap-2 fade-in">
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
