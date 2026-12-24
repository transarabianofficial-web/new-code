import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type {
  Agent,
  AgentMemoryEntry,
  AgentTask,
  AgentTeam,
  AppSettings,
  BrowserFrame,
  BrowserStatus,
  BrowserTab,
  ClientRequest,
  ComposioState,
  Conversation,
  McpServer,
  Message,
  ProviderAccount,
  ResponseEnvelope,
  ServerConnection,
  ServerEvent,
  Skill,
  Snapshot,
  TeamRun,
  UserProfile,
  Workflow,
  WorkflowRun,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS } from "@opencrew/contracts";
import { playTone, sendBrowserNotification, speakReply } from "./sound";

const DEFAULT_PROFILE: UserProfile = {
  name: "OpenCrew Operator",
  handle: "@operator",
  avatar: "🧑‍💻",
  inviteCode: "opencrew-local-invite",
  licensePlan: "personal",
  credits: 10,
  freeCredits: 10,
  creditActivity: [],
  mobileDevices: [],
};

interface State {
  connected: boolean;
  ready: boolean;
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  tasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  teams: AgentTeam[];
  teamRuns: TeamRun[];
  members: Snapshot["members"];
  skills: Skill[];
  mcpServers: McpServer[];
  accounts: ProviderAccount[];
  memories: AgentMemoryEntry[];
  composio: ComposioState;
  settings: AppSettings;
  profile: UserProfile;
  servers: ServerConnection[];
  activity: Snapshot["activity"];
  cliProgress: Record<string, { provider: string; phase: string; message: string; percent: number; version?: string }>;
  browserStatus: BrowserStatus | null;
  browserTabs: BrowserTab[];
  browserFrames: Record<string, BrowserFrame>;
  server: Snapshot["server"] | null;
  toasts: { id: string; level: string; text: string }[];
}

const initial: State = {
  connected: false,
  ready: false,
  agents: [],
  conversations: [],
  messages: [],
  tasks: [],
  workflows: [],
  workflowRuns: [],
  teams: [],
  teamRuns: [],
  members: [],
  skills: [],
  mcpServers: [],
  accounts: [],
  memories: [],
  composio: { configured: false, mcpAttached: false, toolkits: [] },
  settings: DEFAULT_SETTINGS,
  profile: DEFAULT_PROFILE,
  servers: [{ id: "srv_local", name: "OpenCrew", url: "", color: "#ea580c", local: true, connected: true }],
  activity: [],
  cliProgress: {},
  browserStatus: null,
  browserTabs: [],
  browserFrames: {},
  server: null,
  toasts: [],
};

