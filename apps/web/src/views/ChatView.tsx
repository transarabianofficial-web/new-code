import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, ChevronRight, CornerDownRight, FileText, Paperclip, Play, Send, Square, Terminal, Globe, Search, Pencil, CheckCircle2, AlertCircle, Loader2, Zap, MoreHorizontal } from "lucide-react";
import type { Agent, AgentStep, Message } from "@opencrew/contracts";
import { Avatar, Badge, Button, EmptyState, IconButton, StatusDot, Textarea } from "../components/ui";
import { Markdown } from "../lib/markdown";
import { useStore, useConversationMessages } from "../lib/store";
import { clock, cx, timeAgo, tokens, usd } from "../lib/format";

export function ChatView() {
  const store = useStore();
  const conversation = store.conversations.find((c) => c.id === store.activeConversationId);
  const agent = store.agents.find((a) => a.id === conversation?.agentIds[0]);
  const messages = useConversationMessages(conversation?.id);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const isWorking = agent?.status === "working" || agent?.status === "queued";
  const tasks = store.tasks.filter((t) => t.agentId === agent?.id && (t.status === "queued" || t.status === "running"));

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

  const send = async () => {
    const value = text.trim();
    if (!value) return;
    setText("");
    setReplyTo(null);
    await store.request({ type: "message.send", conversationId: conversation.id, text: value, replyTo: replyTo?.id }).catch(() => undefined);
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

  return (
    <div className="h-full flex flex-col min-w-0">
      <header className="h-14 shrink-0 border-b border-ink-800 px-5 flex items-center gap-3 glass">
        {agent ? <Avatar value={agent.avatar} size={32} color={agent.color} /> : <div className="h-8 w-8 rounded-xl bg-ink-800 flex items-center justify-center"><Bot size={16} /></div>}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold truncate">{conversation.title}</h1>
            {agent && <StatusDot status={agent.status} />}
            {agent && <span className="text-xs text-ink-400">{agent.status}</span>}
          </div>
          <div className="text-[11px] text-ink-400 truncate">
            {agent ? `${agent.provider}/${agent.model} · ${agent.workspacePath}` : "Channel"}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {tasks.length > 0 && <Badge tone="yellow"><Loader2 size={11} className="animate-spin" /> {tasks.length} in queue</Badge>}
          {isWorking && agent && (
            <Button size="sm" variant="danger" onClick={() => void store.request({ type: "agent.stop", id: agent.id })}>
              <Square size={12} /> Stop
            </Button>
          )}
          <IconButton label="Agent details" onClick={() => store.setView({ kind: "agents" })}>
            <MoreHorizontal size={16} />
          </IconButton>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-5 py-6 space-y-6">
          {messages.length === 0 && (
            <div className="text-center py-16">
              <Avatar value={agent?.avatar ?? "🤖"} size={56} color={agent?.color} />
              <h2 className="mt-4 text-lg font-semibold">{agent?.name ?? conversation.title}</h2>
              <p className="text-sm text-ink-400 mt-1 max-w-md mx-auto">
                {agent?.role ?? "AI teammate"}. Messages queue while it works, and it keeps its workspace between sessions.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {["What can you do?", "Review this repo", "Create a plan for my project"].map((suggestion) => (
                  <button key={suggestion} onClick={() => setText(suggestion)} className="px-3 h-8 rounded-full border border-ink-700 bg-ink-850 text-xs text-ink-300 hover:text-ink-100 hover:border-ink-600 transition-colors">
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message) => (
            <MessageBlock key={message.id} message={message} agent={agent} onReply={() => setReplyTo(message)} onKeepWorking={() => void store.request({ type: "keep-working", messageId: message.id })} />
          ))}
        </div>
      </div>

      <div className="shrink-0 border-t border-ink-800 bg-ink-900/80 glass px-5 py-4">
        <div className="max-w-3xl mx-auto">
          {replyTo && (
            <div className="mb-2 flex items-center gap-2 text-xs text-ink-400 bg-ink-850 border border-ink-800 rounded-lg px-3 py-2">
              <CornerDownRight size={12} />
              <span className="truncate">Replying to {replyTo.authorName}: {replyTo.text.slice(0, 80)}</span>
              <button className="ml-auto text-ink-400 hover:text-ink-100" onClick={() => setReplyTo(null)}>✕</button>
            </div>
          )}
          <div className="rounded-2xl border border-ink-700 bg-ink-850 focus-within:border-[var(--color-accent)] transition-colors">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              placeholder={isWorking ? `${agent?.name ?? "Agent"} is working — your message will queue` : `Message ${agent?.name ?? "the crew"}`}
              className="border-0 bg-transparent focus:ring-0 rounded-2xl px-4 pt-3 text-[15px]"
            />
            <div className="flex items-center gap-2 px-3 pb-2.5">
              <IconButton label="Attach file"><Paperclip size={15} /></IconButton>
              <span className="text-[11px] text-ink-500">
                {store.settings.sendShortcut === "enter" ? "Enter to send · Shift+Enter for newline" : "⌘/Ctrl+Enter to send"}
              </span>
              <div className="ml-auto flex items-center gap-2">
                {isWorking && <span className="text-[11px] text-amber-300 flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> working</span>}
                <Button variant="primary" size="sm" onClick={() => void send()} disabled={!text.trim()}>
                  <Send size={13} /> Send
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MessageBlock({ message, agent, onReply, onKeepWorking }: { message: Message; agent?: Agent; onReply: () => void; onKeepWorking: () => void }) {
  const isUser = message.role === "user";
  const [showSteps, setShowSteps] = useState(true);
  const settings = useStore().settings;
  const visibleSteps = settings.showAgentSteps ? message.steps : [];

  return (
    <div className={cx("flex gap-3 fade-in", isUser && "flex-row-reverse")}>
      <div className="shrink-0">
        {isUser ? <Avatar value="🧑‍💻" size={32} /> : <Avatar value={agent?.avatar ?? "🤖"} size={32} color={agent?.color} />}
      </div>
      <div className={cx("min-w-0 max-w-[85%]", isUser && "flex flex-col items-end")}>
        <div className={cx("flex items-center gap-2 mb-1", isUser && "flex-row-reverse")}>
          <span className="text-xs font-semibold text-ink-200">{message.authorName}</span>
          <span className="text-[10px] text-ink-500">{clock(message.createdAt)}</span>
          {message.editedAt && <span className="text-[10px] text-ink-500">edited</span>}
        </div>

        {!isUser && visibleSteps.length > 0 && (
          <div className="mb-2 w-full">
            <button onClick={() => setShowSteps((v) => !v)} className="flex items-center gap-1.5 text-[11px] text-ink-400 hover:text-ink-200 mb-1.5">
              <ChevronRight size={12} className={cx("transition-transform", showSteps && "rotate-90")} />
              {message.steps.length} steps
              {message.usage && <span className="text-ink-500">· {tokens(message.usage.inputTokens + message.usage.outputTokens)} tokens · {usd(message.usage.costUsd)}</span>}
            </button>
            {showSteps && (
              <div className="space-y-0">
                {visibleSteps.map((step) => <StepRow key={step.id} step={step} />)}
              </div>
            )}
          </div>
        )}

        <div className={cx("rounded-2xl px-4 py-2.5", isUser ? "bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/25 rounded-tr-md" : "bg-ink-850 border border-ink-800 rounded-tl-md")}>
          {message.text ? <Markdown text={message.text} /> : !isUser ? <span className="text-sm text-ink-400 flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Working…</span> : null}
          {message.attachments.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {message.attachments.map((file) => (
                <div key={file.id} className="flex items-center gap-2 text-xs bg-ink-900 border border-ink-700 rounded-lg px-2.5 py-1.5">
                  <FileText size={13} className="text-ink-400" />
                  <span className="truncate">{file.name}</span>
                  <span className="text-ink-500">{file.kind}</span>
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

        <div className="mt-1 flex items-center gap-1 opacity-0 hover:opacity-100 transition-opacity">
          <button onClick={onReply} className="text-[11px] text-ink-500 hover:text-ink-200 px-1.5 py-0.5">Reply</button>
          {Object.entries(message.reactions).map(([emoji, members]) => (
            <span key={emoji} className="text-[11px] bg-ink-800 border border-ink-700 rounded-full px-1.5 py-0.5">{emoji} {members.length}</span>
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
