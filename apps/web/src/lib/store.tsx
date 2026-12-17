import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type {
  Agent,
  AgentMemoryEntry,
  AgentTask,
  AgentTeam,
  AgentVmState,
  AppSettings,
  BrowserFrame,
  BrowserStatus,
  BrowserTab,
  ClientRequest,
  ComposioState,
  ComputerUseFrame,
  Conversation,
  LiveTokenMonitorSnapshot,
  McpServer,
  McpToolPinRecord,
  Message,
  OpenJevState,
  PendingApproval,
  ProviderAccount,
  ReaCraftProject,
  RecordedSkillStep,
  ResponseEnvelope,
  SecretLeaseRecord,
  SecurityAuditEntry,
  SecurityConfig,
  SecurityRedTeamReport,
  SecurityTaintRecord,
  ServerConnection,
  ServerEvent,
  SharedBrainEntry,
  Skill,
  SkillNeuralNetworkSummary,
  Snapshot,
  SofaState,
  TeamRun,
  UserProfile,
  Workflow,
  WorkflowRun,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS, defaultSecurityConfig } from "@opencrew/contracts";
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
  automaticTriggersPaused: boolean;
  storePersistence: Snapshot["storePersistence"] | null;
  credentialStore: Snapshot["credentialStore"] | null;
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
  sofa: SofaState | null;
  openjev: OpenJevState | null;
  approvals: PendingApproval[];
  sharedBrain: SharedBrainEntry[];
  craftProjects: ReaCraftProject[];
  securityConfig: SecurityConfig;
  securityAudit: SecurityAuditEntry[];
  securityTaints: SecurityTaintRecord[];
  mcpToolPins: McpToolPinRecord[];
  secretLeases: SecretLeaseRecord[];
  lastRedTeamReport: SecurityRedTeamReport | null;
  settings: AppSettings;
  profile: UserProfile;
  servers: ServerConnection[];
  activity: Snapshot["activity"];
  cliProgress: Record<string, { provider: string; phase: string; message: string; percent: number; version?: string }>;
  browserStatus: BrowserStatus | null;
  browserTabs: BrowserTab[];
  browserFrames: Record<string, BrowserFrame>;
  computerFrames: Record<string, ComputerUseFrame>;
  vms: AgentVmState[];
  neuralSummary: SkillNeuralNetworkSummary | null;
  tokenMonitor: LiveTokenMonitorSnapshot | null;
  server: Snapshot["server"] | null;
  toasts: { id: string; level: string; text: string }[];
}

