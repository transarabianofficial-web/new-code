import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Check, Hash, MessageSquare, Plus, Send, UserPlus, Users, X } from "lucide-react";
import type { Conversation } from "@opencrew/contracts";
import { Avatar, Badge, Button, Card, EmptyState, Input, Modal, SectionHeader, StatusDot, Textarea } from "../components/ui";
import { Section3DIcon } from "../components/Bevel3DIcons";
import { useConversationMessages, useStandaloneAgents, useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";
import { Markdown } from "../lib/markdown";

export function TaskRoomsView() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const rooms = useMemo(() => {
    const teamChannelIds = new Set(store.teams.map((team) => team.conversationId));
    return store.conversations
      .filter((conversation) => conversation.kind === "channel" && !conversation.archived && !conversation.teamId && !teamChannelIds.has(conversation.id))
      .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  }, [store.conversations, store.teams]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(store.view.kind === "rooms" ? store.view.conversationId ?? rooms[0]?.id ?? null : rooms[0]?.id ?? null);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Conversation | null>(null);
  const [roomTitle, setRoomTitle] = useState("");
  const [agentIds, setAgentIds] = useState<string[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>(["me"]);
  const [messageDraft, setMessageDraft] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignAgentId, setAssignAgentId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPrompt, setTaskPrompt] = useState("");
  const [savingRoom, setSavingRoom] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedRoomId || !rooms.some((room) => room.id === selectedRoomId)) {
      setSelectedRoomId(rooms[0]?.id ?? null);
    }
  }, [rooms, selectedRoomId]);

  useEffect(() => {
    if (store.view.kind === "rooms" && store.view.conversationId) setSelectedRoomId(store.view.conversationId);
  }, [store.view]);

  const room = rooms.find((conversation) => conversation.id === selectedRoomId);
  const messages = useConversationMessages(room?.id);

  useEffect(() => {
    if (room) void store.request({ type: "conversation.markRead", id: room.id }).catch(() => undefined);
  }, [room?.id, store.request]);
  const roomTasks = useMemo(
    () => store.tasks.filter((task) => task.conversationId === room?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [store.tasks, room?.id],
  );
  const availableHumans = useMemo(() => {
    const humans = store.members.filter((member) => member.kind === "human");
    if (humans.some((member) => member.id === "me")) return humans;
    return [{ id: "me", name: "You", avatar: "🧑‍💻", role: "owner" as const, kind: "human" as const, online: true }, ...humans];
  }, [store.members]);
  const roomAgents = room?.agentIds.map((id) => store.agents.find((agent) => agent.id === id)).filter((agent): agent is NonNullable<typeof agent> => Boolean(agent)) ?? [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, selectedRoomId]);

  const openCreate = () => {
    setEditingRoom(null);
    setRoomTitle("");
    setAgentIds(standaloneAgents.slice(0, 1).map((agent) => agent.id));
    setMemberIds(["me"]);
    setParticipantsOpen(true);
  };

  const openParticipants = () => {
    if (!room) return;
    setEditingRoom(room);
    setRoomTitle(room.title);
    setAgentIds([...room.agentIds]);
    setMemberIds(room.memberIds.length > 0 ? [...room.memberIds] : ["me"]);
    setParticipantsOpen(true);
  };

  const saveRoom = async () => {
    const title = roomTitle.trim();
    if (!title || agentIds.length === 0 || memberIds.length === 0 || savingRoom) return;
    setSavingRoom(true);
    try {
      if (editingRoom) {
        await store.request({ type: "conversation.update", id: editingRoom.id, patch: { title, agentIds, memberIds } });
        setSelectedRoomId(editingRoom.id);
        if (!agentIds.includes(assignAgentId)) setAssignAgentId("");
        store.pushToast("success", `Updated participants in ${title}.`);
      } else {
        const created = await store.request<Conversation>({
          type: "conversation.create",
          input: { kind: "channel", title, agentIds, memberIds },
        });
        setSelectedRoomId(created.id);
        store.setView({ kind: "rooms", conversationId: created.id });
        store.pushToast("success", `Task room “${title}” created.`);
      }
      setParticipantsOpen(false);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : "Could not save task room.");
    } finally {
      setSavingRoom(false);
    }
  };

  const sendMessage = async () => {
    const text = messageDraft.trim();
    if (!room || !text) return;
    setMessageDraft("");
    await store.request({ type: "message.send", conversationId: room.id, text }).catch((error) => {
      store.pushToast("error", error instanceof Error ? error.message : "Could not send message");
    });
  };

  const assignWork = async () => {
    const title = taskTitle.trim();
    const prompt = taskPrompt.trim();
    if (!room || !assignAgentId || !room.agentIds.includes(assignAgentId) || !title || !prompt || assigning) return;
    setAssigning(true);
    try {
      await store.request({
        type: "task.create",
        agentId: assignAgentId,
        conversationId: room.id,
        title,
        prompt,
      });
      setTaskTitle("");
      setTaskPrompt("");
      setAssignOpen(false);
      store.pushToast("success", `Assigned “${title}” to ${store.agents.find((agent) => agent.id === assignAgentId)?.name ?? "agent"}.`);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : "Could not assign the task.");
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col bg-transparent">
      <div className="px-6 pt-6 pb-4">
        <SectionHeader
          icon="tasks"
          title="Task rooms"
          subtitle="Shared conversation spaces for people and agents, with direct task assignment and room-level activity."
          actions={<Button variant="primary" size="sm" onClick={openCreate}><Plus size={14} /> New task room</Button>}
        />
      </div>

      <div className="flex-1 min-h-0 flex border-t border-[var(--line-subtle)]">
        <aside className="w-[250px] sm:w-[290px] shrink-0 border-r border-[var(--line-subtle)] overflow-y-auto p-3 space-y-1.5">
          <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-500">Your rooms · {rooms.length}</div>
          {rooms.map((item) => {
            const active = item.id === room?.id;
            const agentCount = item.agentIds.length;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSelectedRoomId(item.id);
                  setAssignAgentId("");
                  store.setView({ kind: "rooms", conversationId: item.id });
                }}
                className={cx(
                  "w-full text-left flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors",
                  active ? "bevel-card border-[var(--color-accent)]/40" : "border-transparent hover:bg-[var(--chip-bg)]",
                )}
              >
                <span className="h-9 w-9 rounded-xl bevel-tile flex items-center justify-center shrink-0 text-[var(--color-accent-soft)]"><Hash size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-ink-100 truncate">{item.title}</span>
                    {item.unread > 0 && <Badge tone="blue">{item.unread}</Badge>}
                  </span>
                  <span className="mt-1 block text-[10px] text-ink-400 truncate">{item.lastMessagePreview ?? `${agentCount} agents · ${item.memberIds.length} people`}</span>
                  <span className="mt-1 block text-[10px] text-ink-500">{timeAgo(item.lastMessageAt ?? item.createdAt)}</span>
                </span>
              </button>
            );
          })}
          {rooms.length === 0 && (
            <div className="px-2 py-8 text-center text-xs text-ink-500">
              <Users size={22} className="mx-auto mb-2 opacity-60" />
              Create a room and invite the humans and agents who should collaborate.
            </div>
          )}
        </aside>

        {room ? (
          <>
            <section className="flex-1 min-w-0 min-h-0 flex flex-col">
              <header className="h-14 shrink-0 px-4 border-b border-[var(--line-subtle)] flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bevel-tile flex items-center justify-center text-[var(--color-accent-soft)]"><Hash size={16} /></div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-ink-100 truncate">{room.title}</div>
                  <div className="flex items-center gap-2 text-[10px] text-ink-400">
                    <span>{roomAgents.length} agents</span><span>·</span><span>{room.memberIds.length} people</span>
                    {roomAgents.length > 0 && <span className="hidden md:inline">· Room messages notify all participating agents</span>}
                  </div>
                </div>
                <Button size="sm" variant={assignOpen ? "primary" : "secondary"} onClick={() => setAssignOpen((value) => !value)}>
                  <Bot size={13} /> Assign work
                </Button>
                <Button size="icon" variant="ghost" aria-label="Invite people and agents" title="Manage room participants" onClick={openParticipants}>
                  <UserPlus size={15} />
                </Button>
              </header>

              {assignOpen && (
                <div className="shrink-0 border-b border-[var(--line-subtle)] bg-[var(--chip-bg)]/60 p-3">
                  <div className="max-w-4xl mx-auto space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-ink-100">Assign a specific task</div>
                      <button onClick={() => setAssignOpen(false)} aria-label="Close task assignment" className="p-1 text-ink-400 hover:text-ink-100"><X size={14} /></button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-[180px_1fr_1.6fr_auto] gap-2 items-start">
                      <select
                        value={assignAgentId}
                        onChange={(event) => setAssignAgentId(event.target.value)}
                        className="h-9 px-2 rounded-xl bevel-input text-xs text-ink-100"
                      >
                        <option value="">Choose an agent…</option>
                        {roomAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                      </select>
                      <Input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Task title" className="h-9 text-xs" />
                      <Textarea value={taskPrompt} onChange={(event) => setTaskPrompt(event.target.value)} rows={2} placeholder="Describe the work and expected output…" className="text-xs" />
                      <Button size="sm" variant="primary" disabled={!assignAgentId || !room.agentIds.includes(assignAgentId) || !taskTitle.trim() || !taskPrompt.trim() || assigning} onClick={() => void assignWork()}>
                        <Check size={13} /> {assigning ? "Assigning…" : "Assign"}
                      </Button>
                    </div>
                    {roomAgents.length === 0 && <div className="text-[11px] text-amber-300">Invite at least one agent to this room before assigning work.</div>}
                  </div>
                </div>
              )}

              <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 py-5">
                <div className="max-w-4xl mx-auto space-y-5">
                  {messages.map((message) => {
                    const agent = store.agents.find((item) => item.id === message.authorId);
                    const member = store.members.find((item) => item.id === message.authorId);
                    return (
                      <article key={message.id} className="flex items-start gap-2.5">
                        <Avatar value={agent?.avatar ?? member?.avatar ?? "🧑‍💻"} size={30} color={agent?.color} status={agent?.status} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-semibold text-ink-100">{message.authorName}</span>
                            {agent && <Badge tone="purple"><Bot size={10} /> Agent</Badge>}
                            <span className="text-[10px] text-ink-500">{timeAgo(message.createdAt)}</span>
                          </div>
                          <div className="rounded-2xl rounded-tl-md bevel-card px-3.5 py-2.5 text-sm text-ink-200">
                            <Markdown text={message.text} />
                            {message.attachments.length > 0 && <div className="mt-2 text-[11px] text-ink-400">{message.attachments.map((file) => file.name).join(" · ")}</div>}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  {messages.length === 0 && (
                    <EmptyState icon={<MessageSquare size={24} className="text-[var(--color-accent-soft)]" />} title="Start the room conversation" body="Share context for the group or assign a specific task to one agent." />
                  )}
                </div>
              </div>

              <form
                className="shrink-0 p-3 border-t border-[var(--line-subtle)]"
                onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}
              >
                <div className="max-w-4xl mx-auto flex items-end gap-2 rounded-2xl bevel-card p-2">
                  <Textarea
                    value={messageDraft}
                    onChange={(event) => setMessageDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey && store.settings.sendShortcut === "enter") {
                        event.preventDefault();
                        void sendMessage();
                      }
                    }}
                    rows={2}
                    placeholder={roomAgents.length ? "Message the room… all participating agents will receive it" : "Message this room…"}
                    className="min-h-[44px] max-h-36 flex-1 border-0 bg-transparent shadow-none resize-none"
                  />
                  <Button type="submit" variant="primary" size="icon" disabled={!messageDraft.trim()} aria-label="Send room message"><Send size={14} /></Button>
                </div>
              </form>
            </section>

            <aside className="hidden xl:flex w-[270px] shrink-0 border-l border-[var(--line-subtle)] flex-col min-h-0">
              <div className="p-4 border-b border-[var(--line-subtle)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-200"><Users size={14} className="text-[var(--color-accent-soft)]" /> Participants</div>
                <div className="mt-3 space-y-2">
                  {roomAgents.map((agent) => (
                    <div key={agent.id} className="flex items-center gap-2 min-w-0">
                      <Avatar value={agent.avatar} size={26} color={agent.color} status={agent.status} />
                      <span className="min-w-0 flex-1 truncate text-[11px] text-ink-200">{agent.name}</span>
                      <StatusDot status={agent.status} />
                    </div>
                  ))}
                  {availableHumans.filter((member) => room.memberIds.includes(member.id)).map((member) => (
                    <div key={member.id} className="flex items-center gap-2 min-w-0">
                      <Avatar value={member.avatar} size={26} />
                      <span className="min-w-0 flex-1 truncate text-[11px] text-ink-200">{member.name}</span>
                      {member.online && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-4 flex-1 min-h-0 overflow-y-auto">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-semibold text-ink-200">Room tasks <span className="text-ink-500">{roomTasks.length}</span></div>
                  <button onClick={() => setAssignOpen(true)} className="text-[10px] text-[var(--color-accent-soft)] hover:underline">Assign</button>
                </div>
                <div className="space-y-2">
                  {roomTasks.map((task) => {
                    const agent = store.agents.find((item) => item.id === task.agentId);
                    return (
                      <Card key={task.id} className="p-2.5">
                        <div className="flex items-start gap-2">
                          <StatusDot status={task.status} className="mt-1" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-medium text-ink-100 line-clamp-2">{task.title}</div>
                            <div className="text-[10px] text-ink-400 mt-1">{agent?.name ?? "Agent"} · {timeAgo(task.createdAt)}</div>
                            {task.error && <div className="mt-1 text-[10px] text-red-400 line-clamp-2">{task.error}</div>}
                          </div>
                        </div>
                        <div className="mt-2"><Badge tone={task.status === "done" ? "green" : task.status === "failed" ? "red" : task.status === "running" ? "yellow" : "neutral"}>{task.status}</Badge></div>
                      </Card>
                    );
                  })}
                  {roomTasks.length === 0 && <div className="text-[11px] text-ink-500">No tasks assigned in this room yet.</div>}
                </div>
              </div>
            </aside>
          </>
        ) : (
          <div className="flex-1 min-w-0 flex items-center justify-center p-8">
            <EmptyState
              icon={<Section3DIcon name="tasks" size="lg" active />}
              title="Create your first task room"
              body="Invite agents and people, discuss the work together, then assign agents specific tasks in the same shared room."
              action={<Button variant="primary" onClick={openCreate}><Plus size={14} /> New task room</Button>}
            />
          </div>
        )}
      </div>

      <Modal open={participantsOpen} onClose={() => setParticipantsOpen(false)} title={editingRoom ? "Manage room participants" : "Create a task room"} width="max-w-xl">
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-ink-300">Room name</label>
            <Input value={roomTitle} onChange={(event) => setRoomTitle(event.target.value)} placeholder="Product launch planning" className="mt-1.5" autoFocus />
          </div>
          <ParticipantPicker
            title="Invite agents"
            icon={<Bot size={14} />}
            people={standaloneAgents.map((agent) => ({ id: agent.id, name: agent.name, detail: `${agent.role} · ${agent.provider}/${agent.model}`, avatar: agent.avatar, color: agent.color, kind: "agent" as const }))}
            selected={agentIds}
            onToggle={(id) => setAgentIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])}
          />
          <ParticipantPicker
            title="Invite people"
            icon={<Users size={14} />}
            people={availableHumans.map((member) => ({ id: member.id, name: member.name, detail: member.id === "me" ? "You · room owner" : member.role, avatar: member.avatar, kind: "human" as const }))}
            selected={memberIds}
            onToggle={(id) => setMemberIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])}
          />
          <div className="text-[11px] text-ink-500">Room messages are shared with all selected agents. Use “Assign work” to route a distinct task to one agent.</div>
          {(agentIds.length === 0 || memberIds.length === 0) && <div className="text-[11px] text-amber-300">A task room needs at least one agent and one human participant.</div>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setParticipantsOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void saveRoom()} disabled={!roomTitle.trim() || agentIds.length === 0 || memberIds.length === 0 || savingRoom}>
              {savingRoom ? "Saving…" : editingRoom ? "Save participants" : "Create room"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ParticipantPicker({
  title,
  icon,
  people,
  selected,
  onToggle,
}: {
  title: string;
  icon: React.ReactNode;
  people: { id: string; name: string; detail: string; avatar: string; color?: string; kind: "agent" | "human" }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-ink-200">{icon}<span>{title}</span><span className="text-ink-500">{selected.length} selected</span></div>
      <div className="max-h-40 overflow-y-auto rounded-xl border border-[var(--line-subtle)] divide-y divide-[var(--line-subtle)]">
        {people.map((person) => {
          const active = selected.includes(person.id);
          return (
            <button key={person.id} type="button" onClick={() => onToggle(person.id)} className={cx("w-full flex items-center gap-2.5 px-3 py-2 text-left", active ? "bg-[var(--color-accent)]/10" : "hover:bg-[var(--chip-bg)]")}>
              <Avatar value={person.avatar} size={28} color={person.color} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-ink-100 truncate">{person.name}</span>
                <span className="block text-[10px] text-ink-400 truncate">{person.detail}</span>
              </span>
              <span className={cx("h-5 w-5 rounded-md border flex items-center justify-center", active ? "bg-[var(--color-accent)] border-[var(--color-accent)] text-white" : "border-[var(--line-strong)] text-transparent")}><Check size={12} /></span>
            </button>
          );
        })}
        {people.length === 0 && <div className="p-4 text-xs text-ink-500 text-center">No participants available.</div>}
      </div>
    </section>
  );
}
