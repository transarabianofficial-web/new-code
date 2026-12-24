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
  Loader2,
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
  Search,
  Smile,
  Sparkles,
  Square,
  Star,
  Terminal,
  Volume2,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import type { Agent, AgentStep, Attachment, Message, ProviderId, Skill, SkillDraft, WorkspaceFile } from "@opencrew/contracts";
import { PROVIDERS, defaultSpecializedTasksForRole, modelsForProvider } from "@opencrew/contracts";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { ComposioBrandLogo } from "../components/ComposioBrandLogo";
import { SkillDraftReviewModal } from "../components/SkillDraftReviewModal";
import { AgentStage3D, Avatar, Badge, Button, EmptyState, IconButton, Input, Modal, Textarea, StatusDot } from "../components/ui";
import { MotionFade, MotionPopover, VoiceOrbCanvas, triggerAnimePop } from "../components/MotionStudio";
import { Markdown } from "../lib/markdown";
import { useStore, useConversationMessages } from "../lib/store";
import { clock, cx, formatBytes, timeAgo, tokens, usd } from "../lib/format";
import { playTone, speakReply } from "../lib/sound";

const SWITCHER_PROVIDERS: ProviderId[] = [
  "opencode",
  "gemini",
  "claude",
  "codex",
  "qwen",
  "openrouter",
  "groq",
  "nvidia",
  "cloudflare",
  "ollama",
  "lmstudio",
];

interface ChatUsageGuardrails {
  contextCap: string;
  autoRollover: boolean;
}

interface ChatRunRateGuardrails {
  rpmCap: string;
  rpdCap: string;
}

const DEFAULT_CHAT_USAGE_GUARDRAILS: ChatUsageGuardrails = {
  contextCap: "",
  autoRollover: true,
};

const DEFAULT_CHAT_RUN_RATE_GUARDRAILS: ChatRunRateGuardrails = {
  rpmCap: "",
  rpdCap: "",
};

function chatUsageGuardrailKey(provider?: ProviderId, model?: string): string {
  return `opencrew.chat-usage-guardrails.v1:${provider ?? "none"}:${model ?? "default"}`;
}

function chatRunRateGuardrailKey(provider?: ProviderId): string {
  return `opencrew.chat-run-rate-guardrails.v1:${provider ?? "none"}`;
}

function readChatUsageGuardrails(key: string): ChatUsageGuardrails {
  if (typeof window === "undefined") return DEFAULT_CHAT_USAGE_GUARDRAILS;
  try {
    const stored = window.localStorage.getItem(key);
    if (!stored) return DEFAULT_CHAT_USAGE_GUARDRAILS;
    const parsed = JSON.parse(stored) as Partial<ChatUsageGuardrails>;
    return {
      contextCap: typeof parsed.contextCap === "string" ? parsed.contextCap : "",
      autoRollover: typeof parsed.autoRollover === "boolean" ? parsed.autoRollover : true,
    };
  } catch {
    return DEFAULT_CHAT_USAGE_GUARDRAILS;
  }
}

function readChatRunRateGuardrails(key: string, legacyKey: string): ChatRunRateGuardrails {
  if (typeof window === "undefined") return DEFAULT_CHAT_RUN_RATE_GUARDRAILS;
  try {
    const stored = window.localStorage.getItem(key);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<ChatRunRateGuardrails>;
      return {
        rpmCap: typeof parsed.rpmCap === "string" ? parsed.rpmCap : "",
        rpdCap: typeof parsed.rpdCap === "string" ? parsed.rpdCap : "",
      };
    }
  } catch {
    // Fall back to the pre-split per-model setting below.
  }
  try {
    const legacy = window.localStorage.getItem(legacyKey);
    if (!legacy) return DEFAULT_CHAT_RUN_RATE_GUARDRAILS;
    const parsed = JSON.parse(legacy) as Partial<ChatRunRateGuardrails>;
    return {
      rpmCap: typeof parsed.rpmCap === "string" ? parsed.rpmCap : "",
      rpdCap: typeof parsed.rpdCap === "string" ? parsed.rpdCap : "",
    };
  } catch {
    return DEFAULT_CHAT_RUN_RATE_GUARDRAILS;
  }
}

function positiveLimit(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined;
}