type Action =
  | { type: "connection"; connected: boolean }
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "settings.patch"; patch: Partial<AppSettings> }
  | { type: "event"; event: ServerEvent }
  | { type: "toast.add"; level: string; text: string }
  | { type: "toast.dismiss"; id: string };

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((x) => x.id === item.id);
  if (index < 0) return [...list, item];
  const next = [...list];
  next[index] = item;
  return next;
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "connection":
      return { ...state, connected: action.connected };
    case "snapshot":
      return {
        ...state,
        ready: true,
        agents: action.snapshot.agents,
        conversations: action.snapshot.conversations,
        messages: action.snapshot.messages,
        tasks: action.snapshot.tasks,
        workflows: action.snapshot.workflows,
        workflowRuns: action.snapshot.workflowRuns,
        teams: action.snapshot.teams ?? [],
        teamRuns: action.snapshot.teamRuns ?? [],
        members: action.snapshot.members,
        skills: action.snapshot.skills,
        mcpServers: action.snapshot.mcpServers,
        accounts: action.snapshot.accounts,
        memories: action.snapshot.memories ?? [],
        composio: action.snapshot.composio ?? initial.composio,
        settings: { ...DEFAULT_SETTINGS, ...action.snapshot.settings },
        profile: action.snapshot.profile ?? DEFAULT_PROFILE,
        servers: action.snapshot.servers ?? initial.servers,
        activity: action.snapshot.activity,
        server: action.snapshot.server,
      };
    case "toast.add":
      return {
        ...state,
        toasts: [...state.toasts, { id: `${Date.now()}-${Math.random()}`, level: action.level, text: action.text }].slice(-5),
      };
    case "toast.dismiss":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
    case "settings.patch":
      return { ...state, settings: { ...DEFAULT_SETTINGS, ...state.settings, ...action.patch } };
    case "event": {
      const event = action.event;
      switch (event.type) {
        case "snapshot":
          return reducer(state, { type: "snapshot", snapshot: event.data });
        case "agent.upsert":
          return { ...state, agents: upsert(state.agents, event.agent) };
        case "agent.remove":
          return { ...state, agents: state.agents.filter((a) => a.id !== event.id) };
        case "conversation.upsert":
          return { ...state, conversations: upsert(state.conversations, event.conversation) };
        case "conversation.remove":
          return {
            ...state,
            conversations: state.conversations.filter((c) => c.id !== event.id),
            messages: state.messages.filter((m) => m.conversationId !== event.id),
          };
        case "message.upsert":
          return { ...state, messages: upsert(state.messages, event.message) };
        case "task.upsert":
          return { ...state, tasks: upsert(state.tasks, event.task) };
        case "workflow.upsert":
          return { ...state, workflows: upsert(state.workflows, event.workflow) };
        case "workflow.remove":
          return { ...state, workflows: state.workflows.filter((w) => w.id !== event.id) };
        case "workflowRun.upsert":
          return { ...state, workflowRuns: upsert(state.workflowRuns, event.run) };
        case "team.upsert":
          return { ...state, teams: upsert(state.teams, event.team) };
        case "team.remove":
          return { ...state, teams: state.teams.filter((t) => t.id !== event.id) };
        case "teamRun.upsert":
          return { ...state, teamRuns: upsert(state.teamRuns, event.run) };
        case "settings.updated":
          return { ...state, settings: { ...DEFAULT_SETTINGS, ...event.settings } };
        case "profile.updated":
          return { ...state, profile: event.profile };
        case "servers.updated":
          return { ...state, servers: event.servers };
        case "cli.progress":
          return { ...state, cliProgress: { ...state.cliProgress, [event.progress.provider]: event.progress } };
        case "providers.status":
          return state.server ? { ...state, server: { ...state.server, providers: event.providers } } : state;
        case "browser.status":
          return { ...state, browserStatus: event.status, browserTabs: event.status.tabs };
        case "browser.tabs":
          return { ...state, browserTabs: event.tabs };
        case "browser.frame":
          return {
            ...state,
            browserFrames: { ...state.browserFrames, [event.frame.tabId]: event.frame },
          };
        case "account.upsert":
          return { ...state, accounts: upsert(state.accounts, event.account) };
        case "account.remove":
          return { ...state, accounts: state.accounts.filter((a) => a.id !== event.id) };
        case "skill.upsert":
          return { ...state, skills: upsert(state.skills, event.skill) };
        case "skill.remove":
          return { ...state, skills: state.skills.filter((s) => s.id !== event.id) };
        case "mcp.upsert":
          return { ...state, mcpServers: upsert(state.mcpServers, event.server) };
        case "mcp.remove":
          return { ...state, mcpServers: state.mcpServers.filter((s) => s.id !== event.id) };
        case "memory.upsert":
          return { ...state, memories: upsert(state.memories, event.memory) };
        case "memory.remove":
          return { ...state, memories: state.memories.filter((m) => m.id !== event.id) };
        case "composio.updated":
          return { ...state, composio: event.composio };
        case "member.upsert":
          return { ...state, members: upsert(state.members, event.member) };
        case "activity":
          return { ...state, activity: [...state.activity, event.event].slice(-200) };
        case "toast":
          return {
            ...state,
            toasts: [...state.toasts, { id: `${Date.now()}-${Math.random()}`, level: event.level, text: event.text }].slice(-5),
          };
        default:
          return state;
      }
    }
    default:
      return state;
  }
}

