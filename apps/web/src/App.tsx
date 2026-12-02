import { useEffect, useMemo, useState } from "react";
import { Bot, CheckSquare, ChevronDown, CircleDot, Globe, Hash, Plus, Search, Settings, Sparkles, Workflow, Wrench, X, Zap } from "lucide-react";
import { Avatar, Badge, Button, EmptyState, IconButton, Input, Modal, StatusDot } from "./components/ui";
import { clock, cx, timeAgo } from "./lib/format";
import { StoreProvider, useStore, useAgentTasks } from "./lib/store";
import type { Agent, Conversation } from "@opencrew/contracts";
import { ChatView } from "./views/ChatView";
import { TasksView } from "./views/TasksView";
import { WorkflowsView } from "./views/WorkflowsView";
import { AgentsView } from "./views/AgentsView";
import { ReaView } from "./views/ReaView";
import { BrowserView } from "./views/BrowserView";
import { SettingsView } from "./views/SettingsView";
import { NewAgentModal } from "./views/NewAgentModal";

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
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const activeConversation = store.conversations.find((c) => c.id === store.activeConversationId) ?? null;
  const activeAgent = store.agents.find((a) => a.id === activeConversation?.agentIds[0]);

  // Default to the first DM once the snapshot arrives.
  useEffect(() => {
    if (!store.activeConversationId && store.conversations.length > 0) {
      const firstDm = store.conversations.find((c) => c.kind === "dm") ?? store.conversations[0]!;
      store.setActiveConversationId(firstDm.id);
    }
  }, [store.conversations, store.activeConversationId]);

  useEffect(() => {
    document.documentElement.classList.toggle("no-blur", !store.settings.blurEffects);
  }, [store.settings.blurEffects]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = store.settings.theme === "dark" || (store.settings.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
      root.style.colorScheme = dark ? "dark" : "light";
    };
    apply();
  }, [store.settings.theme]);

  const sortedConversations = useMemo(() => {
    const list = [...store.conversations].filter((c) => !c.archived);
    const filtered = query
      ? list.filter((c) => c.title.toLowerCase().includes(query.toLowerCase()) || c.lastMessagePreview?.toLowerCase().includes(query.toLowerCase()))
      : list;
    if (store.settings.chatSort === "manual") return filtered.sort((a, b) => a.sortIndex - b.sortIndex);
    if (store.settings.chatSort === "unread") {
      return filtered.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));
    }
    return filtered.sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  }, [store.conversations, query, store.settings.chatSort]);

  const unreadTotal = store.conversations.reduce((sum, c) => sum + (c.unread > 0 ? 1 : 0), 0);
  const workingAgents = store.agents.filter((a) => a.status === "working" || a.status === "queued").length;

  return (
    <div className="h-full flex bg-ink-950 text-ink-100">
      {/* Sidebar */}
      <aside className={cx("shrink-0 border-r border-ink-800 bg-ink-900 flex flex-col transition-all", sidebarOpen ? "w-[292px]" : "w-0 overflow-hidden border-0")}>
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-ink-800">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-[var(--color-accent)] to-fuchsia-500 flex items-center justify-center text-white font-bold">
            <Zap size={17} />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">OpenCrew</div>
            <div className="text-[11px] text-ink-400 flex items-center gap-1.5">
              <StatusDot status={store.connected ? "idle" : "error"} />
              {store.connected ? "Local workspace" : "Reconnecting…"}
            </div>
          </div>
          <button className="ml-auto text-ink-400 hover:text-ink-100" onClick={() => setSidebarOpen(false)} aria-label="Collapse sidebar">
            <ChevronDown size={16} className="rotate-90" />
          </button>
        </div>

        <div className="p-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats" className="pl-8 h-8 text-xs" />
          </div>
        </div>

        <div className="px-2 space-y-0.5">
          <NavItem icon={<CheckSquare size={16} />} label="Tasks" badge={store.tasks.filter((t) => t.status === "running" || t.status === "queued").length || undefined}
            active={store.view.kind === "tasks"} onClick={() => store.setView({ kind: "tasks" })} />
          <NavItem icon={<Workflow size={16} />} label="Workflows" active={store.view.kind === "workflows"} onClick={() => store.setView({ kind: "workflows" })} />
          <NavItem icon={<Bot size={16} />} label="Agents" badge={workingAgents || undefined} active={store.view.kind === "agents"} onClick={() => store.setView({ kind: "agents" })} />
          <NavItem icon={<Sparkles size={16} />} label="REA Lab" active={store.view.kind === "rea"} onClick={() => store.setView({ kind: "rea" })} />
          <NavItem icon={<Globe size={16} />} label="Browser" active={store.view.kind === "browser"} onClick={() => store.setView({ kind: "browser" })} />
          <NavItem icon={<Settings size={16} />} label="Settings" active={store.view.kind === "settings"} onClick={() => store.setView({ kind: "settings" })} />
        </div>

        <div className="px-4 pt-5 pb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
            Chats {unreadTotal > 0 && <span className="text-[var(--color-accent-soft)]">· {unreadTotal} unread</span>}
          </span>
          <IconButton label="New agent" onClick={() => setNewAgentOpen(true)} className="h-6 w-6">
            <Plus size={14} />
          </IconButton>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
          {sortedConversations.map((conversation) => (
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
            <div className="px-3 py-6 text-center text-xs text-ink-400">No chats yet. Create an agent to start.</div>
          )}
        </div>

        <div className="p-3 border-t border-ink-800">
          <button onClick={() => setNewAgentOpen(true)} className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-ink-800 transition-colors text-left">
            <div className="h-8 w-8 rounded-lg bg-ink-800 border border-ink-700 flex items-center justify-center">
              <Plus size={15} className="text-ink-300" />
            </div>
            <div>
              <div className="text-xs font-medium">New AI teammate</div>
              <div className="text-[11px] text-ink-400">OpenCode free · Gemini · Claude · Codex</div>
            </div>
          </button>
        </div>
      </aside>

      {!sidebarOpen && (
        <button className="absolute left-3 top-3 z-20 h-8 w-8 rounded-lg bg-ink-800 border border-ink-700 flex items-center justify-center" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
          <Zap size={15} />
        </button>
      )}

      {/* Main */}
      <main className="flex-1 min-w-0 flex flex-col">
        {store.view.kind === "chat" && <ChatView />}
        {store.view.kind === "tasks" && <TasksView />}
        {store.view.kind === "workflows" && <WorkflowsView />}
        {store.view.kind === "agents" && <AgentsView onNew={() => setNewAgentOpen(true)} />}
        {store.view.kind === "rea" && <ReaView />}
        {store.view.kind === "browser" && <BrowserView />}
        {store.view.kind === "settings" && <SettingsView />}
      </main>

      <NewAgentModal open={newAgentOpen} onClose={() => setNewAgentOpen(false)} />
      <Toasts />
    </div>
  );
}

