import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, CheckCircle2, ChevronDown, Clock, AlertCircle, Mic, MicOff } from "lucide-react";
import { Avatar, Badge, EmptyState, SectionHeader } from "../components/ui";
import { Section3DIcon } from "../components/Bevel3DIcons";
import { cx, timeAgo } from "../lib/format";
import { isTeamOnlyAgent, useStandaloneAgents, useStore } from "../lib/store";

export function ThreadsView() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [selectedAgentId, setSelectedAgentId] = useState<string>(standaloneAgents[0]?.id ?? "");
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!selectedAgentId && standaloneAgents[0]) setSelectedAgentId(standaloneAgents[0].id);
  }, [selectedAgentId, standaloneAgents]);

  const selectedAgent = standaloneAgents.find((a) => a.id === selectedAgentId) ?? standaloneAgents[0];

  const threads = useMemo(() => {
    const teamChannelIds = new Set(store.teams.map((t) => t.conversationId));
    return store.conversations
      .filter((c) => {
        if (c.archived || c.kind === "channel" || c.teamId || teamChannelIds.has(c.id)) return false;
        const ag = store.agents.find((a) => a.id === c.agentIds[0]);
        if (c.kind === "dm" && isTeamOnlyAgent(ag)) return false;
        return true;
      })
      .map((conv) => {
        const agent = store.agents.find((a) => a.id === conv.agentIds[0]);
        const msgs = store.messages.filter((m) => m.conversationId === conv.id);
        const lastMsg = msgs[msgs.length - 1];
        const stoppedEarly = Boolean(lastMsg?.role === "agent" && lastMsg.stoppedEarly);
        const needsYou = stoppedEarly || conv.unread > 0 || agent?.status === "error";
        const working = agent?.status === "working" || agent?.status === "queued";
        const status: "needs-you" | "working" | "answered" | "new" = working
          ? "working"
          : needsYou
            ? "needs-you"
            : lastMsg?.role === "agent"
              ? "answered"
              : "new";
        return { conv, agent, lastMsg, status };
      })
      .sort((a, b) => (b.conv.lastMessageAt ?? b.conv.createdAt).localeCompare(a.conv.lastMessageAt ?? a.conv.createdAt));
  }, [store.conversations, store.agents, store.messages]);

  const needsYouList = threads.filter((t) => t.status === "needs-you" || t.status === "answered");
  const allOther = threads.filter((t) => !needsYouList.includes(t));

  const submit = async () => {
    if (!selectedAgent || !prompt.trim() || sending) return;
    setSending(true);
    const text = prompt.trim();
    setPrompt("");
    try {
      const created = await store.request<{ conversation: { id: string } }>({
        type: "thread.create",
        agentId: selectedAgent.id,
        text,
      });
      if (created?.conversation?.id) {
        store.setActiveConversationId(created.conversation.id);
        store.setView({ kind: "chat", conversationId: created.conversation.id });
      }
    } finally {
      setSending(false);
    }
  };

  const toggleVoice = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SR) {
      store.pushToast("info", "Speech recognition is not supported in this browser.");
      return;
    }
    const rec = new SR();
    rec.lang = store.settings.dictationLanguage === "auto" ? navigator.language || "en-US" : store.settings.dictationLanguage;
    rec.interimResults = true;
    rec.onresult = (ev: any) => {
      const transcript = Array.from(ev.results as ArrayLike<any>)
        .map((r: any) => r[0]?.transcript ?? "")
        .join(" ");
      setPrompt(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const openThread = (convId: string) => {
    store.setActiveConversationId(convId);
    store.setView({ kind: "chat", conversationId: convId });
  };

  return (
    <div className="h-full overflow-y-auto bg-transparent">
      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        <SectionHeader
          icon="threads"
          title="Threads"
          subtitle="Dispatch quick tasks to any teammate and track threads that need your input."
        />

        {/* Top quick composer */}
        <div className="relative rounded-2xl bevel-card px-3 py-2 flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setAgentMenuOpen((v) => !v)}
              className="flex items-center gap-2 h-8 px-2.5 rounded-xl bg-ink-800 border border-ink-700 hover:border-ink-600 text-xs font-medium text-ink-100"
            >
              {selectedAgent && <Avatar value={selectedAgent.avatar} size={18} color={selectedAgent.color} />}
              <span className="max-w-[160px] truncate uppercase tracking-wide">{selectedAgent?.name ?? "Select agent"}</span>
              <ChevronDown size={13} className="text-ink-400" />
            </button>
            {agentMenuOpen && (
              <div className="absolute left-0 top-10 z-30 w-60 rounded-xl border border-ink-700 glass-popover p-1.5 shadow-2xl">
                {standaloneAgents.map((agent) => (
                  <button
                    key={agent.id}
                    onClick={() => {
                      setSelectedAgentId(agent.id);
                      setAgentMenuOpen(false);
                    }}
                    className={cx(
                      "w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left",
                      agent.id === selectedAgent?.id ? "bg-ink-700/70 text-ink-100" : "text-ink-300 hover:bg-ink-800",
                    )}
                  >
                    <Avatar value={agent.avatar} size={22} color={agent.color} status={agent.status} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{agent.name}</div>
                      <div className="text-[10px] text-ink-400 truncate">{agent.provider}/{agent.model}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder="What do you want done?"
            className="flex-1 bg-transparent text-sm text-ink-100 placeholder:text-ink-400 focus:outline-none px-1"
          />

          <button
            onClick={toggleVoice}
            aria-label="Dictate"
            className={cx(
              "h-8 w-8 rounded-full flex items-center justify-center transition-colors",
              listening ? "bg-rose-500/20 text-rose-300" : "text-ink-400 hover:text-ink-100 hover:bg-ink-800",
            )}
          >
            {listening ? <MicOff size={15} /> : <Mic size={15} />}
          </button>

          <button
            onClick={() => void submit()}
            disabled={!prompt.trim() || !selectedAgent || sending}
            aria-label="Send thread"
            className={cx(
              "h-8 w-8 rounded-full flex items-center justify-center transition-colors",
              prompt.trim() && selectedAgent
                ? "bg-[var(--color-accent)] text-white hover:opacity-90"
                : "bg-ink-800 text-ink-500",
            )}
          >
            <ArrowUp size={15} />
          </button>
        </div>

        {/* Needs you section */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-300">
            <span>Needs you</span>
            <span className="text-ink-500">{needsYouList.length}</span>
          </div>
          {needsYouList.length > 0 ? (
            <div className="rounded-xl border border-ink-800 bg-ink-900 divide-y divide-ink-800/70">
              {needsYouList.map(({ conv, agent, lastMsg, status }) => (
                <button
                  key={conv.id}
                  onClick={() => openThread(conv.id)}
                  className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-ink-800/50 transition-colors first:rounded-t-xl last:rounded-b-xl"
                >
                  {status === "needs-you" ? (
                    <AlertCircle size={15} className="text-amber-400 shrink-0" />
                  ) : (
                    <CheckCircle2 size={15} className="text-sky-400 shrink-0" />
                  )}
                  <span className="flex-1 text-sm text-ink-200 truncate">
                    {conv.lastMessagePreview || lastMsg?.text || conv.title}
                  </span>
                  <Badge tone={status === "needs-you" ? "yellow" : "blue"}>
                    {status === "needs-you" ? (conv.unread > 0 ? `${conv.unread} unread` : "Needs reply") : "Answered"}
                  </Badge>
                  <span className="text-[11px] text-ink-500 shrink-0 hidden sm:inline">{timeAgo(conv.lastMessageAt ?? conv.createdAt)}</span>
                  {agent && <Avatar value={agent.avatar} size={22} color={agent.color} status={agent.status} />}
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-ink-800 px-4 py-6 text-center text-xs text-ink-400">
              Nothing waiting on you right now.
            </div>
          )}
        </section>

        {/* Working / Other threads */}
        {allOther.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-300">
              <span>All threads</span>
              <span className="text-ink-500">{allOther.length}</span>
            </div>
            <div className="rounded-xl border border-ink-800 bg-ink-900 divide-y divide-ink-800/70">
              {allOther.map(({ conv, agent, status }) => (
                <button
                  key={conv.id}
                  onClick={() => openThread(conv.id)}
                  className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-ink-800/50 transition-colors first:rounded-t-xl last:rounded-b-xl"
                >
                  {status === "working" ? (
                    <Clock size={15} className="text-amber-400 animate-spin shrink-0" />
                  ) : (
                    <Section3DIcon name="threads" size="xs" />
                  )}
                  <span className="flex-1 text-sm text-ink-200 truncate">{conv.title}</span>
                  <Badge tone={status === "working" ? "yellow" : "neutral"}>{status === "working" ? "Working" : "Idle"}</Badge>
                  <span className="text-[11px] text-ink-500 shrink-0">{timeAgo(conv.lastMessageAt ?? conv.createdAt)}</span>
                  {agent && <Avatar value={agent.avatar} size={22} color={agent.color} status={agent.status} />}
                </button>
              ))}
            </div>
          </section>
        )}

        {threads.length === 0 && (
          <EmptyState
            icon={<Section3DIcon name="threads" size="lg" active />}
            title="No threads yet"
            body="Ask any agent a question above to kick off your first thread."
          />
        )}
      </div>
    </div>
  );
}