const initial: State = {
  connected: false,
  ready: false,
  automaticTriggersPaused: false,
  storePersistence: null,
  credentialStore: null,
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
  sofa: null,
  openjev: null,
  approvals: [],
  sharedBrain: [],
  craftProjects: [],
  securityConfig: defaultSecurityConfig(),
  securityAudit: [],
  securityTaints: [],
  mcpToolPins: [],
  secretLeases: [],
  lastRedTeamReport: null,
  settings: DEFAULT_SETTINGS,
  profile: DEFAULT_PROFILE,
  servers: [{ id: "srv_local", name: "OpenCrew", url: "", color: "#ea580c", local: true, connected: true }],
  activity: [],
  cliProgress: {},
  browserStatus: null,
  browserTabs: [],
  browserFrames: {},
  computerFrames: {},
  vms: [],
  neuralSummary: null,
  tokenMonitor: null,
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
      return { ...state, connected: action.connected, storePersistence: action.connected ? null : state.storePersistence, credentialStore: action.connected ? null : state.credentialStore };
    case "snapshot":
      return {
        ...state,
        ready: true,
        automaticTriggersPaused: action.snapshot.automaticTriggersPaused === true,
        credentialStore: state.credentialStore && state.credentialStore.version > (action.snapshot.credentialStore?.version ?? -1) ? state.credentialStore : action.snapshot.credentialStore ?? null,
        storePersistence: state.storePersistence && state.storePersistence.version > (action.snapshot.storePersistence?.version ?? -1) ? state.storePersistence : action.snapshot.storePersistence ?? null,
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
        sofa: action.snapshot.sofa ?? null,
        openjev: action.snapshot.openjev ?? null,
        approvals: action.snapshot.approvals ?? [],
        sharedBrain: action.snapshot.sharedBrain ?? [],
        craftProjects: action.snapshot.craftProjects ?? [],
        securityConfig: action.snapshot.securityConfig ?? defaultSecurityConfig(),
        securityAudit: action.snapshot.securityAudit ?? [],
        securityTaints: action.snapshot.securityTaints ?? [],
        mcpToolPins: action.snapshot.mcpToolPins ?? [],
        secretLeases: action.snapshot.secretLeases ?? [],
        lastRedTeamReport: action.snapshot.lastRedTeamReport ?? null,
        settings: { ...DEFAULT_SETTINGS, ...action.snapshot.settings },
        profile: action.snapshot.profile ?? DEFAULT_PROFILE,
        servers: action.snapshot.servers ?? initial.servers,
        activity: action.snapshot.activity,
        vms: action.snapshot.vms ?? [],
        neuralSummary: action.snapshot.neuralSummary ?? null,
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
        case "credentials.status":
          return !state.credentialStore || event.status.version >= state.credentialStore.version ? { ...state, credentialStore: event.status } : state;
        case "store.persistence":
          return !state.storePersistence || event.status.version >= state.storePersistence.version ? { ...state, storePersistence: event.status } : state;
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
        case "conversation.messagesReplaced":
          return {
            ...state,
            messages: [
              ...state.messages.filter((m) => m.conversationId !== event.conversationId),
              ...event.messages,
            ],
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
        case "vm.upsert": {
          const idx = state.vms.findIndex((v) => v.spec.agentId === event.vm.spec.agentId);
          if (idx < 0) return { ...state, vms: [...state.vms, event.vm] };
          const next = [...state.vms];
          next[idx] = event.vm;
          return { ...state, vms: next };
        }
        case "vm.remove":
          return { ...state, vms: state.vms.filter((v) => v.spec.agentId !== event.agentId) };
        case "vm.log":
          return {
            ...state,
            vms: state.vms.map((v) =>
              v.spec.agentId === event.agentId
                ? { ...v, recentLogs: [...v.recentLogs, event.entry].slice(-60) }
                : v,
            ),
          };
        case "computer.frame":
          return {
            ...state,
            computerFrames: { ...state.computerFrames, [event.frame.agentId]: event.frame },
          };
        case "skill.neuralUpdated":
          return { ...state, neuralSummary: event.summary };
        case "token.live":
          return { ...state, tokenMonitor: event.monitor };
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
        case "sofa.updated":
          return { ...state, sofa: event.sofa };
        case "openjev.updated":
          return { ...state, openjev: event.openjev };
        case "approval.upsert":
          return { ...state, approvals: upsert(state.approvals, event.approval) };
        case "approval.remove":
          return { ...state, approvals: state.approvals.filter((a) => a.id !== event.id) };
        case "brain.upsert":
          return { ...state, sharedBrain: upsert(state.sharedBrain, event.entry) };
        case "brain.remove":
          return { ...state, sharedBrain: state.sharedBrain.filter((b) => b.id !== event.id) };
        case "craft.upsert":
          return { ...state, craftProjects: upsert(state.craftProjects, event.project) };
        case "craft.remove":
          return { ...state, craftProjects: state.craftProjects.filter((c) => c.id !== event.id) };
        case "security.updated":
          return { ...state, securityConfig: event.config };
        case "security.auditAdded":
          return { ...state, securityAudit: [...state.securityAudit, event.entry].slice(-300) };
        case "security.pinUpdated":
          return { ...state, mcpToolPins: upsert(state.mcpToolPins, event.pin) };
        case "security.leaseUpdated":
          return { ...state, secretLeases: upsert(state.secretLeases, event.lease) };
        case "security.redTeamUpdated":
          return { ...state, lastRedTeamReport: event.report };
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
  | { kind: "command-center" }
  | { kind: "marketplace" }
  | { kind: "teams"; teamId?: string }
  | { kind: "workflows"; workflowId?: string; tab?: "canvas" | "schedule" }
  | { kind: "threads" }
  | { kind: "skills" }
  | { kind: "usage" }
  | { kind: "library" }
  | { kind: "tasks" }
  | { kind: "agents" }
  | { kind: "composio" }
  | { kind: "rea" }
  | { kind: "security" }
  | { kind: "browser"; agentId?: string; tabId?: string }
  | { kind: "computer"; agentId?: string; tab?: "live" | "video" }
  | { kind: "settings"; scope?: "user" | "server"; tab?: string };

export interface BrowserTeachingState {
  agentId: string;
  agentName: string;
  conversationId?: string;
  recording: boolean;
  startedAt?: string;
  steps: RecordedSkillStep[];
}

export interface ComputerTeachingState {
  agentId: string;
  agentName: string;
  conversationId?: string;
  recording: boolean;
  startedAt?: string;
  steps: RecordedSkillStep[];
}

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
  browserTeaching: BrowserTeachingState | null;
  startBrowserTeaching: (agent: Pick<Agent, "id" | "name">, conversationId?: string) => void;
  setBrowserTeachingRecording: (recording: boolean) => void;
  recordBrowserTeachingStep: (step: Omit<RecordedSkillStep, "id" | "order" | "at">) => void;
  clearBrowserTeaching: () => void;
  computerTeaching: ComputerTeachingState | null;
  startComputerTeaching: (agent: Pick<Agent, "id" | "name">, conversationId?: string) => void;
  setComputerTeachingRecording: (recording: boolean) => void;
  recordComputerTeachingStep: (step: Omit<RecordedSkillStep, "id" | "order" | "at">) => void;
  clearComputerTeaching: () => void;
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
  const [browserTeaching, setBrowserTeaching] = useState<BrowserTeachingState | null>(null);
  const [computerTeaching, setComputerTeaching] = useState<ComputerTeachingState | null>(null);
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
      }, 180_000);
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

  const startBrowserTeaching = useCallback(
    (agent: Pick<Agent, "id" | "name">, conversationId?: string) => {
      setBrowserTeaching({
        agentId: agent.id,
        agentName: agent.name,
        conversationId,
        recording: false,
        steps: [],
      });
    },
    [],
  );

  const setBrowserTeachingRecording = useCallback((recording: boolean) => {
    setBrowserTeaching((prev) =>
      prev
        ? {
            ...prev,
            recording,
            startedAt: recording ? prev.startedAt ?? new Date().toISOString() : prev.startedAt,
          }
        : null,
    );
  }, []);

  const recordBrowserTeachingStep = useCallback(
    (step: Omit<RecordedSkillStep, "id" | "order" | "at">) => {
      setBrowserTeaching((prev) => {
        if (!prev || !prev.recording) return prev;
        const at = new Date().toISOString();
        const last = prev.steps[prev.steps.length - 1];
        // Coalesce consecutive typing on the same target or consecutive scrolls cleanly
        if (last && step.kind === "type" && last.kind === "type" && last.selector === step.selector && step.text) {
          const mergedText = `${last.text ?? ""}${step.text}`;
          const updated = {
            ...last,
            text: mergedText,
            title: `Type "${mergedText.slice(0, 48)}${mergedText.length > 48 ? "…" : ""}"${step.selector ? ` into ${step.selector}` : ""}`,
            at,
          };
          return { ...prev, steps: [...prev.steps.slice(0, -1), updated] };
        }
        if (last && step.kind === "scroll" && last.kind === "scroll") {
          const updated = { ...last, detail: step.detail ?? last.detail, at };
          return { ...prev, steps: [...prev.steps.slice(0, -1), updated] };
        }
        if (last && step.kind === "navigate" && last.kind === "navigate" && last.url === step.url) {
          return prev;
        }
        const full: RecordedSkillStep = {
          ...step,
          id: `rstep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          order: prev.steps.length + 1,
          at,
        };
        return { ...prev, steps: [...prev.steps, full] };
      });
    },
    [],
  );

  const clearBrowserTeaching = useCallback(() => {
    setBrowserTeaching(null);
  }, []);

  const startComputerTeaching = useCallback(
    (agent: Pick<Agent, "id" | "name">, conversationId?: string) => {
      setComputerTeaching({
        agentId: agent.id,
        agentName: agent.name,
        conversationId,
        recording: false,
        steps: [],
      });
    },
    [],
  );

  const setComputerTeachingRecording = useCallback((recording: boolean) => {
    setComputerTeaching((prev) =>
      prev
        ? {
            ...prev,
            recording,
            startedAt: recording ? prev.startedAt ?? new Date().toISOString() : prev.startedAt,
          }
        : null,
    );
  }, []);

  const recordComputerTeachingStep = useCallback(
    (step: Omit<RecordedSkillStep, "id" | "order" | "at">) => {
      setComputerTeaching((prev) => {
        if (!prev || !prev.recording) return prev;
        const at = new Date().toISOString();
        const last = prev.steps[prev.steps.length - 1];
        if (last && step.kind === "type" && last.kind === "type" && last.selector === step.selector && step.text) {
          const mergedText = `${last.text ?? ""}${step.text}`;
          const updated = {
            ...last,
            text: mergedText,
            title: `Type "${mergedText.slice(0, 48)}${mergedText.length > 48 ? "…" : ""}"`,
            at,
          };
          return { ...prev, steps: [...prev.steps.slice(0, -1), updated] };
        }
        if (last && step.kind === "scroll" && last.kind === "scroll") {
          return { ...prev, steps: [...prev.steps.slice(0, -1), { ...last, detail: step.detail ?? last.detail, at }] };
        }
        const full: RecordedSkillStep = {
          ...step,
          id: `cstep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          order: prev.steps.length + 1,
          at,
        };
        return { ...prev, steps: [...prev.steps, full] };
      });
    },
    [],
  );

  const clearComputerTeaching = useCallback(() => {
    setComputerTeaching(null);
  }, []);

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
      browserTeaching,
      startBrowserTeaching,
      setBrowserTeachingRecording,
      recordBrowserTeachingStep,
      clearBrowserTeaching,
      computerTeaching,
      startComputerTeaching,
      setComputerTeachingRecording,
      recordComputerTeachingStep,
      clearComputerTeaching,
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
      browserTeaching,
      startBrowserTeaching,
      setBrowserTeachingRecording,
      recordBrowserTeachingStep,
      clearBrowserTeaching,
      computerTeaching,
      startComputerTeaching,
      setComputerTeachingRecording,
      recordComputerTeachingStep,
      clearComputerTeaching,
    ],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

// Convenience selectors -----------------------------------------------------

export function isTeamOnlyAgent(agent?: Agent): boolean {
  if (!agent) return false;
  if (agent.teamOnly) return true;
  return /^agent_(se|da|acc|gd|smm)_/.test(agent.id);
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

export function useAgentVm(agentId?: string): AgentVmState | undefined {
  const { vms } = useStore();
  return useMemo(
    () => (agentId ? vms.find((v) => v.spec.agentId === agentId) : undefined),
    [vms, agentId],
  );
}
