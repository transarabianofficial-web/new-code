import { TaskPlanCard } from "./TaskPlanCard";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  AudioLines,
  FileText,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Play,
  Users,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { optimizeMessageForAgent, type Agent, type AgentTeam, type Attachment, type Message, type TeamMemberRole } from "@opencrew/contracts";
import { Avatar, Badge, Button, Input, Modal } from "./ui";
import { VoiceOrbCanvas } from "./MotionStudio";
import { Markdown } from "../lib/markdown";
import { cx, formatBytes, safeHref, timeAgo } from "../lib/format";
import { playTone, speakReply } from "../lib/sound";
import { useStore } from "../lib/store";

type TeamDispatchMode = "message" | "task" | "huddle";

const ROLE_TONE: Record<TeamMemberRole, { label: string; tone: "blue" | "purple" | "green" | "yellow" | "neutral" }> = {
  orchestrator: { label: "Orchestrator", tone: "blue" },
  builder: { label: "Builder", tone: "purple" },
  validator: { label: "Validator", tone: "yellow" },
  reviewer: { label: "Quality Gate", tone: "green" },
  specialist: { label: "Specialist", tone: "neutral" },
};

export interface TeamChatBoxProps {
  team: AgentTeam;
  conversationId: string | null;
  focusedAgent?: Agent | null;
  loading?: boolean;
  onStartHuddle?: (problem: string, opts?: { triggerAgentId?: string }) => Promise<void> | void;
  onLaunchTask?: (goal: string, attachments: Attachment[]) => Promise<void> | void;
}