function NavItem({ icon, label, badge, active, onClick }: { icon: React.ReactNode; label: string; badge?: number; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={cx("w-full flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-sm transition-colors", active ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-800/60 hover:text-ink-100")}>
      <span className={active ? "text-[var(--color-accent-soft)]" : "text-ink-400"}>{icon}</span>
      <span className="flex-1 text-left">{label}</span>
      {badge !== undefined && <Badge tone={active ? "purple" : "neutral"}>{badge}</Badge>}
    </button>
  );
}

function ConversationRow({ conversation, active, onClick }: { conversation: Conversation; active: boolean; onClick: () => void }) {
  const store = useStore();
  const agent = store.agents.find((a) => a.id === conversation.agentIds[0]);
  const tasks = useAgentTasks(agent?.id);
  const running = tasks.some((t) => t.status === "running");
  return (
    <button onClick={onClick}
      className={cx("w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-left transition-colors", active ? "bg-ink-800" : "hover:bg-ink-800/50")}>
      <div className="relative">
        {conversation.kind === "channel" ? (
          <div className="h-9 w-9 rounded-xl bg-ink-800 border border-ink-700 flex items-center justify-center text-ink-300"><Hash size={16} /></div>
        ) : (
          <Avatar value={agent?.avatar ?? "🤖"} size={36} color={agent?.color} />
        )}
        {running && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-amber-400 border-2 border-ink-900 pulse-dot" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={cx("text-sm truncate", conversation.unread > 0 ? "font-semibold text-ink-100" : "text-ink-200")}>{conversation.title}</span>
          {conversation.pinned && <CircleDot size={10} className="text-ink-500 shrink-0" />}
          <span className="ml-auto text-[10px] text-ink-500 shrink-0">{timeAgo(conversation.lastMessageAt)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-ink-400 truncate">{conversation.lastMessagePreview ?? (agent ? `${agent.provider}/${agent.model}` : "No messages yet")}</span>
          {conversation.unread > 0 && <span className="ml-auto h-4 min-w-4 px-1 rounded-full bg-[var(--color-accent)] text-white text-[10px] flex items-center justify-center shrink-0">{conversation.unread}</span>}
        </div>
      </div>
    </button>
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
        <div key={toast.id} className="glass border border-ink-700 rounded-xl px-4 py-3 text-sm shadow-xl flex items-start gap-2 fade-in">
          <span className={toast.level === "error" ? "text-red-400" : toast.level === "success" ? "text-emerald-400" : "text-sky-400"}>●</span>
          <span className="flex-1 text-ink-100">{toast.text}</span>
          <button onClick={() => dismissToast(toast.id)} className="text-ink-400 hover:text-ink-100"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
