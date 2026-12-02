import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  AudioLines,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownRight,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  PanelRight,
  Paperclip,
  Pencil,
  Pin,
  Play,
  Search,
  Smile,
  Square,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import type { Agent, AgentStep, Attachment, Message, WorkspaceFile } from "@opencrew/contracts";
import { modelsForProvider } from "@opencrew/contracts";
import { Avatar, Badge, Button, EmptyState, IconButton, Input, StatusDot } from "../components/ui";
import { Markdown } from "../lib/markdown";
import { useStore, useConversationMessages } from "../lib/store";
import { clock, cx, formatBytes, timeAgo, tokens, usd } from "../lib/format";
import { playTone, speakReply } from "../lib/sound";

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
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [liveModels, setLiveModels] = useState<{ id: string; name: string; free?: boolean; openSource?: boolean }[]>([]);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [listening, setListening] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isWorking = agent?.status === "working" || agent?.status === "queued";
  const tasks = store.tasks.filter((t) => t.agentId === agent?.id && (t.status === "queued" || t.status === "running"));

  const agentThreads = useMemo(
    () =>
      agent
        ? store.conversations
            .filter((c) => c.agentIds.includes(agent.id) && !c.archived)
            .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt))
        : [],
    [store.conversations, agent],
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
    if (!agent?.provider) {
      setLiveModels([]);
      return;
    }
    let cancelled = false;
    void request<{ models: { id: string; name: string; free?: boolean; openSource?: boolean }[] }>({
      type: "models.list",
      provider: agent.provider,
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
  }, [agent?.provider, modelDropdownOpen, request]);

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

  if (!conversation) {
    return (
      <EmptyState
        icon={<Bot size={40} />}
        title="Welcome to OpenCrew"
        body="Create your first AI teammate. It runs on OpenCode's free models by default — no account needed."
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
    const value = (overrideText ?? text).trim();
    if (!value && attachments.length === 0) return;
    if (store.settings.actionSounds === "subtle") playTone("subtle");
    const sentAttachments = attachments;
    setText("");
    setReplyTo(null);
    setAttachments([]);
    await store
      .request({
        type: "message.send",
        conversationId: conversation.id,
        text: value || (sentAttachments.length > 0 ? `Attached: ${sentAttachments.map((a) => a.name).join(", ")}` : ""),
        replyTo: replyTo?.id,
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
      store.pushToast("info", "Voice dictation requires browser SpeechRecognition support.");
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
      input: { kind: "dm", title: `${agent.name} · New thread`, agentIds: [agent.id] },
    });
    if (created?.id) {
      store.setActiveConversationId(created.id);
      store.setView({ kind: "chat", conversationId: created.id });
    }
  };

  const switchModel = async (modelId: string) => {
    if (!agent) return;
    setModelDropdownOpen(false);
    await store.request({ type: "agent.update", id: agent.id, patch: { model: modelId } });
    store.pushToast("info", `Switched ${agent.name} to ${modelId}`);
  };

  const staticModels = agent ? modelsForProvider(agent.provider) : [];
  const availableModels =
    liveModels.length > 0
      ? liveModels
      : staticModels.map((m) => ({ id: m.id, name: m.name, free: m.free, openSource: m.openSource }));
  const filteredModels = modelSearch.trim()
    ? availableModels.filter((m) => `${m.name} ${m.id}`.toLowerCase().includes(modelSearch.trim().toLowerCase()))
    : availableModels;
  const hasBackdrop = store.settings.backdrop && store.settings.backdrop !== "none";
  const agentTabs = agent ? store.browserTabs.filter((t) => t.agentId === agent.id) : [];

  return (
    <div className="h-full flex min-w-0 relative">
      {hasBackdrop && (
        <div
          className="absolute inset-0 pointer-events-none opacity-25 bg-cover bg-center"
          style={{ backgroundImage: `url(${store.settings.backdrop})` }}
        />
      )}

      <div className={cx("flex-1 min-w-0 flex flex-col relative", store.settings.chatBackground === "subtle-grid" && "dotted-canvas")}>
        {/* Page 1 Chat Top Bar */}
        <header className="h-12 shrink-0 border-b border-[var(--line-subtle)] px-4 flex items-center gap-2.5 glass z-20">
          {agent ? (
            <Avatar value={agent.avatar} size={28} color={agent.color} />
          ) : (
            <Avatar value="/avatars/atlas.png" size={28} color="#7c6cff" />
          )}

          <span className="text-xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-strong)] text-ink-100">
            {agent?.name ?? conversation.title}
          </span>

          {/* Branch / thread selector matching Page 1 */}
          <div className="relative flex items-center gap-1 min-w-0">
            <GitBranch size={12} className="text-ink-400 shrink-0" />
            <button
              onClick={() => setThreadDropdownOpen((v) => !v)}
              className="flex items-center gap-1 text-xs text-ink-300 hover:text-ink-100 max-w-[180px] truncate"
            >
              <span className="truncate">{conversation.title}</span>
              <ChevronDown size={12} className="text-ink-400 shrink-0" />
            </button>
            {agent && (
              <button
                onClick={() => void createNewThreadForAgent()}
                className="h-5 w-5 rounded hover:bg-ink-800 flex items-center justify-center text-ink-400 hover:text-ink-100"
                title="New thread with this agent"
              >
                <span className="text-xs font-semibold">+</span>
              </button>
            )}
            {threadDropdownOpen && (
              <div className="absolute left-0 top-8 z-30 w-64 rounded-xl border border-ink-700 glass-popover p-1.5 shadow-2xl">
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
                      t.id === conversation.id ? "bg-ink-700/70 text-ink-100" : "text-ink-300 hover:bg-ink-800",
                    )}
                  >
                    <span className="flex-1 truncate">{t.title}</span>
                    <span className="text-[10px] text-ink-500">{timeAgo(t.lastMessageAt ?? t.createdAt)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {agent && <StatusDot status={agent.status} />}

          {/* Right side controls: Model picker pill + Pin + Stop + Inspector */}
          <div className="ml-auto flex items-center gap-1.5">
            {tasks.length > 0 && (
              <Badge tone="yellow">
                <Loader2 size={10} className="animate-spin" /> {tasks.length} queued
              </Badge>
            )}

            {agent && (
              <div className="relative">
                <button
                  onClick={() => setModelDropdownOpen((v) => !v)}
                  className="h-7 px-2.5 rounded-full bg-[var(--chip-bg)] border border-[var(--line-strong)] hover:border-[var(--line-strong)] hover:bg-[var(--chip-hover)] flex items-center gap-1.5 text-xs text-ink-200 transition-all"
                >
                  <Monitor size={12} className="text-ink-400" />
                  <span className="max-w-[130px] truncate">
                    {availableModels.find((m) => m.id === agent.model)?.name ?? agent.model}
                  </span>
                  <ChevronDown size={11} className="text-ink-400" />
                </button>
                {modelDropdownOpen && (
                  <div className="absolute right-0 top-9 z-30 w-72 rounded-xl border border-ink-700 glass-popover p-1.5 shadow-2xl max-h-80 flex flex-col">
                    <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                      Switch {agent.provider} model ({availableModels.length})
                    </div>
                    {availableModels.length > 6 && (
                      <div className="px-1.5 pb-1.5">
                        <Input
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Filter models…"
                          className="h-7 text-xs"
                        />
                      </div>
                    )}
                    <div className="overflow-y-auto space-y-0.5">
                      {filteredModels.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => {
                            setModelSearch("");
                            void switchModel(m.id);
                          }}
                          className={cx(
                            "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left",
                            m.id === agent.model ? "bg-ink-700/70 text-ink-100" : "text-ink-300 hover:bg-ink-800",
                          )}
                        >
                          <span className="truncate">{m.name}</span>
                          <span className="flex items-center gap-1 shrink-0">
                            {m.openSource && <span className="text-[10px] text-sky-400">OSS</span>}
                            {m.free && <span className="text-[10px] text-emerald-400">free</span>}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {isWorking && agent && (
              <Button size="sm" variant="danger" onClick={() => void store.request({ type: "agent.stop", id: agent.id })}>
                <Square size={11} /> Stop
              </Button>
            )}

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
          <div className="px-5 py-2 border-b border-ink-800 bg-ink-900/90 flex items-center gap-2">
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
              <div className="text-center py-16">
                <div className="flex justify-center">
                  <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={68} color={agent?.color} />
                </div>
                <h2 className="mt-4 text-xl font-semibold tracking-tight">{agent?.name ?? conversation.title}</h2>
                <p className="text-sm text-ink-400 mt-1 max-w-md mx-auto">
                  {agent?.role ?? "AI teammate"}. Messages queue while it works, and it keeps its workspace between sessions.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {["What can you do?", "Review this repo", "Create a plan for my project"].map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => setText(suggestion)}
                      className="px-3.5 h-8 rounded-full border border-[var(--line-strong)] bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] text-xs text-ink-200 hover:text-ink-100 transition-all"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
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

        {/* Page 1 Composer */}
        <div className="shrink-0 px-5 pb-4 pt-2">
          <div className="max-w-3xl mx-auto">
            {replyTo && (
              <div className="mb-2 flex items-center gap-2 text-xs text-ink-400 bg-ink-850 border border-ink-800 rounded-xl px-3 py-2">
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
                  <div key={att.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-ink-800 border border-ink-700 text-xs">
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

            <div className="rounded-3xl border border-[var(--line-strong)] bg-ink-900/75 glass focus-within:border-[var(--color-accent)] focus-within:shadow-[0_0_0_1px_var(--color-accent),0_12px_36px_-12px_color-mix(in_oklab,var(--color-accent)_45%,transparent)] transition-all px-3 py-2 flex items-end gap-2 shadow-2xl">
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
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                aria-label="Attach files or images"
                className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-ink-400 hover:text-ink-100 hover:bg-ink-800 transition-colors"
              >
                {uploading ? <Loader2 size={15} className="animate-spin" /> : <span className="text-lg leading-none">+</span>}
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
                  listening ? "bg-rose-500/20 text-rose-300" : "text-ink-400 hover:text-ink-100 hover:bg-ink-800",
                )}
                title="Voice dictation"
              >
                {listening ? <MicOff size={15} /> : <Mic size={15} />}
              </button>

              <button
                onClick={() => void send()}
                disabled={!text.trim() && attachments.length === 0}
                aria-label="Send message"
                className={cx(
                  "h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition-colors",
                  text.trim() || attachments.length > 0
                    ? "bg-[var(--color-accent)] text-white hover:opacity-90"
                    : "bg-ink-800 text-ink-400",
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
        <aside className="w-72 shrink-0 border-l border-[var(--line-subtle)] bg-ink-900/70 backdrop-blur-xl flex flex-col overflow-y-auto p-4 space-y-5 z-10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-400">Inspector</span>
            <button onClick={() => setInspectorOpen(false)} className="text-ink-400 hover:text-ink-100"><X size={14} /></button>
          </div>

          <div className="flex items-center gap-3">
            <Avatar value={agent.avatar} size={38} color={agent.color} />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{agent.name}</div>
              <div className="text-xs text-ink-400 truncate">{agent.role}</div>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-ink-400">
              <span>Provider</span>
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
              <span>MCP tools</span>
              <span className="text-ink-200">{agent.mcpServers.length}</span>
            </div>
          </div>

          {agentTabs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Browser tabs ({agentTabs.length})</div>
              {agentTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => store.setView({ kind: "browser" })}
                  className="w-full text-left px-2.5 py-2 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-xs flex items-center gap-2 transition-colors"
                >
                  <Avatar value={agent.avatar} size={18} color={agent.color} />
                  <span className="truncate">{tab.title || tab.url}</span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Workspace files</span>
              <button onClick={() => store.setView({ kind: "library" })} className="text-[11px] text-[var(--color-accent-soft)] hover:underline">
                Library
              </button>
            </div>
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {workspaceFiles.map((f) => (
                <div key={f.path} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-ink-800/40 text-xs">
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
    </div>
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
      ? { backgroundColor: chatColor, color: "#ffffff", borderColor: "transparent" }
      : settings.bubbleStyle === "gradient"
        ? { backgroundImage: `linear-gradient(135deg, ${chatColor}, #7c3aed)`, color: "#ffffff", borderColor: "transparent" }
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
          <Avatar value={agent?.avatar ?? "🤖"} size={30} color={agent?.color} />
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
              ? "rounded-tr-sm shadow-sm"
              : "bg-ink-850 border-ink-800 rounded-tl-sm",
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
            <div className="mt-2 px-3 py-2 rounded-lg bg-ink-900/80 border border-ink-700 flex items-center justify-between gap-2 text-[11px] text-ink-300">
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
                    <img src={file.url} alt={file.name} className="max-h-64 rounded-xl border border-white/10 object-contain" />
                  ) : file.kind === "audio" && file.url ? (
                    <audio controls src={file.url} className="max-w-xs" />
                  ) : file.kind === "video" && file.url ? (
                    <video controls src={file.url} className="max-h-60 rounded-xl" />
                  ) : (
                    <a
                      href={file.url}
                      download={file.name}
                      className="flex items-center gap-2 text-xs bg-black/20 border border-white/10 rounded-lg px-2.5 py-1.5 hover:bg-black/30"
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
                className="text-[11px] bg-ink-800 border border-ink-700 rounded-full px-1.5 py-0.5"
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
        <pre className="ml-6 mb-2 text-[11px] text-ink-400 bg-ink-950 border border-ink-800 rounded-lg p-2.5 overflow-x-auto max-h-52 whitespace-pre-wrap">{step.detail}</pre>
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
