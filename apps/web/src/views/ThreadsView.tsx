import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, CheckCircle2, Clock, AlertCircle, Mic, MicOff } from "lucide-react";
import { Avatar, Badge, Button, EmptyState, SectionHeader, Select } from "../components/ui";
import { Section3DIcon } from "../components/Bevel3DIcons";
import { cx, timeAgo } from "../lib/format";
import { makeThreadCreateRequest, resolveThreadAgentId } from "../lib/thread-agent-selection";
import { isTeamOnlyAgent, useStandaloneAgents, useStore } from "../lib/store";

export function ThreadsView() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [selectedAgentId, setSelectedAgentId] = useState<string>(standaloneAgents[0]?.id ?? "");
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);

  const availableAgentIds = standaloneAgents.map((agent) => agent.id);
  const activeAgentId = resolveThreadAgentId(availableAgentIds, selectedAgentId);

  useEffect(() => {
    if (selectedAgentId !== activeAgentId) setSelectedAgentId(activeAgentId);
  }, [selectedAgentId, activeAgentId]);

  const selectedAgent = standaloneAgents.find((agent) => agent.id === activeAgentId);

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
      const created = await store.request<{ conversation: { id: string } }>(makeThreadCreateRequest(selectedAgent.id, text));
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
          subtitle="Dispatch quick tasks to standalone agents and track threads that need your input."
        />

        {/* Top quick composer */}
        <div className="relative rounded-2xl bevel-card px-3 py-2 flex items-center gap-2">
          <div className="flex shrink-0 items-center gap-2">
            {selectedAgent && <Avatar value={selectedAgent.avatar} size={22} color={selectedAgent.color} status={selectedAgent.status} />}
            <Select
              aria-label="Select an agent for this thread"
              title={selectedAgent ? `${selectedAgent.name} · ${selectedAgent.provider}/${selectedAgent.model}` : "Select an agent for this thread"}
              value={selectedAgent?.id ?? ""}
              onChange={(event) => setSelectedAgentId(resolveThreadAgentId(availableAgentIds, event.target.value))}
              disabled={standaloneAgents.length === 0}
              className="h-8 w-28 max-w-[38vw] text-xs font-medium uppercase tracking-wide sm:w-36 sm:max-w-[180px] md:w-44 md:max-w-[190px]"
            >
              {standaloneAgents.length === 0 ? (
                <option value="">No standalone agents</option>
              ) : (
                standaloneAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} · {agent.provider}/{agent.model}
                  </option>
                ))
              )}
            </Select>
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
        {standaloneAgents.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-ink-700 px-4 py-3 text-xs text-ink-300">
            <span>Threads need a standalone agent. Team specialists are launched through their team workflows.</span>
            <Button size="sm" variant="secondary" onClick={() => store.setView({ kind: "agents" })}>
              Open Agents
            </Button>
          </div>
        )}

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
            body="Choose a standalone agent above and send a task to kick off your first thread."
          />
        )}
      </div>
    </div>
  );
}