export function ChatView({ searchTrigger }: { searchTrigger?: number }) {
  const store = useStore();
  const conversation = store.conversations.find((c) => c.id === store.activeConversationId);
  const agent = store.agents.find((a) => a.id === conversation?.agentIds[0]);
  const messages = useConversationMessages(conversation?.id);

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [threadDropdownOpen, setThreadDropdownOpen] = useState(false);

  // OPEN33 dual-pane provider + model switcher state
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [browseProvider, setBrowseProvider] = useState<ProviderId>(agent?.provider ?? "opencode");
  const [modelSearch, setModelSearch] = useState("");
  const [liveModels, setLiveModels] = useState<{ id: string; name: string; free?: boolean; openSource?: boolean }[]>([]);
  const [addKeyOpen, setAddKeyOpen] = useState(false);
  const [inlineApiKey, setInlineApiKey] = useState("");

  // OPEN31 composer "+" menu + submenus
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [teachModalOpen, setTeachModalOpen] = useState(false);
  const [teachGoal, setTeachGoal] = useState("");
  const [teachGenerating, setTeachGenerating] = useState(false);
  const [skillDraft, setSkillDraft] = useState<SkillDraft | null>(null);
  const [sideQuestionActive, setSideQuestionActive] = useState(false);

  // Voice conversation modal
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  // Inline agent rename state in chat header
  const [renamingAgent, setRenamingAgent] = useState(false);
  const [renameInput, setRenameInput] = useState(agent?.name ?? "");

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [listening, setListening] = useState(false);
  const [usageOptimizerOpen, setUsageOptimizerOpen] = useState(false);
  const [optimizerNow, setOptimizerNow] = useState(() => Date.now());
  const usageGuardrailKey = chatUsageGuardrailKey(agent?.provider, agent?.model);
  const runRateGuardrailKey = chatRunRateGuardrailKey(agent?.provider);
  const [guardrailState, setGuardrailState] = useState(() => ({
    key: usageGuardrailKey,
    value: readChatUsageGuardrails(usageGuardrailKey),
  }));
  const [runRateGuardrailState, setRunRateGuardrailState] = useState(() => ({
    key: runRateGuardrailKey,
    value: readChatRunRateGuardrails(runRateGuardrailKey, usageGuardrailKey),
  }));
  const guardrails = guardrailState.key === usageGuardrailKey ? guardrailState.value : readChatUsageGuardrails(usageGuardrailKey);
  const runRateGuardrails = runRateGuardrailState.key === runRateGuardrailKey
    ? runRateGuardrailState.value
    : readChatRunRateGuardrails(runRateGuardrailKey, usageGuardrailKey);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const starBtnRef = useRef<HTMLButtonElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isWorking = agent?.status === "working" || agent?.status === "queued";
  const tasks = store.tasks.filter((t) => t.agentId === agent?.id && (t.status === "queued" || t.status === "running"));
  const canAutoRollover = Boolean(conversation?.kind === "dm" && agent && !agent.teamOnly);

  useEffect(() => {
    if (agent?.provider) setBrowseProvider(agent.provider);
  }, [agent?.id, agent?.provider]);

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
            .filter((c) => c.agentIds.includes(agent.id) && !c.archived)
            .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt))
        : [],
    [store.conversations, agent],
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

  const updateGuardrails = (patch: Partial<ChatUsageGuardrails>) => {
    setGuardrailState((current) => {
      const value = current.key === usageGuardrailKey ? current.value : readChatUsageGuardrails(usageGuardrailKey);
      return { key: usageGuardrailKey, value: { ...value, ...patch } };
    });
  };

  const updateRunRateGuardrails = (patch: Partial<ChatRunRateGuardrails>) => {
    setRunRateGuardrailState((current) => {
      const value = current.key === runRateGuardrailKey
        ? current.value
        : readChatRunRateGuardrails(runRateGuardrailKey, usageGuardrailKey);
      return { key: runRateGuardrailKey, value: { ...value, ...patch } };
    });
  };

  const chatUsage = useMemo(() => {
    const measured = messages.filter((message) => message.role === "agent" && Boolean(message.usage));
    const latest = [...measured].reverse().find((message) =>
      message.authorId === agent?.id &&
      message.usage?.provider === agent?.provider &&
      message.usage?.model === agent?.model,
    );
    return {
      turns: measured.length,
      inputTokens: measured.reduce((sum, message) => sum + (message.usage?.inputTokens ?? 0), 0),
      outputTokens: measured.reduce((sum, message) => sum + (message.usage?.outputTokens ?? 0), 0),
      cachedTokens: measured.reduce((sum, message) => sum + (message.usage?.cachedTokens ?? 0), 0),
      latest: latest?.usage,
    };
  }, [messages, agent?.id, agent?.provider, agent?.model]);

  const providerUsage = useMemo(() => {
    const provider = agent?.provider;
    if (!provider) return { minute: 0, today: 0 };
    const todayUtc = new Date(optimizerNow).toISOString().slice(0, 10);
    const runs = store.messages.filter((message) =>
      message.role === "agent" &&
      Boolean(message.runId || message.usage) &&
      (message.requestProvider ?? message.usage?.provider) === provider,
    );
    return {
      minute: runs.filter((message) => {
        const at = Date.parse(message.createdAt);
        return Number.isFinite(at) && at > optimizerNow - 60_000 && at <= optimizerNow;
      }).length,
      today: runs.filter((message) => Number.isFinite(Date.parse(message.createdAt)) && new Date(message.createdAt).toISOString().slice(0, 10) === todayUtc).length,
    };
  }, [store.messages, agent?.provider, optimizerNow]);

  const modelContextWindow = agent
    ? modelsForProvider(agent.provider).find((model) => model.id === agent.model)?.contextWindow
    : undefined;
  const contextLimit = positiveLimit(guardrails.contextCap) ?? modelContextWindow;
  const contextLimitSource = positiveLimit(guardrails.contextCap) ? "your local soft cap" : modelContextWindow ? "model catalog metadata" : "not available";
  const latestInputTokens = chatUsage.latest?.inputTokens;
  const nextPromptEstimate = Math.ceil(text.length / 4);
  const projectedInputTokens = latestInputTokens === undefined ? undefined : latestInputTokens + nextPromptEstimate;
  const contextPercent = contextLimit && latestInputTokens !== undefined
    ? Math.min(100, (latestInputTokens / contextLimit) * 100)
    : undefined;
  const contextRolloverRequired = Boolean(
    canAutoRollover && guardrails.autoRollover && contextLimit && latestInputTokens !== undefined &&
    Math.max(latestInputTokens, projectedInputTokens ?? latestInputTokens) >= contextLimit * 0.85,
  );
  const rpmCap = positiveLimit(runRateGuardrails.rpmCap);
  const rpdCap = positiveLimit(runRateGuardrails.rpdCap);
  const rpmCapReached = Boolean(rpmCap && providerUsage.minute >= rpmCap);
  const rpdCapReached = Boolean(rpdCap && providerUsage.today >= rpdCap);

  useEffect(() => {
    if (guardrailState.key !== usageGuardrailKey) {
      setGuardrailState({ key: usageGuardrailKey, value: readChatUsageGuardrails(usageGuardrailKey) });
    }
  }, [usageGuardrailKey, guardrailState.key]);

  useEffect(() => {
    if (guardrailState.key !== usageGuardrailKey || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(usageGuardrailKey, JSON.stringify(guardrailState.value));
    } catch {
      // Context guardrails remain active for this view even when browser storage is unavailable.
    }
  }, [usageGuardrailKey, guardrailState]);

  useEffect(() => {
    if (runRateGuardrailState.key !== runRateGuardrailKey) {
      setRunRateGuardrailState({
        key: runRateGuardrailKey,
        value: readChatRunRateGuardrails(runRateGuardrailKey, usageGuardrailKey),
      });
    }
  }, [runRateGuardrailKey, usageGuardrailKey, runRateGuardrailState.key]);

  useEffect(() => {
    if (runRateGuardrailState.key !== runRateGuardrailKey || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(runRateGuardrailKey, JSON.stringify(runRateGuardrailState.value));
    } catch {
      // Run-rate guardrails remain active for this view even when browser storage is unavailable.
    }
  }, [runRateGuardrailKey, runRateGuardrailState]);

  useEffect(() => {
    const timer = setInterval(() => setOptimizerNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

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
    const activeProv = modelDropdownOpen ? browseProvider : agent?.provider;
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
    if (browseProvider === "opencode") {
      return raw.filter((m) => m.free !== false);
    }
    return raw;
  }, [liveModels, staticModels, browseProvider]);

  const filteredModels = modelSearch.trim()
    ? availableModels.filter((m) => `${m.name} ${m.id}`.toLowerCase().includes(modelSearch.trim().toLowerCase()))
    : availableModels;

  if (!conversation) {
    return (
      <EmptyState
        icon={<AgentStage3D value="/avatars/atlas.png" size={140} color="#6c5ce7" />}
        title="Welcome to OpenCrew"
        body="Create your first AI teammate. It runs on OpenCode's free & GLM models by default — no account needed."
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
    const value = sideQuestionActive && raw && !raw.startsWith("[Side question]") ? `[Side question] ${raw}` : raw;
    if (rpmCapReached || rpdCapReached) {
      setUsageOptimizerOpen(true);
      store.pushToast(
        "error",
        rpmCapReached
          ? "Your local OpenCrew runs-per-minute guardrail is reached. Wait for the rolling minute to clear or adjust your cap."
          : "Your local OpenCrew runs-per-day guardrail is reached. Wait for the UTC day to reset or adjust your cap.",
      );
      return;
    }

    let targetConversationId = conversation.id;
    let targetReplyTo = replyTo?.id;
    const projectedSendTokens = latestInputTokens === undefined ? undefined : latestInputTokens + Math.ceil(raw.length / 4);
    const shouldStartFreshForContext = Boolean(
      canAutoRollover && guardrails.autoRollover && contextLimit && latestInputTokens !== undefined &&
      Math.max(latestInputTokens, projectedSendTokens ?? latestInputTokens) >= contextLimit * 0.85,
    );
    if (canAutoRollover && shouldStartFreshForContext) {
      const freshConversationId = await createNewThreadForAgent();
      if (!freshConversationId) return;
      targetConversationId = freshConversationId;
      targetReplyTo = undefined;
      store.pushToast("info", "Started a fresh chat before this send to stay under your context guardrail. The previous chat remains saved.");
    }

    if (store.settings.actionSounds === "subtle") playTone("subtle");
    const sentAttachments = attachments;
    setText("");
    setReplyTo(null);
    setAttachments([]);
    setSideQuestionActive(false);
    await store
      .request({
        type: "message.send",
        conversationId: targetConversationId,
        text: value || (sentAttachments.length > 0 ? `Attached: ${sentAttachments.map((a) => a.name).join(", ")}` : ""),
        replyTo: targetReplyTo,
        attachments: sentAttachments,
      })
      .catch(() => undefined);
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

  const createNewThreadForAgent = async (): Promise<string | null> => {
    if (!agent) return null;
    try {
      const created = await store.request<{ id: string }>({
        type: "conversation.create",
        input: { kind: "dm", title: `${agent.name} · Chat`, agentIds: [agent.id] },
      });
      if (!created?.id) return null;
      store.setActiveConversationId(created.id);
      store.setView({ kind: "chat", conversationId: created.id });
      return created.id;
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : "Could not start a new chat.");
      return null;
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
    setPlusMenuOpen(false);
    if (agent && !agent.skills.includes(skill.id)) {
      await store.request({ type: "agent.update", id: agent.id, patch: { skills: [...agent.skills, skill.id] } });
    }
    setText((prev) => (prev.trim() ? `${prev}\n[Use skill: ${skill.name}]` : `Use skill "${skill.name}": `));
    inputRef.current?.focus();
    store.pushToast("info", `Skill "${skill.name}" ready for ${agent?.name ?? "agent"}.`);
  };

  const submitTeachTask = async () => {
    const clean = teachGoal.trim();
    if (!clean) return;
    setTeachGenerating(true);
    try {
      const draft = await store.request<SkillDraft>({
        type: "skill.generate",
        goal: clean,
      });
      setSkillDraft(draft);
      setTeachModalOpen(false);
      setPlusMenuOpen(false);
      store.pushToast("info", "Skill draft ready — review it before saving or assigning.");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Could not generate a skill draft");
    } finally {
      setTeachGenerating(false);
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

  const hasBackdrop = store.settings.backdrop && store.settings.backdrop !== "none";
  const agentTabs = agent ? store.browserTabs.filter((t) => t.agentId === agent.id) : [];
  const browserConnected = Boolean(store.settings.autoConnectBrowser && agent?.mcpServers.includes("mcp_browser"));

  return (
    <div
      className="h-full flex min-w-0 relative"
      onClick={() => {
        setPlusMenuOpen(false);
        setSkillMenuOpen(false);
        setModelDropdownOpen(false);
        setThreadDropdownOpen(false);
        setUsageOptimizerOpen(false);
      }}
    >
      {hasBackdrop && (
        <div
          className="absolute inset-0 pointer-events-none opacity-25 bg-cover bg-center"
          style={{ backgroundImage: `url(${store.settings.backdrop})` }}
        />
      )}

      <div className={cx("flex-1 min-w-0 flex flex-col relative", store.settings.chatBackground === "subtle-grid" && "dotted-canvas")}>
        {/* Top Bar */}
        <header
          className="h-14 shrink-0 border-b bevel-panel px-4 flex items-center gap-2.5 z-20"
          onClick={(e) => e.stopPropagation()}
        >
          <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={40} color={agent?.color ?? "#7c6cff"} status={agent?.status} />

          {agent && renamingAgent ? (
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

          {/* Thread switcher */}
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
                title="New chat with this agent"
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
                  <span className="text-[10px] text-ink-500">{timeAgo(t.lastMessageAt ?? t.createdAt)}</span>
                </button>
              ))}
            </MotionPopover>
          </div>

          {agent && <StatusDot status={agent.status} />}

          {/* Auto-Connected Virtual Browser Badge */}
          {browserConnected && (
            <button
              onClick={() => store.setView({ kind: "browser" })}
              className="hidden md:inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-[var(--badge-green-bg)] border border-[var(--badge-green-border)] text-[var(--badge-green-fg)] text-[10px] font-medium hover:brightness-110 transition-all"
              title="Virtual Browser auto-connected — click to inspect live preview"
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
                  type="button"
                  aria-label="Open token and rate usage optimizer"
                  aria-expanded={usageOptimizerOpen}
                  onClick={() => setUsageOptimizerOpen((open) => !open)}
                  title="Measured token usage, local run-rate guardrails, and context rollover"
                  className={cx(
                    "h-7 px-2.5 rounded-full bevel-pill flex items-center gap-1.5 text-[11px] transition-colors",
                    rpmCapReached || rpdCapReached ? "text-rose-300" : contextRolloverRequired ? "text-amber-300" : "text-ink-200",
                  )}
                >
                  <Zap size={12} />
                  <span className="hidden sm:inline">Usage</span>
                  <span className="font-mono">{tokens(chatUsage.inputTokens + chatUsage.outputTokens)}</span>
                </button>
                {usageOptimizerOpen && (
                  <div
                    role="dialog"
                    aria-label="Chat usage optimizer"
                    onClick={(event) => event.stopPropagation()}
                    className="absolute right-0 top-9 z-50 w-[360px] max-w-[92vw] max-h-[75vh] overflow-y-auto rounded-2xl border border-[var(--line-strong)] glass-popover p-4 shadow-2xl space-y-4"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/30 flex items-center justify-center text-[var(--color-accent-soft)] shrink-0"><Zap size={15} /></div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-ink-100">Chat usage optimizer</div>
                        <div className="text-[10px] text-ink-400 truncate">{agent.provider} · {agent.model}</div>
                      </div>
                      <button type="button" aria-label="Close usage optimizer" onClick={() => setUsageOptimizerOpen(false)} className="h-6 w-6 rounded-lg text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)]">×</button>
                    </div>

                    <section className="rounded-xl border border-[var(--line-subtle)] bg-[var(--surface-1)]/60 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-300">This chat</div>
                        <Badge tone={chatUsage.turns ? "green" : "neutral"}>{chatUsage.turns} measured {chatUsage.turns === 1 ? "turn" : "turns"}</Badge>
                      </div>
                      <div className="text-lg font-semibold text-ink-100">{tokens(chatUsage.inputTokens + chatUsage.outputTokens)} <span className="text-[10px] font-normal text-ink-400">input + output tokens</span></div>
                      <div className="grid grid-cols-2 gap-2 text-[10px] text-ink-400">
                        <div>Input <span className="text-ink-200 font-mono">{tokens(chatUsage.inputTokens)}</span></div>
                        <div>Output <span className="text-ink-200 font-mono">{tokens(chatUsage.outputTokens)}</span></div>
                        <div className="col-span-2">Cached input reported <span className="text-ink-200 font-mono">{tokens(chatUsage.cachedTokens)}</span></div>
                      </div>
                      <p className="text-[10px] leading-relaxed text-ink-500">Token totals are summed from provider-reported usage on saved assistant turns. Missing usage is not estimated into these totals.</p>
                    </section>

                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-300">Context protection</div>
                        <Badge tone={contextPercent === undefined ? "neutral" : contextPercent >= 85 ? "red" : "blue"}>{contextPercent === undefined ? "unavailable" : `${contextPercent.toFixed(1)}%`}</Badge>
                      </div>
                      {latestInputTokens !== undefined ? (
                        <>
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="text-ink-400">Latest input measured</span>
                            <span className="font-mono text-ink-100">{tokens(latestInputTokens)}{contextLimit ? ` / ${tokens(contextLimit)}` : " tokens"}</span>
                          </div>
                          {contextLimit && (
                            <div className="h-1.5 rounded-full bg-ink-800 overflow-hidden">
                              <div className={cx("h-full rounded-full transition-all", contextPercent !== undefined && contextPercent >= 85 ? "bg-rose-400" : "bg-[var(--color-accent)]")} style={{ width: `${contextPercent ?? 0}%` }} />
                            </div>
                          )}
                          {text.trim() && <div className="text-[10px] text-ink-500">Next prompt adds roughly {tokens(nextPromptEstimate)} tokens by a characters ÷ 4 estimate; this is not tokenizer output.</div>}
                        </>
                      ) : (
                        <p className="text-[10px] text-ink-400">No provider-reported input tokens for this model in this chat yet.</p>
                      )}
                      <div>
                        <label className="text-[10px] text-ink-300" htmlFor="chat-context-cap">Personal context soft cap (tokens)</label>
                        <input
                          id="chat-context-cap"
                          type="number"
                          min={1}
                          step={1000}
                          value={guardrails.contextCap}
                          onChange={(event) => updateGuardrails({ contextCap: event.target.value })}
                          placeholder={modelContextWindow ? `Model catalog: ${modelContextWindow}` : "Not supplied — set your own"}
                          className="mt-1 w-full h-8 px-2.5 rounded-lg bg-ink-950/70 border border-[var(--line-strong)] text-xs text-ink-100 placeholder:text-ink-500"
                        />
                        <p className="text-[10px] text-ink-500 mt-1">{contextLimitSource === "not available" ? "No context window is supplied for this model. Add a personal cap to measure proximity and enable automatic rollover." : `Using ${contextLimitSource}. A local value overrides the catalog value.`}</p>
                      </div>
                      <label className="flex items-start gap-2 text-[10px] text-ink-300 cursor-pointer">
                        <input type="checkbox" checked={guardrails.autoRollover} onChange={(event) => updateGuardrails({ autoRollover: event.target.checked })} className="mt-0.5 accent-[var(--color-accent)]" />
                        <span>Automatically start a fresh chat before the next send reaches 85% of this context cap. The old chat stays saved.</span>
                      </label>
                      {contextRolloverRequired && <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 px-2.5 py-2 text-[10px] text-amber-200">Next send will start in a fresh chat to stay below your context soft cap.</div>}
                    </section>

                    <section className="space-y-2.5 border-t border-[var(--line-subtle)] pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-300">Observed OpenCrew run rate</div>
                        {(rpmCapReached || rpdCapReached) && <Badge tone="red">local cap reached</Badge>}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-lg bg-[var(--surface-1)]/70 border border-[var(--line-subtle)] p-2">
                          <div className="text-[10px] text-ink-500">Rolling minute</div>
                          <div className="text-sm font-semibold text-ink-100">{providerUsage.minute}{rpmCap ? <span className="text-[10px] text-ink-400"> / {rpmCap}</span> : <span className="text-[10px] text-ink-500"> · limit unknown</span>}</div>
                          {rpmCap && <div className="mt-1 h-1 rounded-full bg-ink-800"><div className={cx("h-full rounded-full", rpmCapReached ? "bg-rose-400" : "bg-sky-400")} style={{ width: `${Math.min(100, providerUsage.minute / rpmCap * 100)}%` }} /></div>}
                        </div>
                        <div className="rounded-lg bg-[var(--surface-1)]/70 border border-[var(--line-subtle)] p-2">
                          <div className="text-[10px] text-ink-500">Today · UTC</div>
                          <div className="text-sm font-semibold text-ink-100">{providerUsage.today}{rpdCap ? <span className="text-[10px] text-ink-400"> / {rpdCap}</span> : <span className="text-[10px] text-ink-500"> · limit unknown</span>}</div>
                          {rpdCap && <div className="mt-1 h-1 rounded-full bg-ink-800"><div className={cx("h-full rounded-full", rpdCapReached ? "bg-rose-400" : "bg-sky-400")} style={{ width: `${Math.min(100, providerUsage.today / rpdCap * 100)}%` }} /></div>}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[10px] text-ink-300">Your local RPM cap
                          <input type="number" min={1} step={1} value={runRateGuardrails.rpmCap} onChange={(event) => updateRunRateGuardrails({ rpmCap: event.target.value })} placeholder="No cap set" className="mt-1 w-full h-8 px-2 rounded-lg bg-ink-950/70 border border-[var(--line-strong)] text-xs text-ink-100 placeholder:text-ink-500" />
                        </label>
                        <label className="text-[10px] text-ink-300">Your local RPD cap
                          <input type="number" min={1} step={1} value={runRateGuardrails.rpdCap} onChange={(event) => updateRunRateGuardrails({ rpdCap: event.target.value })} placeholder="No cap set" className="mt-1 w-full h-8 px-2 rounded-lg bg-ink-950/70 border border-[var(--line-strong)] text-xs text-ink-100 placeholder:text-ink-500" />
                        </label>
                      </div>
                      <p className="text-[10px] leading-relaxed text-ink-500">Counts agent runs recorded by OpenCrew for {agent.provider}, across its agents. Other apps, provider-internal calls, and activity outside OpenCrew are not included. Provider hard RPM/RPD quotas are unavailable through this connection{agent.provider === "opencode" ? "; OpenCode's CLI/model list does not expose them." : "."} Local caps pause new sends when reached; they are not provider limits.</p>
                    </section>

                    {canAutoRollover && (
                      <div className="flex justify-end border-t border-[var(--line-subtle)] pt-3">
                        <Button size="sm" variant="secondary" onClick={() => { setUsageOptimizerOpen(false); void createNewThreadForAgent(); }}><Plus size={12} /> Start a fresh chat now</Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {agent && (
              <div className="relative">
                <button
                  onClick={() => {
                    setThreadDropdownOpen(false);
                    setBrowseProvider(agent.provider);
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
                      {browseProvider === "opencode" && <Badge tone="green">Free + GLM</Badge>}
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

        {/* Messages stream */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-5 py-6 space-y-5">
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
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">{agent?.name ?? conversation.title}</h2>
                <p className="text-sm text-ink-400 mt-1 max-w-md mx-auto">
                  {agent?.role ?? "AI teammate"} · Works with any model provider, with persistent memory, Virtual Browser &amp; Composio apps.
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
            {contextRolloverRequired && agent && (
              <div role="status" className="mb-2 flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200">
                <AlertCircle size={13} className="shrink-0" />
                <span>Context is near your soft cap. The next send will start a fresh chat; this conversation stays saved.</span>
              </div>
            )}
            {sideQuestionActive && (
              <div className="mb-2 inline-flex items-center gap-2 text-xs bg-[var(--badge-blue-bg)] border border-[var(--badge-blue-border)] text-[var(--badge-blue-fg)] rounded-full px-3 py-1">
                <HelpCircle size={12} />
                <span>Side question mode active</span>
                <button onClick={() => setSideQuestionActive(false)} className="hover:opacity-75"><X size={11} /></button>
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
                {attachments.map((att) => (
                  <div key={att.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-ink-800 border border-[var(--line-strong)] text-xs">
                    {att.kind === "image" && att.url && (
                      <img src={att.url} alt={att.name} className="h-7 w-7 rounded object-cover" />
                    )}
                    <span className="max-w-[140px] truncate">{att.name}</span>
                    <button onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))} className="text-ink-400 hover:text-ink-100">
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* OPEN31.jpg Composer "+" Action Menu */}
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
                    fileInputRef.current?.click();
                  }}
                />
                <div className="relative">
                  <ComposerMenuRow
                    icon={<SubSectionIcon name="skills-mcp" size="xs" />}
                    label="Use a skill"
                    trailing={<ChevronRight size={13} className="text-ink-400" />}
                    onClick={() => setSkillMenuOpen((v) => !v)}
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
                <ComposerMenuRow
                  icon={<SubSectionIcon name="teach" size="xs" />}
                  label="Teach a task"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setTeachModalOpen(true);
                  }}
                />
                <ComposerMenuRow
                  icon={<SubSectionIcon name="side-question" size="xs" />}
                  label={sideQuestionActive ? "Side question (active)" : "Side question"}
                  onClick={() => {
                    setSideQuestionActive((v) => !v);
                    setPlusMenuOpen(false);
                    inputRef.current?.focus();
                  }}
                />
                <ComposerMenuRow
                  icon={<SubSectionIcon name="voice" size="xs" />}
                  label="Voice"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setVoiceModalOpen(true);
                  }}
                />
                <div className="my-1 border-t border-[var(--line-subtle)]" />
                <ComposerMenuRow
                  icon={<SubSectionIcon name="new-chat" size="xs" />}
                  label="New chat"
                  onClick={() => {
                    setPlusMenuOpen(false);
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
                onClick={() => setPlusMenuOpen((v) => !v)}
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
              <button onClick={() => store.setView({ kind: "browser" })} className="text-[11px] text-[var(--color-accent-soft)] hover:underline">
                Open preview
              </button>
            </div>
            {agentTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => store.setView({ kind: "browser" })}
                className="w-full text-left px-2.5 py-2 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-xs flex items-center gap-2 transition-colors"
              >
                <Avatar value={agent.avatar} size={18} color={agent.color} status={agent.status} />
                <span className="truncate">{tab.title || tab.url}</span>
              </button>
            ))}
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

      {/* Teach a Task / Auto-Skill Modal */}
      <Modal open={teachModalOpen} onClose={() => setTeachModalOpen(false)} title="Teach a task (Auto-Generate Skill)" width="max-w-md">
        <div className="space-y-4">
          <p className="text-xs text-ink-400 leading-relaxed">
            Describe a repeatable workflow. OpenCrew will prepare a draft; you will review the use case, inputs, method, and checks before saving it or assigning it to{" "}
            <span className="text-ink-100 font-medium">{agent?.name ?? "your crew"}</span>.
          </p>
          <Textarea
            value={teachGoal}
            onChange={(e) => setTeachGoal(e.target.value)}
            rows={4}
            placeholder="e.g., Audit landing pages using Virtual Browser, capture mobile & desktop screenshots, and summarize CSS layout fixes"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTeachModalOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={!teachGoal.trim() || teachGenerating} onClick={() => void submitTeachTask()}>
              <Wand2 size={13} /> {teachGenerating ? "Generating…" : "Generate draft for review"}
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

      <SkillDraftReviewModal
        draft={skillDraft}
        assignableAgents={agent ? [agent] : []}
        initialAgentIds={agent ? [agent.id] : []}
        onClose={() => setSkillDraft(null)}
        onSaved={(saved, assignedAgentIds) => {
          setSkillDraft(null);
          setTeachGoal("");
          store.pushToast(
            "success",
            assignedAgentIds.length > 0
              ? `Saved reviewed skill "${saved.name}" and assigned it to ${agent?.name ?? "the selected teammate"}.`
              : `Saved reviewed skill "${saved.name}" in Skill Factory.`,
          );
        }}
      />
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
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [transcript, setTranscript] = useState("");
  const [fallbackPrompt, setFallbackPrompt] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [muted, setMuted] = useState(false);
  const [voiceInfo, setVoiceInfo] = useState("Ready — tap microphone or type to speak");
  const recRef = useRef<any>(null);
  const pauseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSpokenIdRef = useRef<string | null>(messages[messages.length - 1]?.id ?? null);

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
        rate: store.settings.ttsSpeed,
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
              onClick={() => speakReply(latestAgentReply.text, { voiceName: store.settings.ttsVoice, rate: store.settings.ttsSpeed })}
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
  const settings = useStore().settings;
  const visibleSteps = settings.showAgentSteps ? message.steps : [];

  const chatColor = settings.chatColor || "#db2777";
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
              {message.attachments.map((file) => (
                <div key={file.id}>
                  {file.kind === "image" && file.url ? (
                    <img src={file.url} alt={file.name} className="max-h-64 rounded-xl border border-[var(--line-subtle)] object-contain" />
                  ) : file.kind === "audio" && file.url ? (
                    <audio controls src={file.url} className="max-w-xs" />
                  ) : file.kind === "video" && file.url ? (
                    <video controls src={file.url} className="max-h-60 rounded-xl" />
                  ) : (
                    <a
                      href={file.url}
                      download={file.name}
                      className="flex items-center gap-2 text-xs bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-lg px-2.5 py-1.5 hover:bg-[var(--chip-hover)]"
                    >
                      <FileText size={13} />
                      <span className="truncate">{file.name}</span>
                      <span className="opacity-70">{file.kind}</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {message.stoppedEarly && (
          <div className="mt-2 flex items-center gap-2">
            <Button size="sm" variant="soft" onClick={onKeepWorking}><Play size={12} /> Keep working</Button>
            <span className="text-[11px] text-ink-500">The agent stopped before the end of the request.</span>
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
              onClick={() => speakReply(message.text, { voiceName: settings.ttsVoice, rate: settings.ttsSpeed })}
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