export function TeamChatBox({
  team,
  conversationId,
  focusedAgent,
  loading = false,
  onStartHuddle,
  onLaunchTask,
}: TeamChatBoxProps) {
  const store = useStore();
  const [text, setText] = useState("");
  const [dispatchMode, setDispatchMode] = useState<TeamDispatchMode>("message");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [expandedRawIds, setExpandedRawIds] = useState<Record<string, boolean>>({});

  const autoOptimizeMessages = store.settings.autoOptimizeMessages !== false;
  const liveOptimization = useMemo(
    () =>
      optimizeMessageForAgent(text, {
        agentName: focusedAgent?.name ?? team.name,
        agentRole: focusedAgent?.role ?? team.domain,
        enabled: autoOptimizeMessages,
      }),
    [text, focusedAgent?.name, focusedAgent?.role, team.name, team.domain, autoOptimizeMessages],
  );

  const listRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutoSpokenIdRef = useRef<string | null>(null);

  const messages = useMemo(() => {
    if (!conversationId) return [] as Message[];
    return store.messages
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-80);
  }, [store.messages, conversationId]);

  const anyMemberWorking = useMemo(() => {
    if (focusedAgent) return focusedAgent.status === "working" || focusedAgent.status === "queued";
    return team.members.some((m) => {
      const ag = store.agents.find((a) => a.id === m.agentId);
      return ag?.status === "working" || ag?.status === "queued";
    });
  }, [focusedAgent, team.members, store.agents]);

  useEffect(() => {
    setDispatchMode("message");
    setAttachments([]);
    setText("");
    lastAutoSpokenIdRef.current = null;
  }, [team.id, focusedAgent?.id]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.text]);

  useEffect(() => {
    if (!autoSpeakReplies || voiceModalOpen) return;
    const latestAgent = [...messages].reverse().find((m) => m.role === "agent" && m.text.trim());
    if (!latestAgent) return;
    const author = store.agents.find((a) => a.id === latestAgent.authorId);
    if (author && (author.status === "working" || author.status === "queued")) return;
    if (latestAgent.id === lastAutoSpokenIdRef.current) return;
    lastAutoSpokenIdRef.current = latestAgent.id;
    speakReply(latestAgent.text, {
      voiceName: store.settings.ttsVoice,
      rate: store.settings.ttsSpeed,
    });
  }, [autoSpeakReplies, voiceModalOpen, messages, store.agents, store.settings.ttsVoice, store.settings.ttsSpeed]);

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const items = Array.from(fileList);
    if (items.length === 0) return;
    setUploading(true);
    try {
      for (const file of items) {
        const dataBase64 = await new Promise<string>((resolve, reject) => {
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
            dataBase64,
            ...(focusedAgent ? { agentId: focusedAgent.id } : { teamId: team.id }),
          }),
        });
        if (!resp.ok) throw new Error("Attachment upload failed");
        const saved = (await resp.json()) as {
          id: string;
          name: string;
          mime: string;
          size: number;
          path: string;
          url: string;
        };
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

  const sendMessage = async (overrideText?: string) => {
    const raw = (overrideText ?? text).trim();
    if (!raw && attachments.length === 0) return;
    if (!conversationId && dispatchMode === "message") return;

    const sentAttachments = attachments;
    const attachmentSummary =
      sentAttachments.length > 0
        ? `\n\nAttached files:\n${sentAttachments.map((a) => `- ${a.name} (${a.path})`).join("\n")}`
        : "";
    const effectiveText = raw || `Attached: ${sentAttachments.map((a) => a.name).join(", ")}`;
    const preOpt = optimizeMessageForAgent(effectiveText, {
      agentName: focusedAgent?.name ?? team.name,
      agentRole: focusedAgent?.role ?? team.domain,
      enabled: autoOptimizeMessages,
    });
    const optimizedEffective = preOpt.applied ? preOpt.optimizedText : effectiveText;

    if (store.settings.actionSounds === "subtle") playTone("subtle");
    setSending(true);
    setText("");
    setAttachments([]);

    try {
      if (!focusedAgent && dispatchMode === "task") {
        const goalWithFiles = `${optimizedEffective}${attachmentSummary}`;
        if (onLaunchTask) {
          await onLaunchTask(goalWithFiles, sentAttachments);
        } else {
          await store.request({ type: "team.run", teamId: team.id, goal: goalWithFiles });
        }
        store.pushToast("success", `Dispatched team task on ${team.name}`);
      } else if (!focusedAgent && dispatchMode === "huddle") {
        const problemWithFiles = `${optimizedEffective}${attachmentSummary}`;
        if (onStartHuddle) {
          await onStartHuddle(problemWithFiles);
        } else {
          await store.request({ type: "team.discuss", teamId: team.id, problem: problemWithFiles });
        }
      } else if (conversationId) {
        await store.request({
          type: "message.send",
          conversationId,
          text: effectiveText,
          attachments: sentAttachments,
          skipOptimize: !autoOptimizeMessages,
        });
      }
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceTyping = () => {
    if (listening) {
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const SR =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SR) {
      store.pushToast("info", "Browser SpeechRecognition unavailable — opening Conversation Mode.");
      setVoiceModalOpen(true);
      return;
    }

    const rec = new SR();
    rec.lang = store.settings.dictationLanguage === "auto" ? navigator.language || "en-US" : store.settings.dictationLanguage;
    rec.interimResults = true;
    rec.continuous = true;
    const basePrefix = text.trim() ? `${text.trim()} ` : "";

    rec.onresult = (ev: any) => {
      const transcript = Array.from(ev.results as ArrayLike<any>)
        .map((r: any) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      setText(`${basePrefix}${transcript}`);
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      const waitMs = Math.max(800, (store.settings.voicePauseSeconds || 1.8) * 1000);
      pauseTimerRef.current = setTimeout(() => {
        try {
          rec.stop();
        } catch {
          // ignore
        }
        setListening(false);
      }, waitMs);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (ev: any) => {
      setListening(false);
      if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") {
        store.pushToast("info", "Microphone blocked — use Conversation Mode prompt box or grant mic access.");
        setVoiceModalOpen(true);
      }
    };
    recRef.current = rec;
    try {
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceModalOpen(true);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const sendOnEnter = store.settings.sendShortcut !== "mod-enter";
    if (event.key === "Enter") {
      const mod = event.metaKey || event.ctrlKey;
      if ((sendOnEnter && !event.shiftKey && !mod) || (!sendOnEnter && mod)) {
        event.preventDefault();
        void sendMessage();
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

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) void uploadFiles(files);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={onDrop}
      className={cx(
        "rounded-2xl border bevel-card p-4 flex flex-col gap-3 transition-all",
        dragActive ? "border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/30" : "border-[var(--line-subtle)]",
      )}
    >
      {/* Header & Mentions / Voice Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line-subtle)] pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-ink-100 truncate">
            {focusedAgent ? `Direct 1-on-1 Chat · @${focusedAgent.name}` : "Team Chat & Task Composer"}
          </span>
          {anyMemberWorking && (
            <Badge tone="yellow">
              <Loader2 size={10} className="animate-spin" /> Active
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoSpeakReplies((v) => !v)}
            className={cx(
              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors",
              autoSpeakReplies
                ? "bg-purple-500/20 border-purple-400/50 text-purple-200"
                : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-300 hover:text-ink-100",
            )}
            title="Speak team & agent replies aloud automatically"
          >
            <Volume2 size={12} />
            <span>{autoSpeakReplies ? "Voice Replies On" : "Auto-Read"}</span>
          </button>

          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/40 text-ink-100 hover:bg-[var(--color-accent)]/25 transition-colors"
            title="Open hands-free live Voice Conversation Mode"
          >
            <AudioLines size={12} className="text-[var(--color-accent-soft)]" />
            <span>Conversation Mode</span>
          </button>
        </div>
      </div>

      {/* Quick @mention chips (Whole Team mode) */}
      {!focusedAgent && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setText((prev) => `${prev ? prev + " " : ""}@all `);
              textareaRef.current?.focus();
            }}
            className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-ink-200 hover:bg-[var(--color-accent)]/25 font-medium"
          >
            @all
          </button>
          {team.members.map((m) => {
            const ag = store.agents.find((a) => a.id === m.agentId);
            if (!ag) return null;
            return (
              <button
                key={m.agentId}
                type="button"
                onClick={() => {
                  setText((prev) => `${prev ? prev + " " : ""}@${ag.name} `);
                  textareaRef.current?.focus();
                }}
                className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-ink-300 hover:text-ink-100"
              >
                @{ag.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Message Stream */}
      <div
        ref={listRef}
        className={cx(
          "max-h-[360px] overflow-y-auto space-y-2.5 pr-1",
          messages.length === 0 ? "min-h-[84px]" : "min-h-[180px]",
        )}
      >
        {loading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-ink-400">
            <Loader2 size={14} className="animate-spin" /> Loading channel...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-4 text-center space-y-1">
            <div className="text-xs font-medium text-ink-200">
              {focusedAgent
                ? `Start a 1-on-1 conversation or task with ${focusedAgent.name}`
                : `Message ${team.name} or assign a team task`}
            </div>
            <p className="text-[11px] text-ink-400 max-w-lg mx-auto">
              Send messages with <code className="text-ink-200">@AgentName</code> / <code className="text-ink-200">@all</code>, switch to{" "}
              <strong className="text-ink-200">Assign Team Task</strong> for the full Quality Loop, attach files/screenshots, use{" "}
              <strong className="text-ink-200">Voice Typing</strong>, or launch hands-free{" "}
              <strong className="text-ink-200">Conversation Mode</strong>.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const ag = msg.role === "agent" ? store.agents.find((a) => a.id === msg.authorId) : undefined;
            const memberMeta = team.members.find((m) => m.agentId === msg.authorId);
            return (
              <div
                key={msg.id}
                className={cx(
                  "p-3 rounded-2xl border text-xs space-y-2",
                  msg.role === "user"
                    ? "bg-[var(--color-accent)]/12 border-[var(--color-accent)]/35 ml-8"
                    : msg.role === "system"
                      ? "bg-[var(--chip-bg)]/60 border-[var(--line-subtle)]"
                      : "bg-[var(--panel-surface)]/80 border-[var(--line-subtle)] mr-6",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {ag && (
                      <Avatar value={ag.avatar} size={22} color={ag.color} status={ag.status} interactive={false} />
                    )}
                    <span className="font-semibold text-ink-100 truncate">{msg.authorName}</span>
                    {memberMeta && (
                      <Badge tone={ROLE_TONE[memberMeta.teamRole].tone}>
                        {ROLE_TONE[memberMeta.teamRole].label}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {msg.role !== "user" && msg.text.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          speakReply(msg.text, {
                            voiceName: store.settings.ttsVoice,
                            rate: store.settings.ttsSpeed,
                          })
                        }
                        className="text-[10.5px] text-ink-400 hover:text-ink-100 inline-flex items-center gap-1"
                        title="Read message aloud"
                      >
                        <Volume2 size={11} /> Read
                      </button>
                    )}
                    {onStartHuddle && msg.text.trim() && msg.role !== "system" && (
                      <button
                        type="button"
                        onClick={() =>
                          void onStartHuddle(msg.text, {
                            triggerAgentId: msg.role === "agent" ? msg.authorId : focusedAgent?.id,
                          })
                        }
                        className="text-[10.5px] text-[var(--color-accent-soft)] hover:underline inline-flex items-center gap-1"
                      >
                        <Users size={11} /> {focusedAgent ? "Escalate to Team" : "Gather Team"}
                      </button>
                    )}
                    <span className="text-[10px] text-ink-500">{timeAgo(msg.createdAt)}</span>
                  </div>
                </div>

                {msg.role === "agent" && <TaskPlanCard plan={msg.taskPlan} />}

                {msg.text ? (
                  <div className="text-ink-200 leading-relaxed break-words">
                    <Markdown text={msg.text} />
                  </div>
                ) : (
                  <span className="text-xs text-ink-400 flex items-center gap-2">
                    <Loader2 size={12} className="animate-spin" /> Working...
                  </span>
                )}

                {msg.stoppedEarly && (
                  <div className="flex items-center gap-2 pt-1">
                    {msg.stopReason === "cancelled" ? <span className="text-xs text-amber-300">Cancelled; output may be partial or late. Inspect external effects before retrying.</span> : (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => void store.request({ type: "keep-working", messageId: msg.id })}
                      >
                        <Play size={11} /> Keep working
                      </Button>
                    )}
                  </div>
                )}

                {msg.role === "user" && msg.promptOptimization?.applied && (
                  <div className="pt-1 flex flex-col gap-1">
                    <div className="inline-flex flex-wrap items-center gap-1.5 text-[10.5px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-400/25 rounded-full px-2 py-0.5 self-start">
                      <Zap size={10} />
                      <span>Optimized for agent</span>
                      {msg.promptOptimization.savedTokens > 0 && (
                        <span className="font-mono tabular-nums text-emerald-200">
                          -{msg.promptOptimization.savingsPct}% ({msg.promptOptimization.rawTokens}→{msg.promptOptimization.optimizedTokens} tok)
                        </span>
                      )}
                      {msg.promptOptimization.rawText && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRawIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                          }
                          className="text-ink-300 hover:text-white underline ml-0.5"
                        >
                          {expandedRawIds[msg.id] ? "Hide original" : "Original"}
                        </button>
                      )}
                    </div>
                    {expandedRawIds[msg.id] && msg.promptOptimization.rawText && (
                      <div className="text-[11px] text-ink-400 bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-xl px-2.5 py-1.5">
                        <span className="font-semibold text-ink-300">Typed before optimize: </span>
                        {msg.promptOptimization.rawText}
                      </div>
                    )}
                  </div>
                )}

                {msg.attachments.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-2">
                    {msg.attachments.map((file) => {
                      const fileHref = safeHref(file.url);
                      return (
                        <div key={file.id}>
                          {file.kind === "image" && fileHref ? (
                            <img
                              src={fileHref}
                              alt={file.name}
                              className="max-h-48 rounded-xl border border-[var(--line-subtle)] object-contain"
                            />
                          ) : file.kind === "audio" && fileHref ? (
                            <audio controls src={fileHref} className="max-w-xs" />
                          ) : file.kind === "video" && fileHref ? (
                            <video controls src={fileHref} className="max-h-48 rounded-xl" />
                          ) : fileHref ? (
                            <a
                              href={fileHref}
                              download={file.name}
                              rel="noreferrer noopener"
                              className="inline-flex items-center gap-2 text-xs bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-xl px-2.5 py-1.5 hover:bg-[var(--chip-hover)] text-ink-200"
                            >
                              <FileText size={13} />
                              <span className="truncate max-w-[200px]">{file.name}</span>
                              {file.size > 0 && <span className="text-[10px] text-ink-400">{formatBytes(file.size)}</span>}
                            </a>
                          ) : (
                            <div className="inline-flex items-center gap-2 text-xs bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-xl px-2.5 py-1.5 text-ink-200">
                              <FileText size={13} />
                              <span className="truncate max-w-[200px]">{file.name}</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pending Attachment Chips */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((att) => {
            const attachmentHref = safeHref(att.url);
            return (
              <div
                key={att.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--chip-bg)] border border-[var(--line-strong)] text-xs"
              >
                {att.kind === "image" && attachmentHref ? (
                  <img src={attachmentHref} alt={att.name} className="h-6 w-6 rounded object-cover" />
                ) : (
                  <FileText size={13} className="text-ink-400 shrink-0" />
                )}
                <span className="max-w-[160px] truncate text-ink-100">{att.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${att.name}`}
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  className="text-ink-400 hover:text-ink-100"
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Dispatch Mode Switcher (Message vs Task Quality Loop vs Huddle) */}
      {!focusedAgent && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "message" as const, label: "Message Team" },
                { id: "task" as const, label: "Assign Team Task (Quality Loop)" },
                { id: "huddle" as const, label: "Problem Huddle" },
              ]
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setDispatchMode(mode.id)}
                className={cx(
                  "px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors",
                  dispatchMode === mode.id
                    ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                    : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-100",
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>
          {listening && (
            <span className="text-[11px] text-rose-300 font-medium flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse" />
              Listening for voice typing...
            </span>
          )}
        </div>
      )}

      {/* Full Composer Bar: Add Attachments + Textarea + Voice Typing + Conversation Mode / Send */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-surface)]/90 focus-within:border-[var(--color-accent)] focus-within:ring-2 focus-within:ring-[var(--color-accent)]/20 transition-all px-3 py-2 flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          aria-label="Upload team attachments"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void uploadFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          aria-label="Add attachments"
          title="Add attachments (or drag & drop / paste)"
          className="h-8 w-8 shrink-0 rounded-full bevel-btn text-ink-200 hover:text-ink-100 flex items-center justify-center transition-colors"
        >
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={15} />}
        </button>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          rows={1}
          placeholder={
            focusedAgent
              ? `Message or assign task to @${focusedAgent.name}...`
              : dispatchMode === "task"
                ? `Describe an end-to-end task for ${team.name} (runs full Quality Loop)...`
                : dispatchMode === "huddle"
                  ? `Describe a problem for ${team.name} members to gather and solve...`
                  : `Message ${team.name} (@all, @AgentName, or default Orchestrator)...`
          }
          className="flex-1 bg-transparent resize-none max-h-36 py-1 text-sm text-ink-100 placeholder:text-ink-400 focus:outline-none"
        />

        <button
          type="button"
          onClick={toggleVoiceTyping}
          aria-label="Voice typing"
          title={listening ? "Stop voice typing" : "Voice typing (speech-to-text)"}
          className={cx(
            "h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition-colors",
            listening
              ? "bg-rose-500/20 text-rose-300 border border-rose-400/50"
              : "bevel-btn text-ink-300 hover:text-ink-100",
          )}
        >
          {listening ? <MicOff size={15} /> : <Mic size={15} />}
        </button>

        {autoOptimizeMessages && liveOptimization.applied && liveOptimization.savedTokens > 0 && (
          <button
            type="button"
            data-testid="team-optimize-preview-pill"
            onClick={() => setText(liveOptimization.optimizedText)}
            title={`Click to preview token-optimized prompt (${liveOptimization.rawTokens} → ${liveOptimization.optimizedTokens} tok, -${liveOptimization.savingsPct}%):\n${liveOptimization.optimizedText}`}
            className="h-7 px-2 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10.5px] font-medium inline-flex items-center gap-1 hover:bg-emerald-500/25 transition-colors shrink-0"
          >
            <Zap size={10} />
            <span className="tabular-nums">
              -{liveOptimization.savingsPct}% ({liveOptimization.rawTokens}→{liveOptimization.optimizedTokens})
            </span>
          </button>
        )}

        <button
          type="button"
          data-testid="team-auto-optimize-toggle"
          onClick={() =>
            void store.request({
              type: "settings.update",
              patch: { autoOptimizeMessages: !autoOptimizeMessages },
            })
          }
          title={
            autoOptimizeMessages
              ? "Duplicate prompt reduction ON: no prompt paraphrasing; an identical current request may be omitted from conversation history. Security screening still applies. Click to turn off."
              : "Duplicate prompt reduction OFF: no prompt paraphrasing; recent history is included. Security screening still applies. Click to turn on."
          }
          className={cx(
            "h-8 px-2 shrink-0 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 transition-all",
            autoOptimizeMessages
              ? "bg-emerald-500/14 border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/22"
              : "bevel-btn border-transparent text-ink-400 hover:text-ink-200",
          )}
        >
          <Zap size={12} />
          <span className="hidden sm:inline">{autoOptimizeMessages ? "Efficient" : "Full"}</span>
        </button>

        <button
          type="button"
          onClick={() => setVoiceModalOpen(true)}
          aria-label="Open conversation mode"
          title="Conversation Mode (hands-free voice dialogue)"
          className="h-8 w-8 shrink-0 rounded-full bevel-btn text-ink-200 hover:text-ink-100 flex items-center justify-center transition-colors"
        >
          <AudioLines size={15} />
        </button>

        <button
          type="button"
          onClick={() => void sendMessage()}
          disabled={sending || uploading || (!text.trim() && attachments.length === 0)}
          aria-label="Send to team"
          title="Send message or task"
          className={cx(
            "h-8 px-3 shrink-0 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium transition-all",
            text.trim() || attachments.length > 0
              ? "btn-primary-sheen text-white"
              : "bevel-btn text-ink-400 opacity-60 cursor-not-allowed",
          )}
        >
          {sending ? <Loader2 size={13} className="animate-spin" /> : <ArrowUp size={14} />}
          <span>{dispatchMode === "task" && !focusedAgent ? "Run Task" : dispatchMode === "huddle" && !focusedAgent ? "Huddle" : "Send"}</span>
        </button>
      </div>

      {/* Team / Member Conversation Mode Modal */}
      {voiceModalOpen && (
        <TeamVoiceConversationModal
          open={voiceModalOpen}
          onClose={() => setVoiceModalOpen(false)}
          team={team}
          focusedAgent={focusedAgent}
          messages={messages}
          anyMemberWorking={anyMemberWorking}
          onSendVoicePrompt={(spoken) => sendMessage(spoken)}
        />
      )}
    </div>
  );
}

function TeamVoiceConversationModal({
  open,
  onClose,
  team,
  focusedAgent,
  messages,
  anyMemberWorking,
  onSendVoicePrompt,
}: {
  open: boolean;
  onClose: () => void;
  team: AgentTeam;
  focusedAgent?: Agent | null;
  messages: Message[];
  anyMemberWorking: boolean;
  onSendVoicePrompt: (prompt: string) => Promise<void>;
}) {
  const store = useStore();
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [transcript, setTranscript] = useState("");
  const [fallbackPrompt, setFallbackPrompt] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [muted, setMuted] = useState(false);
  const [voiceInfo, setVoiceInfo] = useState("Ready — tap microphone or speak naturally");
  const recRef = useRef<any>(null);
  const pauseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSpokenIdRef = useRef<string | null>(messages[messages.length - 1]?.id ?? null);

  const latestReply = [...messages].reverse().find((m) => m.role === "agent" && m.text.trim());
  const targetLabel = focusedAgent ? focusedAgent.name : team.name;

  const startRecognition = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SR) {
      setSpeechSupported(false);
      setPhase("idle");
      setVoiceInfo("Browser SpeechRecognition unavailable — type below to speak with the team & hear audio replies.");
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
      setVoiceInfo(`Listening for ${targetLabel}...`);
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
          setVoiceInfo(`Sending to ${targetLabel}...`);
          void onSendVoicePrompt(value);
        }
      }, waitMs);
    };
    rec.onerror = (ev: any) => {
      const code = String(ev?.error || "error");
      if (code === "not-allowed" || code === "service-not-allowed") {
        setSpeechSupported(false);
        setVoiceInfo("Microphone permission blocked — use quick prompt below for voice replies.");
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
    if (anyMemberWorking) {
      setPhase("thinking");
      setVoiceInfo(`${targetLabel} is thinking...`);
      return;
    }
    if (latestReply && latestReply.id !== lastSpokenIdRef.current && latestReply.text.trim()) {
      lastSpokenIdRef.current = latestReply.id;
      setPhase("speaking");
      setVoiceInfo(`${latestReply.authorName} is speaking...`);
      speakReply(latestReply.text, {
        voiceName: store.settings.ttsVoice,
        rate: store.settings.ttsSpeed,
      });
      const estMs = Math.min(8_000, Math.max(1_800, latestReply.text.length * 40));
      const timer = setTimeout(() => {
        setPhase("idle");
        setVoiceInfo("Ready");
        if (!muted && speechSupported && open) startRecognition();
      }, estMs);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyMemberWorking, latestReply?.id, latestReply?.text]);

  const submitVoiceFallback = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = fallbackPrompt.trim();
    if (!clean) return;
    setTranscript(clean);
    setFallbackPrompt("");
    setPhase("thinking");
    setVoiceInfo(`Asking ${targetLabel}...`);
    await onSendVoicePrompt(clean);
  };

  return (
    <Modal open={open} onClose={onClose} title={`Conversation Mode · ${targetLabel}`} width="max-w-md">
      <div className="flex flex-col items-center text-center space-y-4 py-2">
        <VoiceOrbCanvas phase={phase} />

        <div>
          <div className="text-sm font-semibold text-ink-100 flex items-center justify-center gap-2">
            {focusedAgent ? (
              <Avatar value={focusedAgent.avatar} size={32} color={focusedAgent.color} status={focusedAgent.status} interactive={false} />
            ) : (
              <Users size={18} className="text-[var(--color-accent-soft)]" />
            )}
            <span>{targetLabel}</span>
            <Badge
              tone={
                phase === "listening"
                  ? "green"
                  : phase === "speaking"
                    ? "purple"
                    : phase === "thinking"
                      ? "yellow"
                      : "neutral"
              }
            >
              {phase}
            </Badge>
          </div>
          <p className="text-xs text-ink-400 mt-1">{voiceInfo}</p>
        </div>

        {(transcript || latestReply?.text) && (
          <div className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3 text-left space-y-2 max-h-40 overflow-y-auto text-xs">
            {transcript && (
              <div>
                <span className="text-ink-400 font-medium">You: </span>
                <span className="text-ink-100">{transcript}</span>
              </div>
            )}
            {latestReply?.text && (
              <div>
                <span className="text-[var(--color-accent-soft)] font-medium">{latestReply.authorName}: </span>
                <span className="text-ink-200 line-clamp-4">{latestReply.text}</span>
              </div>
            )}
          </div>
        )}

        <form onSubmit={(e) => void submitVoiceFallback(e)} className="w-full flex items-center gap-2">
          <Input
            value={fallbackPrompt}
            onChange={(e) => setFallbackPrompt(e.target.value)}
            placeholder={`Speak or type a message/task for ${targetLabel}...`}
            className="flex-1 text-xs"
          />
          <Button type="submit" size="sm" variant="primary" disabled={!fallbackPrompt.trim()}>
            Send
          </Button>
        </form>

        <div className="flex items-center justify-center gap-2 pt-1">
          <Button
            size="sm"
            variant={muted || !speechSupported ? "secondary" : "primary"}
            onClick={() => {
              if (!speechSupported) {
                startRecognition();
                return;
              }
              const nextMuted = !muted;
              setMuted(nextMuted);
              if (nextMuted) {
                try {
                  recRef.current?.stop();
                } catch {
                  // ignore
                }
                if (typeof window !== "undefined" && "speechSynthesis" in window) {
                  window.speechSynthesis.cancel();
                }
                setPhase("idle");
                setVoiceInfo("Muted");
              } else {
                startRecognition();
              }
            }}
          >
            {muted || !speechSupported ? <MicOff size={13} /> : <Mic size={13} />}
            <span>{!speechSupported ? "Speech Input Unavailable" : muted ? "Unmute Mic" : "Listening Active"}</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            End Conversation
          </Button>
        </div>
      </div>
    </Modal>
  );
}
