import { TaskPlanCard } from "../components/TaskPlanCard";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  AudioLines,
  Bookmark,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownRight,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Laptop,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  MicOff,
  Monitor,
  PanelRight,
  Paperclip,
  Pencil,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Server,
  Smile,
  Sparkles,
  Square,
  Star,
  Terminal,
  Users,
  Volume2,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import type {
  Agent,
  AgentStep,
  Attachment,
  Message,
  ProviderId,
  RecordedSkillStep,
  Skill,
  TurnUsage,
  WorkspaceFile,
} from "@opencrew/contracts";
import {
  PROVIDERS,
  contextWindowForModel,
  defaultSpecializedTasksForRole,
  formatCompactTokens,
  isProviderId,
  modelsForProvider,
  optimizeMessageForAgent,
} from "@opencrew/contracts";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { AgentEnvironmentPanel } from "../components/AgentEnvironmentPanel";
import { ComposioBrandLogo } from "../components/ComposioBrandLogo";
import { AgentStage3D, Avatar, Badge, Button, EmptyState, IconButton, Input, Modal, Textarea, StatusDot } from "../components/ui";
import { MotionFade, MotionPopover, VoiceOrbCanvas, triggerAnimePop } from "../components/MotionStudio";
import { Markdown } from "../lib/markdown";
import { useStore, useConversationMessages } from "../lib/store";
import { clock, cx, formatBytes, safeBackdropHref, safeHexColor, safeHref, timeAgo, tokens, usd } from "../lib/format";
import { playTone, speakReply } from "../lib/sound";

const SWITCHER_PROVIDERS: ProviderId[] = [
  "opencode", "openrouter", "nvidia", "groq", "deepseek", "glm", "openai", "anthropic-api", "gemini-api",
  "gemini", "claude", "codex", "qwen", "grok", "ollama", "lmstudio", "openai-compatible", "acp",
];