export type View =
  | { kind: "chat"; conversationId?: string }
  | { kind: "teams"; teamId?: string }
  | { kind: "rooms"; conversationId?: string }
  | { kind: "workflows"; workflowId?: string; tab?: "canvas" | "schedule" }
  | { kind: "threads" }
  | { kind: "skills" }
  | { kind: "usage" }
  | { kind: "library" }
  | { kind: "tasks" }
  | { kind: "agents" }
  | { kind: "composio" }
  | { kind: "rea" }
  | { kind: "browser" }
  | { kind: "copilot" }
  | { kind: "settings"; scope?: "user" | "server"; tab?: string };

interface StoreApi extends State {
  request: <T = unknown>(request: ClientRequest) => Promise<T>;
  pushToast: (level: "info" | "success" | "error", text: string) => void;
  dismissToast: (id: string) => void;
  syncBrowserStatus: (status: BrowserStatus) => void;
  syncBrowserFrame: (frame: BrowserFrame) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  view: View;
  setView: (view: View) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
}

const Ctx = createContext<StoreApi | null>(null);

export function useStore(): StoreApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStore must be inside <StoreProvider>");
  return ctx;
}

export function wsUrl(): string {
  if (typeof location === "undefined") return "ws://127.0.0.1:4777/ws";
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.host}/ws`;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const [activeConversationId, setActiveConversationIdState] = useState<string | null>(null);
  const [history, setHistory] = useState<{ entries: View[]; index: number }>({
    entries: [{ kind: "chat" }],
    index: 0,
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const view = history.entries[history.index] ?? { kind: "chat" };

  const setView = useCallback((next: View) => {
    setHistory((prev) => {
      const current = prev.entries[prev.index];
      if (JSON.stringify(current) === JSON.stringify(next)) return prev;
      const sliced = prev.entries.slice(0, prev.index + 1);
      const nextEntries = [...sliced, next].slice(-40);
      return { entries: nextEntries, index: nextEntries.length - 1 };
    });
    if (next.kind === "chat" && next.conversationId) {
      setActiveConversationIdState(next.conversationId);
    }
  }, []);

  const canGoBack = history.index > 0;
  const canGoForward = history.index < history.entries.length - 1;

  const goBack = useCallback(() => {
    setHistory((prev) => {
      if (prev.index <= 0) return prev;
      const nextIndex = prev.index - 1;
      const target = prev.entries[nextIndex];
      if (target?.kind === "chat" && target.conversationId) setActiveConversationIdState(target.conversationId);
      return { ...prev, index: nextIndex };
    });
  }, []);

  const goForward = useCallback(() => {
    setHistory((prev) => {
      if (prev.index >= prev.entries.length - 1) return prev;
      const nextIndex = prev.index + 1;
      const target = prev.entries[nextIndex];
      if (target?.kind === "chat" && target.conversationId) setActiveConversationIdState(target.conversationId);
      return { ...prev, index: nextIndex };
    });
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const pending = useRef(new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>());
  const reconnect = useRef(0);

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const ws = new WebSocket(wsUrl());
      wsRef.current = ws;
      ws.onopen = () => {
        reconnect.current = 0;
        dispatch({ type: "connection", connected: true });
      };
      ws.onclose = () => {
        dispatch({ type: "connection", connected: false });
        if (closed) return;
        reconnect.current = Math.min(reconnect.current + 1, 10);
        timer = setTimeout(connect, Math.min(500 * reconnect.current, 4_000));
      };
      ws.onerror = () => ws.close();
      ws.onmessage = (raw) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(raw.data));
        } catch {
          return;
        }
        const envelope = parsed as ResponseEnvelope;
        if (envelope && typeof envelope.requestId === "string" && "ok" in envelope) {
          const entry = pending.current.get(envelope.requestId);
          if (entry) {
            pending.current.delete(envelope.requestId);
            if (envelope.ok) entry.resolve(envelope.data);
            else entry.reject(new Error(envelope.error ?? "Request failed"));
          }
          return;
        }
        const event = parsed as ServerEvent;
        dispatch({ type: "event", event });

        // Notification, sound & optional spoken-reply hooks when a run finishes.
        if (event.type === "run.finished") {
          const s = stateRef.current;
          const settings = s.settings;
          const agent = s.agents.find((a) => a.id === event.agentId);
          const agentMode = settings.agentNotifications?.[event.agentId] ?? settings.notificationMode;
          if (settings.completionSound && settings.completionSound !== "off" && agentMode !== "nothing") {
            playTone(settings.completionSound);
          }
          if (settings.desktopNotifications && document.hidden && agentMode !== "nothing") {
            const lastMsg = [...s.messages].reverse().find((m) => m.runId === event.runId);
            const preview = settings.showMessagePreview ? lastMsg?.text.slice(0, 100) : "Task finished";
            sendBrowserNotification(`${agent?.name ?? "Agent"} · ${event.status}`, preview);
          }
          if (settings.readRepliesAloud && event.status === "done") {
            const lastMsg = [...s.messages].reverse().find((m) => m.runId === event.runId);
            if (lastMsg?.text) speakReply(lastMsg.text, { voiceName: settings.ttsVoice, rate: settings.ttsSpeed });
          }
        }
      };
    };
    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      wsRef.current?.close();
    };
  }, []);

  const request = useCallback(function request<T>(request: ClientRequest): Promise<T> {
    if (request.type === "settings.update") {
      dispatch({ type: "settings.patch", patch: request.patch });
    }
    return new Promise<T>((resolve, reject) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error("Not connected to OpenCrew"));
        return;
      }
      const requestId = `req_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      pending.current.set(requestId, { resolve: resolve as (v: unknown) => void, reject });
      ws.send(JSON.stringify({ requestId, request }));
      setTimeout(() => {
        if (pending.current.has(requestId)) {
          pending.current.delete(requestId);
          reject(new Error("Request timed out"));
        }
      }, request.type === "skill.learn" ? 12 * 60_000 : 180_000);
    });
  }, []);

  const setActiveConversationId = useCallback(
    (convId: string | null) => {
      setActiveConversationIdState(convId);
      if (convId && wsRef.current?.readyState === WebSocket.OPEN) {
        void request({ type: "conversation.markRead", id: convId }).catch(() => undefined);
      }
    },
    [request],
  );

  const pushToast = useCallback((level: "info" | "success" | "error", text: string) => {
    dispatch({ type: "toast.add", level, text });
  }, []);
  const dismissToast = useCallback((toastId: string) => dispatch({ type: "toast.dismiss", id: toastId }), []);
  const syncBrowserStatus = useCallback(
    (status: BrowserStatus) => dispatch({ type: "event", event: { type: "browser.status", status } }),
    [],
  );
  const syncBrowserFrame = useCallback(
    (frame: BrowserFrame) => dispatch({ type: "event", event: { type: "browser.frame", frame } }),
    [],
  );

  const api = useMemo<StoreApi>(
    () => ({
      ...state,
      request,
      pushToast,
      dismissToast,
      syncBrowserStatus,
      syncBrowserFrame,
      activeConversationId,
      setActiveConversationId,
      view,
      setView,
      canGoBack,
      canGoForward,
      goBack,
      goForward,
    }),
    [
      state,
      request,
      pushToast,
      dismissToast,
      syncBrowserStatus,
      syncBrowserFrame,
      activeConversationId,
      setActiveConversationId,
      view,
      setView,
      canGoBack,
      canGoForward,
      goBack,
      goForward,
    ],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

// Convenience selectors -----------------------------------------------------

export function isTeamOnlyAgent(agent?: Agent): boolean {
  if (!agent) return false;
  if (agent.teamOnly) return true;
  return /^agent_(se|da|acc|gd)_/.test(agent.id);
}

export function useStandaloneAgents(): Agent[] {
  const { agents } = useStore();
  return useMemo(() => agents.filter((a) => !isTeamOnlyAgent(a)), [agents]);
}

export function useAgent(agentId?: string): Agent | undefined {
  const { agents } = useStore();
  return agents.find((a) => a.id === agentId);
}

export function useConversationMessages(conversationId?: string): Message[] {
  const { messages } = useStore();
  return useMemo(
    () => messages.filter((m) => m.conversationId === conversationId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [messages, conversationId],
  );
}

export function useAgentTasks(agentId?: string): AgentTask[] {
  const { tasks } = useStore();
  return useMemo(
    () =>
      tasks
        .filter((t) => !agentId || t.agentId === agentId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [tasks, agentId],
  );
}
