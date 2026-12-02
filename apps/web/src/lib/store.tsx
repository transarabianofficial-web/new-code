import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type {
  Agent,
  AgentTask,
  AppSettings,
  BrowserFrame,
  BrowserStatus,
  BrowserTab,
  ClientRequest,
  Conversation,
  McpServer,
  Message,
  ProviderAccount,
  ResponseEnvelope,
  ServerEvent,
  Skill,
  Snapshot,
  Workflow,
  WorkflowRun,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS } from "@opencrew/contracts";

interface State {
  connected: boolean;
  ready: boolean;
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  tasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  members: Snapshot["members"];
  skills: Skill[];
  mcpServers: McpServer[];
  accounts: ProviderAccount[];
  settings: AppSettings;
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
  members: [],
  skills: [],
  mcpServers: [],
  accounts: [],
  settings: DEFAULT_SETTINGS,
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
  | { type: "event"; event: ServerEvent }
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
        members: action.snapshot.members,
        skills: action.snapshot.skills,
        mcpServers: action.snapshot.mcpServers,
        accounts: action.snapshot.accounts,
        settings: action.snapshot.settings,
        activity: action.snapshot.activity,
        server: action.snapshot.server,
      };
    case "toast.dismiss":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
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
        case "settings.updated":
          return { ...state, settings: event.settings };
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

interface StoreApi extends State {
  request: <T = unknown>(request: ClientRequest) => Promise<T>;
  dismissToast: (id: string) => void;
  syncBrowserStatus: (status: BrowserStatus) => void;
  syncBrowserFrame: (frame: BrowserFrame) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  view: View;
  setView: (view: View) => void;
}

export type View =
  | { kind: "chat"; conversationId?: string }
  | { kind: "tasks" }
  | { kind: "workflows" }
  | { kind: "agents" }
  | { kind: "rea" }
  | { kind: "browser" }
  | { kind: "settings"; tab?: string };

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
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "chat" });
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
        dispatch({ type: "event", event: parsed as ServerEvent });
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
      }, 180_000);
    });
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
      dismissToast,
      syncBrowserStatus,
      syncBrowserFrame,
      activeConversationId,
      setActiveConversationId,
      view,
      setView,
    }),
    [state, request, dismissToast, syncBrowserStatus, syncBrowserFrame, activeConversationId, view],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

// Convenience selectors -----------------------------------------------------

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