export function ChatView({ searchTrigger }: { searchTrigger?: number }) {
  const store = useStore();
  const conversation = store.conversations.find((c) => c.id === store.activeConversationId);
  const channelTeam =
    conversation?.kind === "channel" && conversation.teamId
      ? store.teams.find((t) => t.id === conversation.teamId)
      : undefined;
  const channelAgents = useMemo(() => {
    if (!channelTeam) return [] as Agent[];
    return channelTeam.members
      .map((m) => store.agents.find((a) => a.id === m.agentId))
      .filter((a): a is Agent => Boolean(a));
  }, [channelTeam, store.agents]);
  const agent = store.agents.find((a) => a.id === conversation?.agentIds[0]);
  const liveMessages = useConversationMessages(conversation?.id);
  const [history, setHistory] = useState<{ conversationId: string; messages: Message[]; beforeId: string | null; omittedCount: number; loading: boolean; error?: string } | null>(null);
  const historyGeneration = useRef(0);
  const [historyReload, setHistoryReload] = useState(0);
  const messages = useMemo(() => {
    const byId = new Map<string, Message>();
    if (history && history.conversationId === conversation?.id) for (const message of history.messages) byId.set(message.id, message);
    // Live events and the initial snapshot take precedence over fetched pages.
    for (const message of liveMessages) byId.set(message.id, message);
    return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [history, conversation?.id, liveMessages]);

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [threadDropdownOpen, setThreadDropdownOpen] = useState(false);

  // OPEN33 dual-pane provider + model switcher state
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [browseProvider, setBrowseProvider] = useState<ProviderId>(
    isProviderId(agent?.provider) ? agent.provider : store.settings.defaultProvider,
  );
  const [modelSearch, setModelSearch] = useState("");
  const [liveModels, setLiveModels] = useState<{ id: string; name: string; free?: boolean; openSource?: boolean }[]>([]);
  const [addKeyOpen, setAddKeyOpen] = useState(false);
  const [inlineApiKey, setInlineApiKey] = useState("");

  // OPEN31 composer "+" menu + submenus
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [teachMenuOpen, setTeachMenuOpen] = useState(false);
  const [teachLocalModalOpen, setTeachLocalModalOpen] = useState(false);
  const [localSkillName, setLocalSkillName] = useState("");
  const [localSkillGoal, setLocalSkillGoal] = useState("");
  const [localRecording, setLocalRecording] = useState(false);
  const [localRecordedSteps, setLocalRecordedSteps] = useState<RecordedSkillStep[]>([]);
  const [localCommandInput, setLocalCommandInput] = useState("");
  const [localNoteInput, setLocalNoteInput] = useState("");
  const [localSaving, setLocalSaving] = useState(false);
  const [localRunningCmd, setLocalRunningCmd] = useState(false);
  const localBeforeFilesRef = useRef<Map<string, number>>(new Map());

  // Main-panel embedded Side Chat state
  interface SideChatEntry {
    id: string;
    role: "user" | "agent";
    text: string;
    at: string;
    usage?: TurnUsage;
  }
  const [sideChatOpen, setSideChatOpen] = useState(false);
  const [sideMessagesByConv, setSideMessagesByConv] = useState<Record<string, SideChatEntry[]>>({});
  const [sideInput, setSideInput] = useState("");
  const [sideLoading, setSideLoading] = useState(false);
  const sideInputRef = useRef<HTMLTextAreaElement>(null);
  const sideScrollRef = useRef<HTMLDivElement>(null);

  // Per-agent / per-model context token popover state
  const [contextPopoverOpen, setContextPopoverOpen] = useState(false);
  const [structuringSpec, setStructuringSpec] = useState(false);
  const pendingAgentApprovals = useMemo(
    () =>
      store.approvals.filter(
        (a) => a.status === "pending" && (!agent || a.agentId === agent.id),
      ),
    [store.approvals, agent],
  );

  // Voice conversation modal
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [vmModalOpen, setVmModalOpen] = useState(false);

  // Inline agent rename state in chat header
  const [renamingAgent, setRenamingAgent] = useState(false);
  const [renameInput, setRenameInput] = useState(agent?.name ?? "");

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [listening, setListening] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const starBtnRef = useRef<HTMLButtonElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isWorking = agent?.status === "working" || agent?.status === "queued";
  const tasks = store.tasks.filter((t) => t.agentId === agent?.id && (t.status === "queued" || t.status === "running"));

  useEffect(() => {
    setBrowseProvider(isProviderId(agent?.provider) ? agent.provider : store.settings.defaultProvider);
  }, [agent?.id, agent?.provider, store.settings.defaultProvider]);

  useEffect(() => {
    setRenamingAgent(false);
    setRenameInput(agent?.name ?? "");
  }, [agent?.id, agent?.name]);

  const commitAgentRename = async () => {
    if (!agent) return;
    const clean = renameInput.trim();
    setRenamingAgent(false);
    if (!clean || clean === agent.name) {
      setRenameInput(agent.name);
      return;
    }
    await store.request({ type: "agent.update", id: agent.id, patch: { name: clean } });
    store.pushToast("success", `Renamed agent to "${clean}"`);
  };

  const agentThreads = useMemo(
    () =>
      agent
        ? store.conversations
            .filter((c) => c.agentIds.includes(agent.id))
            .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt))
        : [],
    [store.conversations, agent],
  );

  const rolloverSource = useMemo(
    () => conversation?.rolloverFromConversationId
      ? store.conversations.find((thread) => thread.id === conversation.rolloverFromConversationId)
      : undefined,
    [conversation?.rolloverFromConversationId, store.conversations],
  );

  const agentMemories = useMemo(
    () => (agent ? store.memories.filter((m) => m.agentId === agent.id) : []),
    [store.memories, agent],
  );

  const visibleMessages = useMemo(() => {
    if (!searchOpen || !searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter((m) => m.text.toLowerCase().includes(q));
  }, [messages, searchOpen, searchQuery]);

  useEffect(() => {
    if (searchTrigger && searchTrigger > 0) setSearchOpen((v) => !v);
  }, [searchTrigger]);

  useEffect(() => {
    const handler = () => inputRef.current?.focus();
    window.addEventListener("opencrew:focus-composer", handler);
    return () => window.removeEventListener("opencrew:focus-composer", handler);
  }, []);

  const { request } = store;
  useEffect(() => {
    const generation = ++historyGeneration.current;
    const conversationId = conversation?.id;
    if (!conversationId || !store.connected) { setHistory(null); return; }
    setHistory({ conversationId, messages: [], beforeId: null, omittedCount: 0, loading: true });
    void request<{ messages: Message[]; beforeId: string | null; omittedCount: number }>({ type: "conversation.history", id: conversationId })
      .then(page => {
        if (generation === historyGeneration.current) setHistory({ conversationId, messages: page.messages, beforeId: page.beforeId, omittedCount: page.omittedCount, loading: false });
      })
      .catch(error => {
        if (generation === historyGeneration.current) setHistory({ conversationId, messages: [], beforeId: null, omittedCount: 0, loading: false, error: error instanceof Error ? error.message : String(error) });
      });
    return () => { historyGeneration.current++; };
  }, [conversation?.id, store.connected, request, historyReload]);

  async function loadOlderHistory() {
    if (!history || history.loading || !history.beforeId || history.conversationId !== conversation?.id) return;
    const { conversationId, beforeId } = history;
    const generation = historyGeneration.current;
    setHistory(current => current ? { ...current, loading: true, error: undefined } : current);
    try {
      const page = await request<{ messages: Message[]; beforeId: string | null; omittedCount: number }>({ type: "conversation.history", id: conversationId, beforeId });
      if (generation !== historyGeneration.current) return;
      setHistory(current => current?.conversationId === conversationId ? { ...current, messages: [...page.messages, ...current.messages], beforeId: page.beforeId, omittedCount: current.omittedCount + page.omittedCount, loading: false } : current);
    } catch (error) {
      if (generation !== historyGeneration.current) return;
      setHistory(current => current?.conversationId === conversationId ? { ...current, loading: false, error: error instanceof Error ? error.message : String(error) } : current);
    }
  }

  useEffect(() => {
    const activeProv = modelDropdownOpen
      ? browseProvider
      : isProviderId(agent?.provider) ? agent.provider : undefined;
    if (!activeProv) {
      setLiveModels([]);
      return;
    }
    let cancelled = false;
    void request<{ models: { id: string; name: string; free?: boolean; openSource?: boolean }[] }>({
      type: "models.list",
      provider: activeProv,
    })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.models)) setLiveModels(res.models);
      })
      .catch(() => {
        if (!cancelled) setLiveModels([]);
      });
    return () => {
      cancelled = true;
    };
  }, [agent?.provider, browseProvider, modelDropdownOpen, request]);

  useEffect(() => {
    if (!inspectorOpen || !agent) return;
    void request<{ files: WorkspaceFile[] }>({ type: "workspace.files", agentId: agent.id })
      .then((res) => setWorkspaceFiles(res.files))
      .catch(() => undefined);
  }, [inspectorOpen, agent?.id, messages.length, request]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 240;
    if (nearBottom) node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.text, messages[messages.length - 1]?.steps.length]);

  const staticModels = modelsForProvider(browseProvider);
  const availableModels = useMemo(() => {
    const raw =
      liveModels.length > 0
        ? liveModels
        : staticModels.map((m) => ({ id: m.id, name: m.name, free: m.free, openSource: m.openSource }));
    return browseProvider === "opencode" ? raw.filter((model) => model.free !== false) : raw;
  }, [liveModels, staticModels, browseProvider]);

  const filteredModels = modelSearch.trim()
    ? availableModels.filter((m) => `${m.name} ${m.id}`.toLowerCase().includes(modelSearch.trim().toLowerCase()))
    : availableModels;

  const contextStats = useMemo(() => {
    const activeProvider = isProviderId(agent?.provider) ? agent.provider : store.settings.defaultProvider;
    const activeModel = isProviderId(agent?.provider) ? agent?.model ?? store.settings.defaultModel : store.settings.defaultModel;
    const limit = contextWindowForModel(activeProvider, activeModel);
    const est = (s?: string) => (s ? Math.max(1, Math.ceil(s.length / 4)) : 0);

    let baseline = agent ? est(agent.instructions) + Math.min(4_000, agent.skills.length * 160) : 0;
    if (agent && baseline > 0) baseline = Math.max(400, baseline);

    let estimated = baseline;
    let latestUsageIndex = -1;
    let latestUsageTokens = 0;

    for (let i = 0; i < messages.length; i += 1) {
      const m = messages[i]!;
      const stepTokens = m.steps.reduce((acc, s) => acc + est(s.title) + est(s.detail), 0);
      estimated += est(m.text) + Math.min(2_500, stepTokens);
      if (m.usage) {
        const reported = (m.usage.inputTokens ?? 0) + (m.usage.outputTokens ?? 0);
        if (reported > 0) {
          latestUsageIndex = i;
          latestUsageTokens = reported;
        }
      }
    }

    let delta = 0;
    if (latestUsageIndex >= 0) {
      for (let i = latestUsageIndex + 1; i < messages.length; i += 1) {
        delta += est(messages[i]!.text);
      }
    }
    const liveRun = agent
      ? store.tokenMonitor?.liveSessions.find((r) => r.agentId === agent.id)
      : undefined;
    const liveTokens = liveRun ? liveRun.inputTokens + liveRun.outputTokens : 0;

    const used = Math.max(
      messages.length > 0 ? estimated : 0,
      latestUsageIndex >= 0 ? latestUsageTokens + delta : 0,
      liveTokens,
    );
    const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    return { used, limit, pct, provider: activeProvider, model: activeModel };
  }, [agent, messages, store.tokenMonitor?.liveSessions]);

  const agentModelBreakdown = useMemo(() => {
    if (!agent) return [];
    const map = new Map<
      string,
      {
        provider: ProviderId;
        model: string;
        inputTokens: number;
        outputTokens: number;
        cachedTokens: number;
        totalTokens: number;
        turns: number;
        contextWindow: number;
      }
    >();
    const activeKey = `${agent.provider}\u0000${agent.model}`;
    map.set(activeKey, {
      provider: agent.provider,
      model: agent.model,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      turns: 0,
      contextWindow: contextWindowForModel(agent.provider, agent.model),
    });
    for (const msg of store.messages) {
      if (msg.authorId !== agent.id || msg.role !== "agent" || !msg.usage) continue;
      const prov = msg.usage.provider || agent.provider;
      const mod = msg.usage.model || agent.model;
      const key = `${prov}\u0000${mod}`;
      const row = map.get(key) ?? {
        provider: prov,
        model: mod,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
        totalTokens: 0,
        turns: 0,
        contextWindow: contextWindowForModel(prov, mod),
      };
      row.inputTokens += msg.usage.inputTokens ?? 0;
      row.outputTokens += msg.usage.outputTokens ?? 0;
      row.cachedTokens += msg.usage.cachedTokens ?? 0;
      row.totalTokens += (msg.usage.inputTokens ?? 0) + (msg.usage.outputTokens ?? 0);
      row.turns += 1;
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => {
      const aAct = a.provider === agent.provider && a.model === agent.model ? 1 : 0;
      const bAct = b.provider === agent.provider && b.model === agent.model ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      return b.totalTokens - a.totalTokens;
    });
  }, [agent, store.messages]);

  const autoOptimizeMessages = store.settings.autoOptimizeMessages !== false;
  const liveOptimization = useMemo(
    () =>
      optimizeMessageForAgent(text, {
        agentName: agent?.name,
        agentRole: agent?.role,
        enabled: autoOptimizeMessages,
      }),
    [text, agent?.name, agent?.role, autoOptimizeMessages],
  );

  if (!conversation) {
    return (
      <EmptyState
        icon={<AgentStage3D value="/avatars/atlas.png" size={140} color="#6c5ce7" />}
        title="Welcome to OpenCrew"
        body="Create your first AI teammate. Choose local models, free hosted tiers, or paid model APIs from the provider selector."
        action={<Button variant="primary" onClick={() => store.setView({ kind: "agents" })}>Create an agent</Button>}
      />
    );
  }

  const uploadFiles = async (fileList: FileList | File[]) => {
    const items = Array.from(fileList);
    if (items.length === 0) return;
    setUploading(true);
    try {
      for (const file of items) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.onerror = () => reject(new Error("Read failed"));
          reader.readAsDataURL(file);
        });
        const resp = await fetch("/api/upload", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: file.name,
            mime: file.type,
            dataBase64: base64,
            agentId: agent?.id,
          }),
        });
        if (!resp.ok) throw new Error("Upload failed");
        const saved = (await resp.json()) as { id: string; name: string; mime: string; size: number; path: string; url: string };
        const kind: Attachment["kind"] = saved.mime.startsWith("image/")
          ? "image"
          : saved.mime.startsWith("audio/")
            ? "audio"
            : saved.mime.startsWith("video/")
              ? "video"
              : "file";
        setAttachments((prev) => [
          ...prev,
          { id: saved.id, name: saved.name, kind, mime: saved.mime, size: saved.size, path: saved.path, url: saved.url },
        ]);
      }
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const send = async (overrideText?: string) => {
    const raw = (overrideText ?? text).trim();
    if (!raw && attachments.length === 0) return;
    if (store.settings.actionSounds === "subtle") playTone("subtle");
    const sentAttachments = attachments;
    const baseText =
      raw || (sentAttachments.length > 0 ? `Attached: ${sentAttachments.map((a) => a.name).join(", ")}` : "");
    setText("");
    setReplyTo(null);
    setAttachments([]);
    const sent = await store
      .request<{ conversationId?: string }>({
        type: "message.send",
        conversationId: conversation.id,
        text: baseText,
        replyTo: replyTo?.id,
        attachments: sentAttachments,
        skipOptimize: !autoOptimizeMessages,
      })
      .catch(() => undefined);
    if (sent?.conversationId && sent.conversationId !== conversation.id) {
      store.setActiveConversationId(sent.conversationId);
      store.pushToast("info", "Context was getting full, so this message started a fresh chat. The earlier transcript is still available in Threads.");
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const sendOnEnter = store.settings.sendShortcut === "enter";
    if (event.key === "Enter") {
      const mod = event.metaKey || event.ctrlKey;
      if ((sendOnEnter && !event.shiftKey && !mod) || (!sendOnEnter && mod)) {
        event.preventDefault();
        void send();
      }
    }
  };

  const onPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length > 0) {
      event.preventDefault();
      void uploadFiles(files);
    }
  };

  const toggleDictation = () => {
    if (listening) {
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const SR =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SR) {
      setVoiceModalOpen(true);
      return;
    }
    const rec = new SR();
    rec.lang = store.settings.dictationLanguage === "auto" ? navigator.language || "en-US" : store.settings.dictationLanguage;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (ev: any) => {
      const transcript = Array.from(ev.results as ArrayLike<any>)
        .map((r: any) => r[0]?.transcript ?? "")
        .join(" ");
      setText(transcript);
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      const waitMs = Math.max(500, (store.settings.voicePauseSeconds || 1.5) * 1000);
      pauseTimerRef.current = setTimeout(() => {
        if (transcript.trim()) {
          rec.stop();
          void send(transcript);
        }
      }, waitMs);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const createNewThreadForAgent = async () => {
    if (!agent) return;
    const created = await store.request<{ id: string }>({
      type: "conversation.create",
      input: { kind: "dm", title: `${agent.name} · Fresh chat · ${new Date().toLocaleDateString()}`, agentIds: [agent.id] },
    });
    if (created?.id) {
      store.setActiveConversationId(created.id);
      store.setView({ kind: "chat", conversationId: created.id });
    }
  };

  const switchModel = async (targetProvider: ProviderId, modelId: string) => {
    if (!agent) return;
    setModelDropdownOpen(false);
    setModelSearch("");
    setAddKeyOpen(false);
    await store.request({ type: "agent.update", id: agent.id, patch: { provider: targetProvider, model: modelId } });
    store.pushToast("info", `Switched ${agent.name} to ${targetProvider} · ${modelId}`);
  };

  const saveInlineProviderKey = async () => {
    const clean = inlineApiKey.trim();
    if (!clean) return;
    const desc = PROVIDERS.find((p) => p.id === browseProvider);
    await store.request({
      type: "account.upsert",
      account: {
        provider: browseProvider,
        label: `${desc?.name ?? browseProvider} Key`,
        kind: "api-key",
        apiKey: clean,
      },
    });
    setInlineApiKey("");
    setAddKeyOpen(false);
    store.pushToast("success", `Saved ${desc?.name ?? browseProvider} key.`);
  };

  const applySkillToChat = async (skill: Skill) => {
    setSkillMenuOpen(false);
    setTeachMenuOpen(false);
    setPlusMenuOpen(false);
    if (agent && !agent.skills.includes(skill.id)) {
      await store.request({ type: "agent.update", id: agent.id, patch: { skills: [...agent.skills, skill.id] } });
    }
    setText((prev) => (prev.trim() ? `${prev}\n[Use skill: ${skill.name}]` : `Use skill "${skill.name}": `));
    inputRef.current?.focus();
    store.pushToast("info", `Skill "${skill.name}" ready for ${agent?.name ?? "agent"}.`);
  };

  const launchBrowserTeaching = async () => {
    if (!agent) return;
    setTeachMenuOpen(false);
    setSkillMenuOpen(false);
    setPlusMenuOpen(false);
    store.startBrowserTeaching(agent, conversation.id);
    void store
      .request({ type: "browser.ensureAgentTab", agentId: agent.id, url: "https://example.com" })
      .catch(() => undefined);
    store.setView({ kind: "browser", agentId: agent.id });
  };

  const openTeachLocalModal = () => {
    setTeachMenuOpen(false);
    setSkillMenuOpen(false);
    setPlusMenuOpen(false);
    if (agent) {
      store.startComputerTeaching(agent, conversation.id);
      store.setView({ kind: "computer", agentId: agent.id });
      return;
    }
    setLocalSkillName("");
    setLocalSkillGoal("");
    setLocalRecordedSteps([]);
    setLocalRecording(false);
    setLocalCommandInput("");
    setLocalNoteInput("");
    setTeachLocalModalOpen(true);
  };

  const startLocalRecording = async () => {
    localBeforeFilesRef.current = new Map();
    if (agent) {
      const res = await store
        .request<{ files: WorkspaceFile[] }>({ type: "workspace.files", agentId: agent.id })
        .catch(() => ({ files: [] }));
      for (const f of res.files) {
        if (!f.dir) localBeforeFilesRef.current.set(f.path, f.size);
      }
    }
    setLocalRecording(true);
  };

  const scanLocalWorkspaceDiff = async () => {
    if (!agent) return;
    const res = await store
      .request<{ files: WorkspaceFile[] }>({ type: "workspace.files", agentId: agent.id })
      .catch(() => ({ files: [] }));
    const prev = localBeforeFilesRef.current;
    const discovered: RecordedSkillStep[] = [];
    for (const f of res.files) {
      if (f.dir) continue;
      const prevSize = prev.get(f.path);
      if (prevSize === undefined || prevSize !== f.size) {
        discovered.push({
          id: `rstep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          order: localRecordedSteps.length + discovered.length + 1,
          kind: "file",
          title: prevSize === undefined ? `Create/copy local file ${f.name}` : `Modify local file ${f.name}`,
          path: f.path,
          detail: `${formatBytes(f.size)}`,
          at: new Date().toISOString(),
        });
        prev.set(f.path, f.size);
      }
    }
    if (discovered.length > 0) {
      setLocalRecordedSteps((steps) => [...steps, ...discovered]);
      store.pushToast("info", `Captured ${discovered.length} changed local file${discovered.length === 1 ? "" : "s"}.`);
    } else {
      store.pushToast("info", "No new workspace file changes detected yet.");
    }
  };

  const stopLocalRecording = async () => {
    await scanLocalWorkspaceDiff();
    setLocalRecording(false);
  };

  const runAndRecordLocalCommand = async () => {
    const cmd = localCommandInput.trim();
    if (!cmd || !agent || localRunningCmd) return;
    setLocalRunningCmd(true);
    try {
      const res = await store.request<{ ok: boolean; exitCode: number; stdout?: string; stderr?: string }>({
        type: "vm.exec",
        agentId: agent.id,
        command: cmd,
      });
      const outSnippet = (res.stdout || res.stderr || "").trim().slice(0, 140);
      setLocalRecordedSteps((prev) => [
        ...prev,
        {
          id: `rstep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          order: prev.length + 1,
          kind: "command",
          title: `Run command: ${cmd}`,
          text: cmd,
          detail: `exit ${res.exitCode}${outSnippet ? ` · ${outSnippet}` : ""}`,
          at: new Date().toISOString(),
        },
      ]);
      setLocalCommandInput("");
      await scanLocalWorkspaceDiff();
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setLocalRunningCmd(false);
    }
  };

  const addLocalManualStep = (kind: RecordedSkillStep["kind"], titleText: string) => {
    const clean = titleText.trim();
    if (!clean) return;
    setLocalRecordedSteps((prev) => [
      ...prev,
      {
        id: `rstep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        order: prev.length + 1,
        kind,
        title: clean,
        at: new Date().toISOString(),
      },
    ]);
    setLocalNoteInput("");
  };

  const submitLocalLearnedSkill = async () => {
    if (localSaving) return;
    const finalName =
      localSkillName.trim() ||
      (localSkillGoal.trim() ? localSkillGoal.trim().split(/\s+/).slice(0, 5).join(" ") : "Local Workflow Skill");
    if (localRecordedSteps.length === 0 && !localSkillGoal.trim()) return;
    setLocalSaving(true);
    try {
      const stepsToSave: RecordedSkillStep[] =
        localRecordedSteps.length > 0
          ? localRecordedSteps
          : [
              {
                id: `rstep_${Date.now()}`,
                order: 1,
                kind: "note",
                title: localSkillGoal.trim(),
                at: new Date().toISOString(),
              },
            ];
      const skill = await store.request<Skill>({
        type: "skill.learnFromSteps",
        name: finalName,
        description: localSkillGoal.trim(),
        source: "local",
        steps: stepsToSave,
        agentId: agent?.id,
      });
      setTeachLocalModalOpen(false);
      setLocalRecording(false);
      store.pushToast("success", `Learned local skill "${skill.name}" (${stepsToSave.length} steps).`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setLocalSaving(false);
    }
  };

  const sideMessages = conversation ? sideMessagesByConv[conversation.id] ?? [] : [];

  const sendSideQuestion = async (override?: string) => {
    if (!conversation || !agent || sideLoading) return;
    const q = (override ?? sideInput).trim();
    if (!q) return;
    const convId = conversation.id;
    const userEntry: SideChatEntry = {
      id: `side_${Date.now()}_u`,
      role: "user",
      text: q,
      at: new Date().toISOString(),
    };
    const priorHistory = sideMessages.map((m) => ({ role: m.role, text: m.text }));
    setSideMessagesByConv((prev) => ({ ...prev, [convId]: [...(prev[convId] ?? []), userEntry] }));
    setSideInput("");
    setSideLoading(true);
    setTimeout(() => sideScrollRef.current?.scrollTo({ top: sideScrollRef.current.scrollHeight, behavior: "smooth" }), 40);
    try {
      const res = await store.request<{ answer: string; usage?: TurnUsage }>({
        type: "chat.sideQuestion",
        conversationId: convId,
        agentId: agent.id,
        question: q,
        history: priorHistory,
      });
      const replyEntry: SideChatEntry = {
        id: `side_${Date.now()}_a`,
        role: "agent",
        text: res.answer,
        at: new Date().toISOString(),
        usage: res.usage,
      };
      setSideMessagesByConv((prev) => ({ ...prev, [convId]: [...(prev[convId] ?? []), replyEntry] }));
      setTimeout(() => sideScrollRef.current?.scrollTo({ top: sideScrollRef.current.scrollHeight, behavior: "smooth" }), 40);
    } catch (err) {
      const errEntry: SideChatEntry = {
        id: `side_${Date.now()}_e`,
        role: "agent",
        text: `Error: ${err instanceof Error ? err.message : String(err)}`,
        at: new Date().toISOString(),
      };
      setSideMessagesByConv((prev) => ({ ...prev, [convId]: [...(prev[convId] ?? []), errEntry] }));
    } finally {
      setSideLoading(false);
    }
  };

  const handleRambleToSpec = async () => {
    const raw = text.trim();
    if (!raw || structuringSpec) return;
    setStructuringSpec(true);
    try {
      const spec = await store.request<{
        goal: string;
        deliverables: string[];
        constraints?: string[];
        guardrails?: string[];
        structuredText?: string;
        compactPrompt?: string;
      }>({
        type: "chat.rambleToSpec",
        text: raw,
        agentId: agent?.id,
      });
      const finalPrompt = spec?.structuredText ?? spec?.compactPrompt;
      if (finalPrompt) {
        setText(finalPrompt);
        store.pushToast("success", "Structured ramble into crisp Goal · Deliverables · Constraints (0 tokens).");
      }
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setStructuringSpec(false);
    }
  };

  const toggleStar = async () => {
    triggerAnimePop(starBtnRef.current);
    await store.request({
      type: "conversation.update",
      id: conversation.id,
      patch: { starred: !conversation.starred },
    });
    store.pushToast("info", !conversation.starred ? "Starred conversation" : "Removed star");
  };

  const toggleSave = async () => {
    triggerAnimePop(saveBtnRef.current);
    await store.request({
      type: "conversation.update",
      id: conversation.id,
      patch: { saved: !conversation.saved },
    });
    store.pushToast("info", !conversation.saved ? "Saved conversation separately" : "Removed from Saved");
  };

  const backdropHref = safeBackdropHref(store.settings.backdrop);
  const agentTabs = agent ? store.browserTabs.filter((t) => t.agentId === agent.id) : [];
  const browserConnected = Boolean(store.settings.autoConnectBrowser && agent?.mcpServers.includes("mcp_browser"));

  return (
    <div
      className="h-full flex min-w-0 relative"
      onClick={() => {
        setPlusMenuOpen(false);
        setSkillMenuOpen(false);
        setTeachMenuOpen(false);
        setContextPopoverOpen(false);
        setModelDropdownOpen(false);
        setThreadDropdownOpen(false);
      }}
    >
      {backdropHref && (
        <div
          className="absolute inset-0 pointer-events-none opacity-25 bg-cover bg-center"
          style={{ backgroundImage: `url("${backdropHref}")` }}
        />
      )}

      <div className={cx("flex-1 min-w-0 flex flex-col relative", store.settings.chatBackground === "subtle-grid" && "dotted-canvas")}>
        {/* Top Bar */}
        <header
          className="h-14 shrink-0 border-b bevel-panel px-4 flex items-center gap-2.5 z-20"
          onClick={(e) => e.stopPropagation()}
        >
          <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={40} color={agent?.color ?? "#7c6cff"} status={agent?.status} />

          {channelTeam ? (
            <div className="inline-flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => store.setView({ kind: "teams", teamId: channelTeam.id })}
                title="Open Team Studio"
                className="text-xs font-semibold px-2.5 py-1 rounded-xl bevel-pill text-ink-100 hover:border-[var(--color-accent)] transition-colors inline-flex items-center gap-1.5 min-w-0 max-w-[230px] overflow-hidden"
              >
                <Users size={12} className="text-[var(--color-accent-soft)] shrink-0" />
                <span className="truncate">{channelTeam.name}</span>
              </button>
              <Badge tone="blue" className="shrink-0 whitespace-nowrap">{channelAgents.length} agents</Badge>
            </div>
          ) : agent && renamingAgent ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                void commitAgentRename();
              }}
            >
              <Input
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                onBlur={() => void commitAgentRename()}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setRenamingAgent(false);
                    setRenameInput(agent.name);
                  }
                }}
                className="h-7 w-32 text-xs font-semibold uppercase tracking-wide"
                autoFocus
              />
              <button
                type="submit"
                title="Save name"
                className="h-7 w-7 rounded-lg bevel-btn flex items-center justify-center text-emerald-400"
              >
                <Check size={12} />
              </button>
            </form>
          ) : (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => agent && setRenamingAgent(true)}
                title={agent ? "Click to rename agent" : undefined}
                className="text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-xl bevel-pill text-ink-100 hover:border-[var(--color-accent)] transition-colors inline-flex items-center gap-1.5"
              >
                <span>{agent?.name ?? conversation.title}</span>
                {agent && <Pencil size={10} className="text-ink-400" />}
              </button>
            </div>
          )}

          {/* Thread switcher (for single-agent DMs; team channels show Team Studio link + roster bar) */}
          {!channelTeam && (
          <div className="relative flex items-center gap-1 min-w-0">
            <GitBranch size={12} className="text-ink-400 shrink-0" />
            <button
              onClick={() => {
                setModelDropdownOpen(false);
                setThreadDropdownOpen((v) => !v);
              }}
              className="flex items-center gap-1 text-xs text-ink-300 hover:text-ink-100 max-w-[160px] truncate"
            >
              <span className="truncate">{conversation.title}</span>
              <ChevronDown size={12} className="text-ink-400 shrink-0" />
            </button>
            {agent && (
              <button
                onClick={() => void createNewThreadForAgent()}
                className="h-5 w-5 rounded hover:bg-[var(--chip-hover)] flex items-center justify-center text-ink-400 hover:text-ink-100"
                title="Start a fresh context; this chat stays in your history"
              >
                <span className="text-xs font-semibold">+</span>
              </button>
            )}
            <MotionPopover
              open={threadDropdownOpen}
              className="absolute left-0 top-8 z-30 w-64 rounded-xl border border-[var(--line-strong)] glass-popover p-1.5 shadow-2xl"
            >
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                Threads with {agent?.name ?? "agent"}
              </div>
              {agentThreads.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    store.setActiveConversationId(t.id);
                    setThreadDropdownOpen(false);
                  }}
                  className={cx(
                    "w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left",
                    t.id === conversation.id ? "bg-[var(--chip-hover)] text-ink-100" : "text-ink-300 hover:bg-[var(--chip-bg)]",
                  )}
                >
                  <span className="flex-1 truncate">{t.title}</span>
                  {t.starred && <Star size={10} className="text-amber-400 fill-amber-400 shrink-0" />}
                  {t.saved && <Bookmark size={10} className="text-sky-400 fill-sky-400 shrink-0" />}
                  {t.rolloverFromConversationId && <span className="text-[9px] text-sky-300">fresh context</span>}
                  {t.archived && <span className="text-[9px] text-ink-500">archived</span>}
                  <span className="text-[10px] text-ink-500">{timeAgo(t.lastMessageAt ?? t.createdAt)}</span>
                </button>
              ))}
            </MotionPopover>
          </div>
          )}

          {agent && <StatusDot status={agent.status} />}

          {/* Auto-Connected Virtual Browser, Computer Use & Dedicated VM Badges */}
          {agent && (
            <button
              type="button"
              onClick={() => setVmModalOpen(true)}
              className="hidden lg:inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-medium hover:brightness-110 transition-all"
              title={`Open ${agent.name}'s dedicated Virtual Machine`}
            >
              <Server size={10} />
              <span>VM</span>
            </button>
          )}
          {agent && (
            <button
              type="button"
              data-testid="chat-computer-use-pill"
              onClick={() => store.setView({ kind: "computer", agentId: agent.id })}
              className="hidden md:inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-purple-500/15 border border-purple-400/30 text-purple-200 text-[10px] font-medium hover:brightness-110 transition-all"
              title={`Open ${agent.name}'s Live Computer Use desktop & local video learner`}
            >
              <Laptop size={10} />
              <span>Computer Use</span>
            </button>
          )}
          {browserConnected && (
            <button
              onClick={() => store.setView({ kind: "browser", agentId: agent?.id })}
              className="hidden md:inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-[var(--badge-green-bg)] border border-[var(--badge-green-border)] text-[var(--badge-green-fg)] text-[10px] font-medium hover:brightness-110 transition-all"
              title="Open this agent's isolated Virtual Browser"
            >
              <Globe size={10} />
              <span>Browser live</span>
            </button>
          )}

          {/* Right side controls: OPEN33 Model Picker + Star + Save + Pin + Stop + Inspector */}
          <div className="ml-auto flex items-center gap-1">
            {tasks.length > 0 && (
              <Badge tone="yellow">
                <Loader2 size={10} className="animate-spin" /> {tasks.length} queued
              </Badge>
            )}

            {agent && (
              <div className="relative">
                <button
                  onClick={() => {
                    setThreadDropdownOpen(false);
                    setBrowseProvider(isProviderId(agent.provider) ? agent.provider : store.settings.defaultProvider);
                    setModelDropdownOpen((v) => !v);
                  }}
                  title={
                    agent.providerMode === "pinned"
                      ? `Pinned to ${agent.provider} — click to switch`
                      : "Universal agent — switch across any model provider & model anytime"
                  }
                  className="h-7 px-2.5 rounded-full bevel-pill flex items-center gap-1.5 text-xs text-ink-100 font-medium transition-all"
                >
                  <Monitor size={12} className="text-[var(--color-accent-soft)]" />
                  {agent.providerMode !== "pinned" && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/18 text-emerald-300 font-semibold">
                      Any
                    </span>
                  )}
                  <span className="max-w-[135px] truncate">{agent.model}</span>
                  <ChevronDown size={11} className="text-ink-400" />
                </button>

                {/* OPEN33.jpg Attached Left Provider-Switcher + Provider-Scoped Free/GLM Model Panel */}
                <MotionPopover
                  open={modelDropdownOpen}
                  className="absolute right-0 top-9 z-40 rounded-2xl border border-[var(--line-strong)] glass-popover shadow-2xl flex overflow-hidden w-[472px] max-w-[92vw]"
                >
                  {/* Left Attached Side Panel: Model Providers */}
                  <div className="w-44 shrink-0 border-r border-[var(--line-subtle)] bg-ink-950/55 p-2 flex flex-col justify-between">
                    <div className="space-y-0.5">
                      <div className="px-2 py-1 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                          Providers
                        </span>
                        <span className="text-[9.5px] text-emerald-300 font-medium whitespace-nowrap">Switch any</span>
                      </div>
                      {SWITCHER_PROVIDERS.map((pid) => {
                        const info = PROVIDERS.find((p) => p.id === pid);
                        const status = store.server?.providers.find((p) => p.provider === pid);
                        const selected = browseProvider === pid;
                        const activeAgentProv = agent.provider === pid;
                        return (
                          <button
                            key={pid}
                            onClick={() => {
                              setBrowseProvider(pid);
                              setModelSearch("");
                              setAddKeyOpen(false);
                            }}
                            className={cx(
                              "w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl text-xs transition-all text-left",
                              selected
                                ? "bg-[var(--color-accent)]/20 text-ink-100 border border-[var(--color-accent)]/40 font-medium"
                                : "text-ink-300 hover:bg-[var(--chip-hover)] border border-transparent",
                            )}
                          >
                            <span className="truncate">{info?.name ?? pid}</span>
                            <span className="flex items-center gap-1 shrink-0">
                              {activeAgentProv && <Check size={11} className="text-[var(--color-accent-soft)]" />}
                              {status?.installed && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-2 mt-2 border-t border-[var(--line-subtle)] space-y-1">
                      <button
                        onClick={() => setAddKeyOpen((v) => !v)}
                        className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-ink-200 hover:bg-[var(--chip-hover)]"
                      >
                        <KeyRound size={11} className="text-[var(--color-accent-soft)]" />
                        <span>Add provider key</span>
                      </button>
                      <button
                        onClick={() => {
                          setModelDropdownOpen(false);
                          store.setView({ kind: "settings", scope: "server", tab: "providers" });
                        }}
                        className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)]"
                      >
                        <Plus size={11} />
                        <span>Manage all providers</span>
                      </button>
                    </div>
                  </div>

                  {/* Right Pane: Models strictly scoped to browseProvider */}
                  <div className="flex-1 min-w-0 p-2 flex flex-col max-h-[360px]">
                    <div className="px-2 py-1 flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                        {PROVIDERS.find((p) => p.id === browseProvider)?.name ?? browseProvider} models ({availableModels.length})
                      </span>
                      {browseProvider === "openrouter" && <Badge tone="green">Free + paid</Badge>}
                      {browseProvider === "opencode" && <Badge tone="green">Free models</Badge>}
                    </div>

                    {addKeyOpen ? (
                      <div className="p-2 space-y-2">
                        <div className="text-xs text-ink-300">
                          Add key for <span className="font-semibold text-ink-100">{PROVIDERS.find((p) => p.id === browseProvider)?.name}</span>
                        </div>
                        <Input
                          type="password"
                          value={inlineApiKey}
                          onChange={(e) => setInlineApiKey(e.target.value)}
                          placeholder="Paste API key…"
                          className="h-8 text-xs"
                          autoFocus
                        />
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setAddKeyOpen(false)}>Cancel</Button>
                          <Button size="sm" variant="primary" onClick={() => void saveInlineProviderKey()} disabled={!inlineApiKey.trim()}>
                            Save
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="px-1.5 pb-1.5">
                          <Input
                            value={modelSearch}
                            onChange={(e) => setModelSearch(e.target.value)}
                            placeholder={`Filter ${browseProvider} models…`}
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="overflow-y-auto space-y-0.5 pr-0.5 flex-1">
                          {filteredModels.map((m) => {
                            const activeModel = agent.provider === browseProvider && agent.model === m.id;
                            const isGlm = /glm/i.test(`${m.id} ${m.name}`);
                            return (
                              <button
                                key={m.id}
                                onClick={() => void switchModel(browseProvider, m.id)}
                                className={cx(
                                  "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-left transition-colors",
                                  activeModel
                                    ? "bg-[var(--color-accent)]/20 text-ink-100 border border-[var(--color-accent)]/35"
                                    : "text-ink-300 hover:bg-[var(--chip-hover)] border border-transparent",
                                )}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="truncate font-medium text-ink-100">{m.name}</div>
                                  <div className="truncate text-[10px] font-mono text-ink-500">{m.id}</div>
                                </div>
                                <span className="flex items-center gap-1 shrink-0">
                                  <span className="text-[10px] font-mono text-ink-400 px-1.5 py-0.5 rounded bg-ink-900/80 border border-[var(--line-subtle)]">
                                    {formatCompactTokens(contextWindowForModel(browseProvider, m.id))}
                                  </span>
                                  {isGlm && <Badge tone="purple">GLM</Badge>}
                                  {m.openSource && <Badge tone="blue">OSS</Badge>}
                                  {m.free && <Badge tone="green">free</Badge>}
                                </span>
                              </button>
                            );
                          })}
                          {filteredModels.length === 0 && (
                            <div className="py-8 text-center text-xs text-ink-500">No matching models.</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </MotionPopover>
              </div>
            )}

            {isWorking && agent && (
              <Button size="sm" variant="danger" onClick={() => void store.request({ type: "agent.stop", id: agent.id })}>
                <Square size={11} /> Stop
              </Button>
            )}

            <IconButton
              ref={starBtnRef as any}
              label={conversation.starred ? "Unstar conversation" : "Star conversation"}
              active={Boolean(conversation.starred)}
              onClick={() => void toggleStar()}
            >
              <Star size={14} className={conversation.starred ? "text-amber-400 fill-amber-400" : ""} />
            </IconButton>

            <IconButton
              ref={saveBtnRef as any}
              label={conversation.saved ? "Remove from Saved" : "Save conversation separately"}
              active={Boolean(conversation.saved)}
              onClick={() => void toggleSave()}
            >
              <Bookmark size={14} className={conversation.saved ? "text-sky-400 fill-sky-400" : ""} />
            </IconButton>

            <IconButton label="Search in chat" onClick={() => setSearchOpen((v) => !v)} active={searchOpen}>
              <Search size={14} />
            </IconButton>

            {agent && (
              <IconButton
                label={sideChatOpen ? "Close Side Chat" : "Open Side Chat (isolated Q&A)"}
                onClick={() => {
                  setSideChatOpen((v) => !v);
                  setTimeout(() => sideInputRef.current?.focus(), 60);
                }}
                active={sideChatOpen}
              >
                <MessageSquare size={14} />
              </IconButton>
            )}

            <IconButton
              label={conversation.pinned ? "Unpin chat" : "Pin chat"}
              active={conversation.pinned}
              onClick={() => void store.request({ type: "conversation.update", id: conversation.id, patch: { pinned: !conversation.pinned } })}
            >
              <Pin size={14} />
            </IconButton>

            <IconButton label="Workspace & agent details" active={inspectorOpen} onClick={() => setInspectorOpen((v) => !v)}>
              <PanelRight size={15} />
            </IconButton>
          </div>
        </header>

        {agent && !isProviderId(agent.provider) && (
          <div className="px-4 py-2 border-b border-amber-400/20 bg-amber-500/10 text-xs text-amber-200 flex items-center justify-between gap-3">
            <span>Saved provider “{String(agent.provider)}” is no longer supported. Your saved agent and chat data are unchanged; choose a provider to continue.</span>
            <button type="button" className="shrink-0 underline" onClick={() => {
              setBrowseProvider(store.settings.defaultProvider);
              setModelDropdownOpen(true);
            }}>Choose provider</button>
          </div>
        )}

        {channelTeam && channelAgents.length > 0 && (
          <div className="px-4 py-2 border-b border-[var(--line-subtle)] bg-[var(--panel-surface)]/45 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-ink-400 mr-1">
              Team roster ({channelAgents.length}):
            </span>
            {channelAgents.map((ag) => (
              <button
                key={ag.id}
                type="button"
                onClick={() => {
                  setText((prev) => (prev.trim() ? `${prev} @${ag.name} ` : `@${ag.name} `));
                  inputRef.current?.focus();
                }}
                title={`Mention @${ag.name} (${ag.role})`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-[11px] text-ink-200 hover:text-ink-100 hover:border-[var(--color-accent)]/50 transition-colors"
              >
                <Avatar value={ag.avatar} size={15} color={ag.color} status={ag.status} interactive={false} />
                <span>{ag.name}</span>
              </button>
            ))}
          </div>
        )}

        {searchOpen && (
          <div className="px-5 py-2 border-b border-[var(--line-subtle)] bg-ink-900/90 flex items-center gap-2">
            <Search size={13} className="text-ink-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter messages in this chat…"
              className="h-7 text-xs flex-1"
              autoFocus
            />
            <button onClick={() => { setSearchOpen(false); setSearchQuery(""); }} className="text-ink-400 hover:text-ink-100">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Main Chat Body + Embedded Side Chat Split */}
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 flex flex-col">
        {/* Messages stream */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-5 py-6 space-y-5">
            <div className="text-center text-[11px] text-ink-500" role="status">
              {history?.conversationId === conversation.id && history.loading && "Loading saved history…"}
              {history?.conversationId === conversation.id && history.error && <span className="text-red-400">History could not be loaded: {history.error} <button className="underline" onClick={() => setHistoryReload(n => n + 1)}>Reload history</button> </span>}
              {history?.conversationId === conversation.id && history.beforeId && !history.loading && <button className="text-ink-200 underline" onClick={() => void loadOlderHistory()}>Load older messages</button>}
              {history?.conversationId === conversation.id && !history.beforeId && !history.loading && !history.error && history.omittedCount === 0 && "All currently saved messages loaded. Previously deleted messages cannot be recovered here."}
              {history?.conversationId === conversation.id && history.omittedCount > 0 && <span className="text-amber-400"> {history.omittedCount} saved message{history.omittedCount === 1 ? " was" : "s were"} skipped by the history loader because of size; {history.omittedCount === 1 ? "it remains" : "they remain"} stored but may not appear here. Earlier messages can still be loaded.</span>}
              {searchOpen && " Search covers loaded messages only."}
            </div>
            {rolloverSource && (
              <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2.5 text-xs text-sky-100 flex flex-wrap items-center justify-between gap-2" role="status">
                <span>This chat was started automatically to keep context fresh. The earlier transcript remains saved and can still be opened.</span>
                <button
                  type="button"
                  className="underline underline-offset-2 hover:text-white"
                  onClick={() => store.setActiveConversationId(rolloverSource.id)}
                >
                  Open “{rolloverSource.title}”
                </button>
              </div>
            )}
            {visibleMessages.length === 0 ? (
              <MotionFade className="text-center py-10">
                <div data-agent-track="1" className="py-2">
                  <div className="flex justify-center">
                    <AgentStage3D
                      value={agent?.avatar ?? "/avatars/atlas.png"}
                      size={188}
                      color={agent?.color}
                      status={agent?.status}
                    />
                  </div>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                    {channelTeam ? channelTeam.name : (agent?.name ?? conversation.title)}
                  </h2>
                <p className="text-sm text-ink-400 mt-1 max-w-md mx-auto">
                  {channelTeam
                    ? `${channelAgents.length} specialized agents collaborating in this team channel — @mention any teammate or message the whole crew.`
                    : `${agent?.role ?? "AI teammate"} · Works with any model provider, with persistent memory, Virtual Browser & Composio apps.`}
                </p>
                {agent && (
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5 max-w-xl mx-auto">
                    <Badge tone="green">
                      {agent.providerMode === "pinned" ? `Pinned · ${agent.provider}` : "Universal · Works with any provider"}
                    </Badge>
                    {agent.skills
                      .map((sid) => store.skills.find((s) => s.id === sid))
                      .filter((s): s is Skill => Boolean(s))
                      .map((sk) => (
                        <Badge key={sk.id} tone="purple">
                          {sk.name}
                        </Badge>
                      ))}
                  </div>
                )}
                {agentMemories.length > 0 && (
                  <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--badge-purple-bg)] border border-[var(--badge-purple-border)] text-[var(--badge-purple-fg)] text-xs">
                    <Brain size={12} /> {agentMemories.length} remembered context {agentMemories.length === 1 ? "item" : "items"} active
                  </div>
                )}
                <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-xl mx-auto">
                  {(agent
                    ? agent.specializedTasks && agent.specializedTasks.length > 0
                      ? agent.specializedTasks
                      : defaultSpecializedTasksForRole(agent.role, agent.skills)
                    : [
                        "What do you remember from our last chat?",
                        "Open a website in Virtual Browser",
                        "Create a plan for my project",
                      ]
                  ).map((taskLabel) => (
                    <button
                      key={taskLabel}
                      onClick={() =>
                        setText(
                          agent
                            ? `Run specialized task "${taskLabel}" for this workspace.`
                            : taskLabel,
                        )
                      }
                      className="px-3.5 h-8 rounded-full border border-[var(--line-strong)] bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] text-xs text-ink-200 hover:text-ink-100 transition-all inline-flex items-center gap-1.5"
                    >
                      <Zap size={11} className="text-amber-400" />
                      <span>{taskLabel}</span>
                    </button>
                  ))}
                </div>
                </div>
              </MotionFade>
            ) : (
              <>
                <div className="text-center text-[11px] text-ink-500">
                  New chat started {clock(conversation.createdAt)}
                </div>
                {visibleMessages.map((message, idx) => {
                  const prev = visibleMessages[idx - 1];
                  const showTimeDivider =
                    idx > 0 && Date.parse(message.createdAt) - Date.parse(prev!.createdAt) > 30 * 60_000;
                  return (
                    <div key={message.id} className="space-y-4">
                      {showTimeDivider && (
                        <div className="text-center text-[11px] text-ink-500 pt-2">
                          {clock(message.createdAt)}
                        </div>
                      )}
                      <MessageBlock
                        message={message}
                        agent={agent}
                        onReply={() => setReplyTo(message)}
                        onReact={(emoji) => void store.request({ type: "message.react", messageId: message.id, emoji, memberId: "me" })}
                        onKeepWorking={() => void store.request({ type: "keep-working", messageId: message.id })}
                      />
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Composer */}
        <div className="shrink-0 px-5 pb-4 pt-2 relative" onClick={(e) => e.stopPropagation()}>
          <div className="max-w-3xl mx-auto relative">
            {pendingAgentApprovals.length > 0 && (
              <div className="mb-2.5 space-y-1.5">
                {pendingAgentApprovals.slice(0, 2).map((appr) => (
                  <div
                    key={appr.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                        <AlertCircle size={13} />
                        <span>Approval Gate ({appr.category}): {appr.title}</span>
                      </div>
                      <p className="text-[11px] text-ink-300 truncate mt-0.5">{appr.payloadPreview}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button size="sm" variant="ghost" onClick={() => store.setView({ kind: "command-center" })}>
                        Inspect
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void store.request({ type: "approval.resolve", id: appr.id, decision: "rejected" })}
                      >
                        Reject
                      </Button>
                      {appr.source !== "acp-permission" && <Button
                        size="sm"
                        variant="primary"
                        onClick={() => void store.request({ type: "approval.resolve", id: appr.id, decision: "approved" })}
                      >
                        Approve
                      </Button>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {replyTo && (
              <div className="mb-2 flex items-center gap-2 text-xs text-ink-400 bg-ink-850 border border-[var(--line-subtle)] rounded-xl px-3 py-2">
                <CornerDownRight size={12} />
                <span className="truncate">Replying to {replyTo.authorName}: {replyTo.text.slice(0, 80)}</span>
                <button className="ml-auto text-ink-400 hover:text-ink-100" onClick={() => setReplyTo(null)}>
                  <X size={12} />
                </button>
              </div>
            )}

            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {attachments.map((att) => {
                  const attachmentHref = safeHref(att.url);
                  return (
                    <div key={att.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-ink-800 border border-[var(--line-strong)] text-xs">
                      {att.kind === "image" && attachmentHref && (
                        <img src={attachmentHref} alt={att.name} className="h-7 w-7 rounded object-cover" />
                      )}
                      <span className="max-w-[140px] truncate">{att.name}</span>
                      <button onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))} className="text-ink-400 hover:text-ink-100">
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* MAIN CHAT PANEL.jpg Composer "+" Action Menu */}
            <MotionPopover
              open={plusMenuOpen}
              className="absolute left-0 bottom-14 z-40 w-60 rounded-2xl border border-[var(--line-strong)] glass-popover p-1.5 shadow-2xl"
            >
              <div className="space-y-0.5">
                <ComposerMenuRow
                  icon={<SubSectionIcon name="attach" size="xs" />}
                  label="Attach files"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSkillMenuOpen(false);
                    setTeachMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                />
                <div className="relative">
                  <ComposerMenuRow
                    icon={<SubSectionIcon name="skills-mcp" size="xs" />}
                    label="Use a skill"
                    trailing={<ChevronRight size={13} className="text-ink-400" />}
                    onClick={() => {
                      setTeachMenuOpen(false);
                      setSkillMenuOpen((v) => !v);
                    }}
                  />
                  {skillMenuOpen && (
                    <div className="absolute left-[236px] -top-1 w-64 rounded-2xl border border-[var(--line-strong)] glass-popover p-1.5 shadow-2xl max-h-64 overflow-y-auto">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                        Available skills ({store.skills.length})
                      </div>
                      {store.skills.map((sk) => (
                        <button
                          key={sk.id}
                          onClick={() => void applySkillToChat(sk)}
                          className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[var(--chip-hover)] text-xs"
                        >
                          <div className="font-medium text-ink-100 truncate">{sk.name}</div>
                          <div className="text-[10px] text-ink-400 truncate">{sk.description}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="relative">
                  <ComposerMenuRow
                    icon={<SubSectionIcon name="teach" size="xs" />}
                    label="Teach a skill"
                    trailing={<ChevronRight size={13} className="text-ink-400" />}
                    onClick={() => {
                      setSkillMenuOpen(false);
                      setTeachMenuOpen((v) => !v);
                    }}
                  />
                  {teachMenuOpen && (
                    <div
                      data-testid="teach-skill-submenu"
                      className="absolute left-[236px] -top-6 w-72 rounded-2xl border border-[var(--line-strong)] glass-popover p-1.5 shadow-2xl"
                    >
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                        Choose how to teach {agent?.name ?? "agent"}
                      </div>
                      <button
                        type="button"
                        data-testid="teach-skill-locally-btn"
                        onClick={openTeachLocalModal}
                        className="w-full text-left px-2.5 py-2.5 rounded-xl hover:bg-[var(--chip-hover)] text-xs flex items-start gap-2.5 transition-colors"
                      >
                        <Laptop size={15} className="text-amber-300 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-medium text-ink-100">Teach a skill locally</div>
                          <div className="text-[10.5px] text-ink-400 leading-snug mt-0.5">
                            Open {agent?.name ?? "agent"} live Computer Use desktop, course videos &amp; local files.
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        data-testid="teach-skill-browser-btn"
                        onClick={() => void launchBrowserTeaching()}
                        disabled={!agent}
                        className="w-full text-left px-2.5 py-2.5 rounded-xl hover:bg-[var(--chip-hover)] text-xs flex items-start gap-2.5 transition-colors disabled:opacity-45"
                      >
                        <Globe size={15} className="text-sky-300 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-medium text-ink-100">Teach a skill from using browser</div>
                          <div className="text-[10.5px] text-ink-400 leading-snug mt-0.5">
                            Demonstrate steps in Virtual Browser — {agent?.name ?? "agent"} records &amp; learns them.
                          </div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
                <ComposerMenuRow
                  icon={<SubSectionIcon name="side-question" size="xs" />}
                  label={sideChatOpen ? "Side question (open)" : "Side question"}
                  onClick={() => {
                    setSideChatOpen(true);
                    setPlusMenuOpen(false);
                    setSkillMenuOpen(false);
                    setTeachMenuOpen(false);
                    setTimeout(() => sideInputRef.current?.focus(), 60);
                  }}
                />
                <ComposerMenuRow
                  icon={<SubSectionIcon name="voice" size="xs" />}
                  label="Voice"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSkillMenuOpen(false);
                    setTeachMenuOpen(false);
                    setVoiceModalOpen(true);
                  }}
                />
                <ComposerMenuRow
                  icon={<Users size={14} className="text-sky-300" />}
                  label="Handoff (/handoff @Bot)"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSkillMenuOpen(false);
                    setTeachMenuOpen(false);
                    const other = store.agents.find((a) => a.id !== agent?.id);
                    setText(`/handoff @${other?.name ?? "Agent"} `);
                    setTimeout(() => inputRef.current?.focus(), 40);
                  }}
                />
                <div className="my-1 border-t border-[var(--line-subtle)]" />
                <ComposerMenuRow
                  icon={<SubSectionIcon name="new-chat" size="xs" />}
                  label="New chat"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSkillMenuOpen(false);
                    setTeachMenuOpen(false);
                    void createNewThreadForAgent();
                  }}
                />
              </div>
            </MotionPopover>

            <div className="rounded-3xl bevel-card focus-within:border-[var(--color-accent)] focus-within:ring-2 focus-within:ring-[var(--color-accent)]/25 transition-all px-3 py-2 flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                onClick={() => {
                  setContextPopoverOpen(false);
                  setPlusMenuOpen((v) => !v);
                }}
                disabled={uploading}
                aria-label="Open composer actions"
                className={cx(
                  "h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition-all",
                  plusMenuOpen
                    ? "btn-primary-sheen text-white rotate-45"
                    : "bevel-btn text-ink-200 hover:text-ink-100",
                )}
              >
                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={17} />}
              </button>

              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                rows={1}
                placeholder={
                  isWorking
                    ? `${agent?.name ?? "Agent"} is working — message will queue`
                    : `Message ${agent?.name ?? conversation.title}`
                }
                className="flex-1 bg-transparent resize-none max-h-40 py-1.5 text-[14.5px] text-ink-100 placeholder:text-ink-400 focus:outline-none"
              />

              {/* CHAT VIEW.jpg Per-Agent / Per-Model Circular Context Ring + Token Gauge Popover */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  data-testid="context-ring-button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSkillMenuOpen(false);
                    setTeachMenuOpen(false);
                    setContextPopoverOpen((v) => !v);
                  }}
                  aria-label={`Context usage ${contextStats.pct}% full`}
                  title={`${contextStats.pct}% context used (${formatCompactTokens(contextStats.used)} / ${formatCompactTokens(contextStats.limit)} tokens)`}
                  className={cx(
                    "h-8 w-8 rounded-full bevel-btn flex items-center justify-center relative transition-all",
                    contextPopoverOpen && "ring-2 ring-[var(--color-accent)]/50",
                  )}
                >
                  <svg viewBox="0 0 28 28" className="h-6 w-6 -rotate-90" aria-hidden="true">
                    <circle
                      cx="14"
                      cy="14"
                      r="10"
                      fill="none"
                      stroke="rgba(255,255,255,0.14)"
                      strokeWidth="2.5"
                    />
                    <circle
                      cx="14"
                      cy="14"
                      r="10"
                      fill="none"
                      stroke={
                        contextStats.pct >= 80
                          ? "#f43f5e"
                          : contextStats.pct >= 60
                            ? "#f59e0b"
                            : "var(--color-accent)"
                      }
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 10}
                      strokeDashoffset={
                        2 * Math.PI * 10 * (1 - Math.min(100, Math.max(0, contextStats.pct)) / 100)
                      }
                    />
                  </svg>
                </button>

                <MotionPopover
                  open={contextPopoverOpen}
                  data-testid="context-popover"
                  className="absolute right-0 bottom-11 z-40 w-[336px] max-w-[90vw] rounded-2xl border border-[var(--line-strong)] glass-popover p-4 shadow-2xl space-y-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink-100">Context</span>
                    <span className="font-mono text-ink-300">{contextStats.pct}% full</span>
                  </div>

                  <div className="relative h-2 rounded-full bg-white/10">
                    <div
                      className={cx(
                        "h-full rounded-full transition-all",
                        contextStats.pct >= 80
                          ? "bg-rose-500"
                          : contextStats.pct >= 60
                            ? "bg-amber-400"
                            : "bg-[var(--color-accent)]",
                      )}
                      style={{
                        width: `${Math.max(contextStats.used > 0 ? 3 : 0, Math.min(100, contextStats.pct))}%`,
                      }}
                    />
                    <div
                      className="absolute -top-0.5 -bottom-0.5 w-[2px] bg-white/80 rounded-full"
                      style={{ left: "80%" }}
                      title="Caution threshold at 80%; start a fresh chat before reaching the limit"
                    />
                  </div>

                  <div className="space-y-0.5">
                    <div className="text-xs font-medium text-ink-200 tabular-nums">
                      {formatCompactTokens(contextStats.used)} of {formatCompactTokens(contextStats.limit)} tokens
                      <span className="text-[10px] text-ink-400 ml-1.5">
                        ({contextStats.used.toLocaleString()} / {contextStats.limit.toLocaleString()})
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-400">
                      Start a fresh chat before the context fills. This chat remains in your thread history; agent memories and recent earlier chats stay available.
                    </div>
                  </div>

                  {agent && agentModelBreakdown.length > 0 && (
                    <div className="pt-2 border-t border-[var(--line-subtle)] space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                        <span>{agent.name} · Tokens per Model</span>
                        <span>Limit</span>
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                        {agentModelBreakdown.map((row) => {
                          const isCurrent = row.provider === agent.provider && row.model === agent.model;
                          return (
                            <div
                              key={`${row.provider}:${row.model}`}
                              className={cx(
                                "flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px]",
                                isCurrent
                                  ? "bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/35"
                                  : "bg-[var(--chip-bg)] border border-transparent",
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="font-mono text-ink-100 truncate flex items-center gap-1.5">
                                  {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />}
                                  <span className="truncate">{row.model}</span>
                                </div>
                                <div className="text-[10px] text-ink-400 tabular-nums">
                                  {row.totalTokens > 0
                                    ? `${row.totalTokens.toLocaleString()} tokens (${row.turns} turn${row.turns === 1 ? "" : "s"})`
                                    : `${row.provider} · 0 logged turns`}
                                </div>
                              </div>
                              <span className="text-[10px] font-mono text-ink-300 shrink-0">
                                {formatCompactTokens(row.contextWindow)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--line-subtle)] flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-400" title="Starting a new chat preserves this conversation and its messages.">
                      {contextStats.pct >= 70 ? "Fresh chat recommended" : "Start a fresh context anytime"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setContextPopoverOpen(false);
                        void createNewThreadForAgent();
                      }}
                      className="text-xs font-medium text-ink-100 hover:text-[var(--color-accent-soft)] transition-colors"
                    >
                      Start fresh chat
                    </button>
                  </div>
                </MotionPopover>
              </div>

              {/* Pre-send Prompt Clarification & Token Optimization Indicator / Toggle */}
              <div className="flex items-center gap-1 shrink-0">
                {autoOptimizeMessages && liveOptimization.applied && liveOptimization.savedTokens > 0 && (
                  <button
                    type="button"
                    data-testid="chat-optimize-preview-pill"
                    onClick={() => setText(liveOptimization.optimizedText)}
                    title={`Click to preview token-optimized prompt (${liveOptimization.rawTokens} → ${liveOptimization.optimizedTokens} tok, -${liveOptimization.savingsPct}%):\n${liveOptimization.optimizedText}`}
                    className="h-7 px-2 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10.5px] font-medium inline-flex items-center gap-1 hover:bg-emerald-500/25 transition-colors"
                  >
                    <Zap size={10} />
                    <span className="tabular-nums">
                      -{liveOptimization.savingsPct}% ({liveOptimization.rawTokens}→{liveOptimization.optimizedTokens})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="chat-auto-optimize-toggle"
                  onClick={() =>
                    void store.request({
                      type: "settings.update",
                      patch: { autoOptimizeMessages: !autoOptimizeMessages },
                    })
                  }
                  aria-label={autoOptimizeMessages ? "Duplicate prompt reduction ON" : "Duplicate prompt reduction OFF"}
                  title={
                    autoOptimizeMessages
                      ? "Duplicate prompt reduction ON: no prompt paraphrasing; an identical current request may be omitted from conversation history. Security screening still applies. Click to turn off."
                      : "Duplicate prompt reduction OFF: no prompt paraphrasing; recent history is included. Security screening still applies. Click to turn on."
                  }
                  className={cx(
                    "h-8 px-2 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 transition-all",
                    autoOptimizeMessages
                      ? "bg-emerald-500/14 border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/22"
                      : "bevel-btn border-transparent text-ink-400 hover:text-ink-200",
                  )}
                >
                  <Zap size={12} />
                  <span className="hidden sm:inline">{autoOptimizeMessages ? "Efficient" : "Full"}</span>
                </button>
                {text.trim().length >= 16 && (
                  <button
                    type="button"
                    data-testid="chat-ramble-to-spec-btn"
                    onClick={() => void handleRambleToSpec()}
                    disabled={structuringSpec}
                    title="Restructure messy ramble into crisp Goal / Deliverables / Guardrails locally (0 tokens)"
                    className="h-8 px-2.5 rounded-full bevel-btn text-violet-200 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 transition-all"
                  >
                    <Wand2 size={12} />
                    <span className="hidden sm:inline">{structuringSpec ? "..." : "Spec"}</span>
                  </button>
                )}
              </div>

              <button
                onClick={toggleDictation}
                aria-label="Voice dictation"
                className={cx(
                  "h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition-colors",
                  listening ? "bg-rose-500/20 text-rose-300 border border-rose-400/40" : "bevel-btn text-ink-300 hover:text-ink-100",
                )}
                title="Voice dictation"
              >
                {listening ? <MicOff size={15} /> : <Mic size={15} />}
              </button>

              <button
                onClick={() => {
                  if (text.trim() || attachments.length > 0) void send();
                  else setVoiceModalOpen(true);
                }}
                aria-label={text.trim() || attachments.length > 0 ? "Send message" : "Start voice conversation"}
                title={text.trim() || attachments.length > 0 ? "Send message" : "Start voice conversation"}
                className={cx(
                  "h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition-all",
                  text.trim() || attachments.length > 0
                    ? "btn-primary-sheen text-white"
                    : "bevel-btn text-ink-100",
                )}
              >
                {text.trim() || attachments.length > 0 ? <ArrowUp size={15} /> : <AudioLines size={15} />}
              </button>
            </div>
          </div>
        </div>
          </div>

          {/* Embedded Side Chat inside Main Chat Panel (MAIN CHAT PANEL.jpg) */}
          {sideChatOpen && agent && (
            <aside
              data-testid="side-chat-panel"
              onClick={(e) => e.stopPropagation()}
              className="w-80 lg:w-96 shrink-0 border-l border-[var(--line-subtle)] bevel-panel flex flex-col min-h-0"
            >
              <div className="h-11 shrink-0 px-3.5 border-b border-[var(--line-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SubSectionIcon name="side-question" size="xs" />
                  <span className="text-xs font-semibold text-ink-100 truncate">Side chat</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 shrink-0">
                    Isolated
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {sideMessages.length > 0 && (
                    <button
                      type="button"
                      title="Clear side chat"
                      onClick={() =>
                        setSideMessagesByConv((prev) => ({ ...prev, [conversation.id]: [] }))
                      }
                      className="h-6 w-6 rounded-lg text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)] flex items-center justify-center"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Close side chat"
                    onClick={() => setSideChatOpen(false)}
                    className="h-6 w-6 rounded-lg text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)] flex items-center justify-center"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              <div ref={sideScrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
                {sideMessages.length === 0 ? (
                  <div className="py-8 px-2 text-center space-y-2">
                    <div className="inline-flex h-10 w-10 rounded-2xl bg-cyan-500/15 border border-cyan-400/25 items-center justify-center mx-auto">
                      <HelpCircle size={18} className="text-cyan-300" />
                    </div>
                    <div className="text-xs font-semibold text-ink-100">
                      Side question with {agent.name}
                    </div>
                    <p className="text-[11px] text-ink-400 leading-relaxed">
                      Ask quick follow-ups, double-check details, or explore tangents alongside the main thread without adding tokens to main context.
                    </p>
                  </div>
                ) : (
                  sideMessages.map((sm) => (
                    <div
                      key={sm.id}
                      className={cx(
                        "rounded-xl p-2.5 text-xs space-y-1.5",
                        sm.role === "user"
                          ? "bg-[var(--color-accent)]/18 border border-[var(--color-accent)]/30 ml-5"
                          : "bg-[var(--chip-bg)] border border-[var(--line-subtle)] mr-3",
                      )}
                    >
                      <div className="flex items-center justify-between text-[10px] text-ink-400">
                        <span className="font-semibold text-ink-200">
                          {sm.role === "user" ? "You" : agent.name}
                        </span>
                        <span>{clock(sm.at)}</span>
                      </div>
                      <div className="text-ink-100 leading-relaxed">
                        {sm.role === "agent" ? <Markdown text={sm.text} /> : sm.text}
                      </div>
                      {sm.role === "agent" && (
                        <div className="flex items-center gap-2 pt-1 border-t border-[var(--line-subtle)] text-[10px]">
                          <button
                            type="button"
                            onClick={() => {
                              setText((prev) => (prev.trim() ? `${prev}\n${sm.text}` : sm.text));
                              inputRef.current?.focus();
                            }}
                            className="text-[var(--color-accent-soft)] hover:underline"
                          >
                            Insert to main
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void store.request({
                                type: "memory.upsert",
                                entry: {
                                  agentId: agent.id,
                                  topic: "Side Chat Note",
                                  summary: sm.text.slice(0, 500),
                                  sourceConversationId: conversation.id,
                                },
                              });
                              store.pushToast("success", "Saved side-chat note to memory.");
                            }}
                            className="text-ink-400 hover:text-ink-200"
                          >
                            Save to memory
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
                {sideLoading && (
                  <div className="flex items-center gap-2 text-xs text-ink-400 px-2">
                    <Loader2 size={12} className="animate-spin text-cyan-300" />
                    <span>{agent.name} is thinking…</span>
                  </div>
                )}
              </div>

              <div className="p-2.5 border-t border-[var(--line-subtle)]">
                <div className="rounded-2xl bg-ink-950/65 border border-[var(--line-subtle)] focus-within:border-cyan-400/50 px-2.5 py-1.5 flex items-end gap-1.5">
                  <textarea
                    ref={sideInputRef}
                    value={sideInput}
                    onChange={(e) => setSideInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void sendSideQuestion();
                      }
                    }}
                    rows={1}
                    placeholder={`Ask ${agent.name} a side question…`}
                    className="flex-1 bg-transparent resize-none max-h-24 py-1 text-xs text-ink-100 placeholder:text-ink-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sideLoading || !sideInput.trim()}
                    onClick={() => void sendSideQuestion()}
                    aria-label="Send side question"
                    className="h-7 w-7 shrink-0 rounded-full btn-primary-sheen text-white flex items-center justify-center disabled:opacity-40"
                  >
                    <ArrowUp size={13} />
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Right Workspace & Agent Details Inspector */}
      {inspectorOpen && agent && (
        <aside
          className="w-72 shrink-0 border-l bevel-panel flex flex-col overflow-y-auto p-4 space-y-5 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-400">Inspector</span>
            <button onClick={() => setInspectorOpen(false)} className="text-ink-400 hover:text-ink-100"><X size={14} /></button>
          </div>

          <div data-agent-track="1" className="flex flex-col items-center text-center gap-1.5 p-3 rounded-2xl bg-[var(--chip-bg)] border border-[var(--line-subtle)]">
            <AgentStage3D value={agent.avatar} size={116} color={agent.color} status={agent.status} />
            <div className="min-w-0 w-full">
              <div className="text-sm font-semibold truncate">{agent.name}</div>
              <div className="text-xs text-ink-400 truncate">{agent.role}</div>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-ink-400">
              <span>Runtime</span>
              <span className="text-emerald-400 font-medium">
                {agent.providerMode === "pinned" ? "Pinned provider" : "Universal (any provider)"}
              </span>
            </div>
            <div className="flex justify-between text-ink-400">
              <span>Active Engine</span>
              <span className="text-ink-200">{agent.provider}</span>
            </div>
            <div className="flex justify-between text-ink-400">
              <span>Model</span>
              <span className="text-ink-200 font-mono truncate max-w-[140px]">{agent.model}</span>
            </div>
            <div className="flex justify-between text-ink-400">
              <span>Context Window</span>
              <span className="text-ink-200 font-mono">
                {formatCompactTokens(contextStats.used)} / {formatCompactTokens(contextStats.limit)} ({contextStats.pct}%)
              </span>
            </div>
            <div className="flex justify-between text-ink-400">
              <span>Skills</span>
              <span className="text-ink-200">{agent.skills.length}</span>
            </div>
            <div className="flex justify-between text-ink-400">
              <span>Memories</span>
              <span className="text-ink-200">{agentMemories.length}</span>
            </div>
            <div className="flex justify-between text-ink-400">
              <span>Virtual Browser</span>
              <span className={browserConnected ? "text-emerald-400" : "text-ink-400"}>
                {browserConnected ? "auto-connected" : "detached"}
              </span>
            </div>
          </div>

          {/* Specialization: Skills & Specialized Tasks in Inspector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-300">
                <SubSectionIcon name="skills-mcp" size="xs" />
                <span>Skills &amp; Specialties</span>
              </span>
              <button onClick={() => store.setView({ kind: "skills" })} className="text-[11px] text-[var(--color-accent-soft)] hover:underline">
                Skill Factory
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {agent.skills
                .map((sid) => store.skills.find((s) => s.id === sid))
                .filter((s): s is Skill => Boolean(s))
                .map((sk) => (
                  <span
                    key={sk.id}
                    className="px-2 py-0.5 rounded-lg bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/35 text-[10.5px] text-ink-100"
                  >
                    {sk.name}
                  </span>
                ))}
            </div>
            <div className="space-y-1 pt-0.5">
              {(agent.specializedTasks && agent.specializedTasks.length > 0
                ? agent.specializedTasks
                : defaultSpecializedTasksForRole(agent.role, agent.skills)
              ).map((taskLabel) => (
                <button
                  key={taskLabel}
                  onClick={() => setText(`Run specialized task "${taskLabel}" for this workspace.`)}
                  className="w-full text-left px-2 py-1.5 rounded-lg bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-[11px] text-ink-200 flex items-center gap-1.5"
                >
                  <Zap size={10} className="text-amber-400 shrink-0" />
                  <span className="truncate">{taskLabel}</span>
                </button>
              ))}
            </div>
          </div>

          {store.composio.toolkits.some((t) => t.connected && t.enabled) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-300">
                  <SubSectionIcon name="connected" size="xs" />
                  <span>Composio apps ({store.composio.toolkits.filter((t) => t.connected && t.enabled).length})</span>
                </span>
                <button onClick={() => store.setView({ kind: "composio" })} className="text-[11px] text-[var(--color-accent-soft)] hover:underline">
                  Manage
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {store.composio.toolkits
                  .filter((t) => t.connected && t.enabled)
                  .slice(0, 10)
                  .map((app) => (
                    <button
                      key={app.slug}
                      onClick={() => store.setView({ kind: "composio" })}
                      className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-[11px] text-ink-200"
                    >
                      <ComposioBrandLogo slug={app.slug} name={app.name} category={app.category} size={16} className="rounded-md" />
                      <span className="truncate max-w-[100px]">{app.name}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-300">
                <SubSectionIcon name="browser-tabs" size="xs" />
                <span>Browser tabs ({agentTabs.length})</span>
              </span>
              <button
                onClick={() => store.setView({ kind: "browser", agentId: agent.id })}
                className="text-[11px] text-[var(--color-accent-soft)] hover:underline"
              >
                Open preview
              </button>
            </div>
            {agentTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => store.setView({ kind: "browser", agentId: agent.id, tabId: tab.id })}
                className="w-full text-left px-2.5 py-2 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-xs flex items-center gap-2 transition-colors"
              >
                <Avatar value={agent.avatar} size={18} color={agent.color} status={agent.status} />
                <span className="truncate">{tab.title || tab.url}</span>
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => setVmModalOpen(true)}>
              <Server size={12} /> Agent VM
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onClick={() => store.setView({ kind: "browser", agentId: agent.id })}
            >
              <Globe size={12} /> Browser
            </Button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-300">
                <SubSectionIcon name="workspace" size="xs" />
                <span>Workspace files</span>
              </span>
              <button onClick={() => store.setView({ kind: "library" })} className="text-[11px] text-[var(--color-accent-soft)] hover:underline">
                Library
              </button>
            </div>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {workspaceFiles.map((f) => (
                <div key={f.path} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[var(--chip-bg)] text-xs">
                  <FolderOpen size={12} className="text-ink-500 shrink-0" />
                  <span className="truncate flex-1 font-mono text-[11px]">{f.name}</span>
                  <span className="text-[10px] text-ink-500">{f.dir ? "dir" : formatBytes(f.size)}</span>
                </div>
              ))}
              {workspaceFiles.length === 0 && <p className="text-xs text-ink-500">No files in workspace yet.</p>}
            </div>
          </div>

          <Button size="sm" variant="secondary" onClick={() => store.setView({ kind: "agents" })}>
            Configure agent
          </Button>
        </aside>
      )}

      {/* Teach a Skill Locally (Interactive Recording + Compilation Modal) */}
      <Modal
        open={teachLocalModalOpen}
        onClose={() => {
          setLocalRecording(false);
          setTeachLocalModalOpen(false);
        }}
        title={`Teach a skill locally · ${agent?.name ?? "Agent"}`}
        width="max-w-xl"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={cx(
                  "h-2.5 w-2.5 rounded-full shrink-0",
                  localRecording ? "bg-red-500 animate-pulse" : "bg-amber-400",
                )}
              />
              <span className="text-xs text-ink-200">
                {localRecording
                  ? `Recording local workflow (${localRecordedSteps.length} step${localRecordedSteps.length === 1 ? "" : "s"} captured)…`
                  : "Record local workspace commands, file changes, or custom local app steps."}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {!localRecording ? (
                <Button size="sm" variant="primary" onClick={() => void startLocalRecording()}>
                  <Play size={11} /> Start local recording
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="secondary" onClick={() => void scanLocalWorkspaceDiff()}>
                    Scan file changes
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void stopLocalRecording()}>
                    <Square size={11} /> Stop recording
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-medium text-ink-300 block mb-1">Skill name</label>
              <Input
                value={localSkillName}
                onChange={(e) => setLocalSkillName(e.target.value)}
                placeholder="e.g., Organize monthly invoices"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-ink-300 block mb-1">Goal / trigger summary</label>
              <Input
                value={localSkillGoal}
                onChange={(e) => setLocalSkillGoal(e.target.value)}
                placeholder="What local workflow should this automate?"
              />
            </div>
          </div>

          {agent && (
            <div className="space-y-2">
              <label className="text-[11px] font-medium text-ink-300 block">
                Execute &amp; record command in {agent.name}&apos;s VM/Workspace
              </label>
              <div className="flex gap-2">
                <Input
                  value={localCommandInput}
                  onChange={(e) => setLocalCommandInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void runAndRecordLocalCommand();
                    }
                  }}
                  placeholder="e.g., ls -la && mkdir -p output"
                  className="font-mono text-xs flex-1"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!localCommandInput.trim() || localRunningCmd}
                  onClick={() => void runAndRecordLocalCommand()}
                >
                  {localRunningCmd ? <Loader2 size={12} className="animate-spin" /> : <Terminal size={12} />}
                  Run &amp; record
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-[11px] font-medium text-ink-300 block">
              Add local instruction / desktop action step
            </label>
            <div className="flex gap-2">
              <Input
                value={localNoteInput}
                onChange={(e) => setLocalNoteInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLocalManualStep("note", localNoteInput);
                  }
                }}
                placeholder="e.g., Cut files from ~/Desktop/Inbox to ~/Documents/Archive"
                className="text-xs flex-1"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={!localNoteInput.trim()}
                onClick={() => addLocalManualStep("note", localNoteInput)}
              >
                <Plus size={12} /> Add step
              </Button>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-ink-300 mb-1">
              Captured local steps ({localRecordedSteps.length})
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {localRecordedSteps.length === 0 ? (
                <div className="text-xs text-ink-500 py-4 text-center border border-dashed border-[var(--line-subtle)] rounded-xl">
                  Start recording, run a command, or add a local step above.
                </div>
              ) : (
                localRecordedSteps.map((st, idx) => (
                  <div
                    key={st.id}
                    className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-ink-800 text-ink-300">
                          {idx + 1}. {st.kind}
                        </span>
                        <span className="text-ink-100 font-medium truncate">{st.title}</span>
                      </div>
                      {(st.path || st.detail) && (
                        <div className="text-[10px] text-ink-400 font-mono truncate mt-0.5">
                          {[st.path, st.detail].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLocalRecordedSteps((prev) => prev.filter((item) => item.id !== st.id))
                      }
                      className="text-ink-500 hover:text-red-300 shrink-0"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              onClick={() => {
                setLocalRecording(false);
                setTeachLocalModalOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={localSaving || (localRecordedSteps.length === 0 && !localSkillGoal.trim())}
              onClick={() => void submitLocalLearnedSkill()}
            >
              {localSaving ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
              Learn &amp; attach local skill
            </Button>
          </div>
        </div>
      </Modal>

      {/* Interactive Voice Conversation Modal */}
      {voiceModalOpen && (
        <VoiceConversationModal
          open={voiceModalOpen}
          onClose={() => setVoiceModalOpen(false)}
          agent={agent}
          conversationId={conversation.id}
          messages={messages}
          onSendVoicePrompt={(spoken) => send(spoken)}
        />
      )}

      {/* Dedicated Agent Virtual Machine & Virtual Browser Modal */}
      {agent && (
        <Modal
          open={vmModalOpen}
          onClose={() => setVmModalOpen(false)}
          title={`${agent.name} — Dedicated Virtual Machine & Browser`}
          width="max-w-3xl"
        >
          <AgentEnvironmentPanel agent={agent} />
        </Modal>
      )}
    </div>
  );
}

function ComposerMenuRow({
  icon,
  label,
  trailing,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-ink-200 hover:text-ink-100 hover:bg-[var(--chip-hover)] transition-colors text-left"
    >
      <span className="text-ink-400">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {trailing}
    </button>
  );
}

function VoiceConversationModal({
  open,
  onClose,
  agent,
  messages,
  onSendVoicePrompt,
}: {
  open: boolean;
  onClose: () => void;
  agent?: Agent;
  conversationId: string;
  messages: Message[];
  onSendVoicePrompt: (prompt: string) => Promise<void>;
}) {
  const store = useStore();
  const effectiveSpeed = agent?.voiceSpeed ?? store.settings.ttsSpeed ?? 1;
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [transcript, setTranscript] = useState("");
  const [fallbackPrompt, setFallbackPrompt] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [muted, setMuted] = useState(false);
  const [voiceInfo, setVoiceInfo] = useState("Ready — tap microphone or type to speak");
  const recRef = useRef<any>(null);
  const pauseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSpokenIdRef = useRef<string | null>(messages[messages.length - 1]?.id ?? null);

  const setPlaybackSpeed = (rate: number) => {
    if (agent) {
      void store.request({ type: "agent.update", id: agent.id, patch: { voiceSpeed: rate } });
    } else {
      void store.request({ type: "settings.update", patch: { ttsSpeed: rate } });
    }
  };

  const latestAgentReply = [...messages].reverse().find((m) => m.role === "agent");

  const startRecognition = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SR) {
      setSpeechSupported(false);
      setPhase("idle");
      setVoiceInfo("Browser SpeechRecognition unavailable — type below to hear spoken replies.");
      return;
    }
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    const rec = new SR();
    rec.lang = store.settings.dictationLanguage === "auto" ? navigator.language || "en-US" : store.settings.dictationLanguage;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onstart = () => {
      setPhase("listening");
      setVoiceInfo("Listening… speak naturally");
    };
    rec.onresult = (ev: any) => {
      const value = Array.from(ev.results as ArrayLike<any>)
        .map((r: any) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      setTranscript(value);
      if (pauseRef.current) clearTimeout(pauseRef.current);
      const waitMs = Math.max(700, (store.settings.voicePauseSeconds || 1.5) * 1000);
      pauseRef.current = setTimeout(() => {
        if (value) {
          try {
            rec.stop();
          } catch {
            // ignore
          }
          setPhase("thinking");
          setVoiceInfo(`Asking ${agent?.name ?? "agent"}…`);
          void onSendVoicePrompt(value);
        }
      }, waitMs);
    };
    rec.onerror = (ev: any) => {
      const errCode = String(ev?.error || "error");
      if (errCode === "not-allowed" || errCode === "service-not-allowed") {
        setSpeechSupported(false);
        setVoiceInfo("Microphone permission blocked — use quick voice prompt below.");
      }
      setPhase("idle");
    };
    rec.onend = () => {
      if (phase === "listening") setPhase("idle");
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setSpeechSupported(false);
      setPhase("idle");
    }
  };

  useEffect(() => {
    if (!open) return;
    if (!muted) startRecognition();
    return () => {
      if (pauseRef.current) clearTimeout(pauseRef.current);
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (agent?.status === "working" || agent?.status === "queued") {
      setPhase("thinking");
      setVoiceInfo(`${agent.name} is thinking…`);
      return;
    }
    if (latestAgentReply && latestAgentReply.id !== lastSpokenIdRef.current && latestAgentReply.text.trim()) {
      lastSpokenIdRef.current = latestAgentReply.id;
      setPhase("speaking");
      setVoiceInfo(`${agent?.name ?? "Agent"} is speaking…`);
      speakReply(latestAgentReply.text, {
        voiceName: store.settings.ttsVoice,
        rate: effectiveSpeed,
      });
      const estMs = Math.min(8_000, Math.max(1_800, latestAgentReply.text.length * 40));
      const timer = setTimeout(() => {
        setPhase("idle");
        setVoiceInfo("Ready");
        if (!muted && speechSupported && open) startRecognition();
      }, estMs);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent?.status, latestAgentReply?.id, latestAgentReply?.text]);

  const submitTextVoice = async () => {
    const clean = fallbackPrompt.trim();
    if (!clean) return;
    setTranscript(clean);
    setFallbackPrompt("");
    setPhase("thinking");
    setVoiceInfo(`Asking ${agent?.name ?? "agent"}…`);
    await onSendVoicePrompt(clean);
  };

  return (
    <Modal open={open} onClose={onClose} title={`Voice conversation · ${agent?.name ?? "Agent"}`} width="max-w-md">
      <div className="flex flex-col items-center text-center space-y-4 py-2">
        <VoiceOrbCanvas phase={phase} />

        <div>
          <div className="text-sm font-semibold text-ink-100 flex items-center justify-center gap-2">
            <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={34} color={agent?.color} status={agent?.status} />
            <span>{agent?.name ?? "Agent"}</span>
            <Badge tone={phase === "listening" ? "green" : phase === "speaking" ? "purple" : phase === "thinking" ? "yellow" : "neutral"}>
              {phase}
            </Badge>
          </div>
          <p className="text-xs text-ink-400 mt-1">{voiceInfo}</p>
        </div>

        {(transcript || latestAgentReply?.text) && (
          <div className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3 text-left space-y-2 max-h-36 overflow-y-auto text-xs">
            {transcript && (
              <div>
                <span className="text-ink-400 font-medium">You: </span>
                <span className="text-ink-100">{transcript}</span>
              </div>
            )}
            {latestAgentReply?.text && (
              <div>
                <span className="text-[var(--color-accent-soft)] font-medium">{agent?.name ?? "Agent"}: </span>
                <span className="text-ink-200 line-clamp-4">{latestAgentReply.text}</span>
              </div>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitTextVoice();
          }}
          className="w-full flex gap-2"
        >
          <Input
            value={fallbackPrompt}
            onChange={(e) => setFallbackPrompt(e.target.value)}
            placeholder={speechSupported ? "Or type a voice turn…" : "Type prompt & agent replies aloud…"}
            className="flex-1 h-9 text-xs"
          />
          <Button type="submit" size="sm" variant="primary" disabled={!fallbackPrompt.trim()}>
            <ArrowUp size={13} />
          </Button>
        </form>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-ink-400">
          <span>Speed</span>
          {[0.8, 1, 1.25, 1.5, 2].map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setPlaybackSpeed(spd)}
              className={cx(
                "px-2 py-0.5 rounded-full border transition",
                Math.abs(effectiveSpeed - spd) < 0.05
                  ? "border-accent-500/50 bg-accent-500/15 text-accent-300 font-semibold"
                  : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-300 hover:border-[var(--line-strong)]",
              )}
            >
              {spd}x
            </button>
          ))}
        </div>

        <div className="flex items-center justify-center gap-2 pt-1 w-full">
          <Button
            size="sm"
            variant={muted ? "secondary" : "primary"}
            onClick={() => {
              if (muted) {
                setMuted(false);
                startRecognition();
              } else {
                setMuted(true);
                try {
                  recRef.current?.stop();
                } catch {
                  // ignore
                }
                setPhase("idle");
                setVoiceInfo("Mic paused");
              }
            }}
          >
            {muted ? <MicOff size={13} /> : <Mic size={13} />}
            {muted ? "Unmute mic" : phase === "listening" ? "Listening" : "Speak"}
          </Button>
          {latestAgentReply?.text && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => speakReply(latestAgentReply.text, { voiceName: store.settings.ttsVoice, rate: effectiveSpeed })}
            >
              <Volume2 size={13} /> Replay
            </Button>
          )}
          <Button size="sm" variant="danger" onClick={onClose}>
            End voice
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function MessageBlock({
  message,
  agent,
  onReply,
  onReact,
  onKeepWorking,
}: {
  message: Message;
  agent?: Agent;
  onReply: () => void;
  onReact: (emoji: string) => void;
  onKeepWorking: () => void;
}) {
  const isUser = message.role === "user";
  const [showSteps, setShowSteps] = useState(true);
  const [copied, setCopied] = useState(false);
  const [allowRemoteOnce, setAllowRemoteOnce] = useState(false);
  const [showRawTyped, setShowRawTyped] = useState(false);
  const settings = useStore().settings;
  const visibleSteps = settings.showAgentSteps ? message.steps : [];

  const chatColor = safeHexColor(settings.chatColor, "#db2777");
  const userBubbleStyle: React.CSSProperties | undefined = isUser
    ? settings.bubbleStyle === "solid"
      ? {
          background: `linear-gradient(180deg, color-mix(in oklab, ${chatColor} 88%, #ffffff), ${chatColor})`,
          color: "#ffffff",
          borderColor: "rgba(255,255,255,0.28)",
          boxShadow: "inset 0 1.5px 0 rgba(255,255,255,0.34), inset 0 -2px 0 rgba(0,0,0,0.32), 0 8px 18px -6px rgba(0,0,0,0.45)",
        }
      : settings.bubbleStyle === "gradient"
        ? {
            backgroundImage: `linear-gradient(135deg, ${chatColor}, #7c3aed)`,
            color: "#ffffff",
            borderColor: "rgba(255,255,255,0.28)",
            boxShadow: "inset 0 1.5px 0 rgba(255,255,255,0.34), inset 0 -2px 0 rgba(0,0,0,0.32), 0 8px 18px -6px rgba(0,0,0,0.45)",
          }
        : { backgroundColor: `${chatColor}26`, borderColor: `${chatColor}55` }
    : undefined;

  const hasRemoteLinks = !isUser && /https?:\/\/\S+\.(?:png|jpe?g|gif|webp)/i.test(message.text) && !settings.loadRemoteContent && !allowRemoteOnce;

  const copyText = () => {
    void navigator.clipboard?.writeText(message.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className={cx("group flex gap-3 fade-in", isUser && "flex-row-reverse")}>
      {!isUser && (
        <div className="shrink-0 mt-0.5">
          <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={40} color={agent?.color} status={agent?.status} />
        </div>
      )}
      <div className={cx("min-w-0 max-w-[85%]", isUser && "flex flex-col items-end")}>
        {!isUser && (
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-semibold text-ink-200">{message.authorName}</span>
            <span className="text-[10px] text-ink-500">{clock(message.createdAt)}</span>
            {message.editedAt && <span className="text-[10px] text-ink-500">edited</span>}
          </div>
        )}

        {!isUser && <TaskPlanCard plan={message.taskPlan} />}

        {!isUser && visibleSteps.length > 0 && (
          <div className="mb-2 w-full">
            <button onClick={() => setShowSteps((v) => !v)} className="flex items-center gap-1.5 text-[11px] text-ink-400 hover:text-ink-200 mb-1.5">
              <ChevronRight size={12} className={cx("transition-transform", showSteps && "rotate-90")} />
              {message.steps.length} steps
              {message.usage && (
                <span className="text-ink-500">
                  · {tokens(message.usage.inputTokens + message.usage.outputTokens)} tokens · {usd(message.usage.costUsd)}
                </span>
              )}
            </button>
            {showSteps && (
              <div className="space-y-0">
                {visibleSteps.map((step) => <StepRow key={step.id} step={step} />)}
              </div>
            )}
          </div>
        )}

        <div
          style={userBubbleStyle}
          className={cx(
            "rounded-2xl px-4 py-2.5 border text-sm",
            isUser
              ? "rounded-tr-sm"
              : "bevel-card rounded-tl-sm",
          )}
        >
          {message.text ? (
            <div className={isUser && settings.bubbleStyle !== "tinted" ? "[&_a]:text-white [&_code]:bg-black/25" : ""}>
              <Markdown text={message.text} />
            </div>
          ) : !isUser ? (
            <span className="text-sm text-ink-400 flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Working…</span>
          ) : null}

          {hasRemoteLinks && (
            <div className="mt-2 px-3 py-2 rounded-lg bg-ink-900/80 border border-[var(--line-subtle)] flex items-center justify-between gap-2 text-[11px] text-ink-300">
              <span>Remote media blocked by Server Privacy settings</span>
              <button onClick={() => setAllowRemoteOnce(true)} className="text-[var(--color-accent-soft)] hover:underline">
                Load once
              </button>
            </div>
          )}

          {message.attachments.length > 0 && (
            <div className="mt-2.5 space-y-2">
              {message.attachments.map((file) => {
                const fileHref = safeHref(file.url);
                return (
                  <div key={file.id}>
                    {file.kind === "image" && fileHref ? (
                      <img src={fileHref} alt={file.name} className="max-h-64 rounded-xl border border-[var(--line-subtle)] object-contain" />
                    ) : file.kind === "audio" && fileHref ? (
                      <audio controls src={fileHref} className="max-w-xs" />
                    ) : file.kind === "video" && fileHref ? (
                      <video controls src={fileHref} className="max-h-60 rounded-xl" />
                    ) : fileHref ? (
                      <a
                        href={fileHref}
                        download={file.name}
                        rel="noreferrer noopener"
                        className="flex items-center gap-2 text-xs bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-lg px-2.5 py-1.5 hover:bg-[var(--chip-hover)]"
                      >
                        <FileText size={13} />
                        <span className="truncate">{file.name}</span>
                        <span className="opacity-70">{file.kind}</span>
                      </a>
                    ) : (
                      <div className="flex items-center gap-2 text-xs bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-lg px-2.5 py-1.5">
                        <FileText size={13} />
                        <span className="truncate">{file.name}</span>
                        <span className="opacity-70">{file.kind}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {message.stoppedEarly && (
          <div className="mt-2 flex items-center gap-2">
            {message.stopReason !== "cancelled" && <Button size="sm" variant="soft" onClick={onKeepWorking}><Play size={12} /> Keep working</Button>}
            <span className="text-[11px] text-ink-500">{message.stopReason === "cancelled" ? "Cancelled. Output may be partial or produced after cancellation; inspect external effects before retrying from Tasks." : "The agent stopped before the end of the request."}</span>
          </div>
        )}

        {isUser && message.promptOptimization?.applied && (
          <div className="mt-1.5 flex flex-col items-end gap-1" data-testid="msg-optimized-badge">
            <div className="inline-flex flex-wrap items-center gap-1.5 text-[10.5px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-400/25 rounded-full px-2 py-0.5">
              <Zap size={10} />
              <span>Optimized for agent</span>
              {message.promptOptimization.savedTokens > 0 && (
                <span className="font-mono tabular-nums text-emerald-200">
                  -{message.promptOptimization.savingsPct}% ({message.promptOptimization.rawTokens}→{message.promptOptimization.optimizedTokens} tok)
                </span>
              )}
              {message.promptOptimization.rawText && (
                <button
                  type="button"
                  data-testid="toggle-original-msg-btn"
                  onClick={() => setShowRawTyped((v) => !v)}
                  className="text-ink-300 hover:text-white underline ml-0.5"
                >
                  {showRawTyped ? "Hide original" : "Original"}
                </button>
              )}
            </div>
            {showRawTyped && message.promptOptimization.rawText && (
              <div className="max-w-lg text-[11px] text-ink-400 bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-xl px-2.5 py-1.5 text-left">
                <span className="font-semibold text-ink-300">Typed before optimize: </span>
                {message.promptOptimization.rawText}
              </div>
            )}
          </div>
        )}

        <div
          className={cx(
            "mt-1 flex items-center gap-1 transition-opacity",
            settings.compactMessageActions ? "opacity-0 group-hover:opacity-100" : "opacity-80",
          )}
        >
          {isUser && <span className="text-[10px] text-ink-500 mr-1">{clock(message.createdAt)}</span>}
          <button onClick={() => onReact("👍")} className="text-[11px] text-ink-500 hover:text-ink-200 px-1.5 py-0.5 inline-flex items-center gap-1">
            <Smile size={11} /> React
          </button>
          <button onClick={onReply} className="text-[11px] text-ink-500 hover:text-ink-200 px-1.5 py-0.5">Reply</button>
          <button onClick={copyText} className="text-[11px] text-ink-500 hover:text-ink-200 px-1.5 py-0.5 inline-flex items-center gap-1">
            <Copy size={11} /> {copied ? "Copied" : "Copy"}
          </button>
          {!isUser && message.text && (
            <button
              onClick={() => speakReply(message.text, { voiceName: settings.ttsVoice, rate: agent?.voiceSpeed ?? settings.ttsSpeed })}
              className="text-[11px] text-ink-500 hover:text-ink-200 px-1.5 py-0.5"
            >
              Read
            </button>
          )}
          {Object.entries(message.reactions)
            .filter(([, members]) => members.length > 0)
            .map(([emoji, members]) => (
              <button
                key={emoji}
                onClick={() => onReact(emoji)}
                className="text-[11px] bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-full px-1.5 py-0.5"
              >
                {emoji} {members.length}
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

function StepRow({ step }: { step: AgentStep }) {
  const [open, setOpen] = useState(false);
  const icon = stepIcon(step);
  const tone = step.status === "error" ? "text-red-400" : step.status === "running" ? "text-amber-300" : "text-emerald-400";
  return (
    <div className="step-line pl-0">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex items-start gap-2.5 py-1 text-left group">
        <span className={cx("mt-0.5 shrink-0", tone)}>{step.status === "running" ? <Loader2 size={13} className="animate-spin" /> : icon}</span>
        <span className="min-w-0 flex-1">
          <span className="text-xs text-ink-300 group-hover:text-ink-100">{step.title}</span>
          {step.path && <span className="block text-[11px] text-ink-500 truncate font-mono">{step.path}</span>}
        </span>
        {step.diff && (
          <span className="text-[10px] shrink-0">
            <span className="text-emerald-400">+{step.diff.added}</span> <span className="text-red-400">-{step.diff.removed}</span>
          </span>
        )}
      </button>
      {open && step.detail && (
        <pre className="ml-6 mb-2 text-[11px] text-ink-400 bg-ink-950 border border-[var(--line-subtle)] rounded-lg p-2.5 overflow-x-auto max-h-52 whitespace-pre-wrap">{step.detail}</pre>
      )}
    </div>
  );
}

function stepIcon(step: AgentStep) {
  const size = 13;
  switch (step.kind) {
    case "command": return <Terminal size={size} />;
    case "file-read": return <FileText size={size} />;
    case "file-write": return <Pencil size={size} />;
    case "search": return <Search size={size} />;
    case "browser": return <Globe size={size} />;
    case "error": return <AlertCircle size={size} />;
    case "usage": return <Zap size={size} />;
    default: return <CheckCircle2 size={size} />;
  }
}
