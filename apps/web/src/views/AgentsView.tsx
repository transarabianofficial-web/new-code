import { useEffect, useState } from "react";
import { FolderOpen, MessageSquare, Play, Plus, Square, Trash2, Zap } from "lucide-react";
import type { Agent, ProviderId } from "@opencrew/contracts";
import { PROVIDERS, defaultModelForProvider, modelsForProvider } from "@opencrew/contracts";
import { Avatar, AvatarPicker, Badge, Button, Card, EmptyState, Select, StatusDot, Toggle } from "../components/ui";
import { useAgentTasks, useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";

export function AgentsView({ onNew }: { onNew: () => void }) {
  const store = useStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = store.agents.find((a) => a.id === selectedId) ?? store.agents[0];

  return (
    <div className="h-full flex min-w-0">
      <div className="w-[340px] shrink-0 border-r border-ink-800 overflow-y-auto">
        <div className="p-5 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">Agents</h1>
            <p className="text-xs text-ink-400 mt-0.5">{store.agents.length} persistent teammates</p>
          </div>
          <Button size="sm" variant="primary" onClick={onNew}><Plus size={14} /> New</Button>
        </div>
        <div className="px-3 pb-4 space-y-1">
          {store.agents.map((agent) => (
            <button key={agent.id} onClick={() => setSelectedId(agent.id)}
              className={cx("w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition-colors", selected?.id === agent.id ? "bg-ink-800" : "hover:bg-ink-800/50")}>
              <Avatar value={agent.avatar} size={38} color={agent.color} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-medium truncate">{agent.name}</span>
                  <StatusDot status={agent.status} />
                </div>
                <div className="text-xs text-ink-400 truncate">{agent.role}</div>
                <div className="text-[11px] text-ink-500 truncate">{agent.provider}/{agent.model}</div>
              </div>
            </button>
          ))}
          {store.agents.length === 0 && (
            <EmptyState icon={<Avatar value="/avatars/atlas.png" size={60} />} title="No agents" body="Create a teammate with a provider, a workspace and a role." action={<Button variant="primary" onClick={onNew}>Create agent</Button>} />
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {selected ? <AgentDetail agent={selected} /> : <EmptyState icon={<Avatar value="/avatars/atlas.png" size={64} />} title="Select an agent" body="Pick a teammate to see its workspace, queue and settings." />}
      </div>
    </div>
  );
}

function AgentDetail({ agent }: { agent: Agent }) {
  const store = useStore();
  const tasks = useAgentTasks(agent.id);
  const [instructions, setInstructions] = useState(agent.instructions);
  const [role, setRole] = useState(agent.role);
  const [liveModels, setLiveModels] = useState<{ id: string; name: string; free?: boolean; openSource?: boolean }[]>([]);
  const [saving, setSaving] = useState(false);
  const dirty = instructions !== agent.instructions || role !== agent.role;

  useEffect(() => {
    setInstructions(agent.instructions);
    setRole(agent.role);
  }, [agent.id, agent.instructions, agent.role]);

  const { request } = store;
  useEffect(() => {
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
  }, [agent.provider, request]);

  const modelChoices =
    liveModels.length > 0
      ? liveModels
      : modelsForProvider(agent.provider).map((m) => ({ id: m.id, name: m.name, free: m.free, openSource: m.openSource }));

  const save = async () => {
    setSaving(true);
    await store.request({ type: "agent.update", id: agent.id, patch: { instructions, role } }).catch(() => undefined);
    setSaving(false);
  };

  return (
    <div className="max-w-3xl mx-auto p-8 space-y-6">
      <div className="flex items-start gap-4">
        <Avatar value={agent.avatar} size={56} color={agent.color} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold">{agent.name}</h2>
            <StatusDot status={agent.status} />
            <span className="text-xs text-ink-400">{agent.status}</span>
          </div>
          <p className="text-sm text-ink-400 mt-0.5">{agent.role}</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <Badge tone="purple">{agent.provider}</Badge>
            <Badge>{agent.model}</Badge>
            {agent.skills.map((skill) => <Badge key={skill} tone="blue">{skill.replace("skill_", "").replace(/_/g, " ")}</Badge>)}
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => {
            const conv = store.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agent.id);
            if (conv) { store.setActiveConversationId(conv.id); store.setView({ kind: "chat" }); }
          }}><MessageSquare size={13} /> Chat</Button>
          {agent.status === "working" || agent.status === "queued" ? (
            <Button size="sm" variant="danger" onClick={() => void store.request({ type: "agent.stop", id: agent.id })}><Square size={12} /> Stop</Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => void store.request({ type: "agent.start", id: agent.id })}><Play size={12} /> Resume</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Remove ${agent.name}?`)) void store.request({ type: "agent.delete", id: agent.id }); }}><Trash2 size={13} /></Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <InfoCard label="Workspace" value={agent.workspacePath || "Not created"} icon={<FolderOpen size={14} />} />
        <InfoCard label="Queued" value={String(tasks.filter((t) => t.status === "queued" || t.status === "running").length)} icon={<Zap size={14} />} />
        <InfoCard label="Last active" value={agent.lastActiveAt ? timeAgo(agent.lastActiveAt) : "Never"} icon={<Play size={14} />} />
      </div>

      <Card className="p-5 space-y-4">
        <div>
          <label className="text-xs font-medium text-ink-300 block mb-2">3D Agent Icon</label>
          <AvatarPicker
            value={agent.avatar}
            onChange={(nextAvatar) =>
              void store.request({ type: "agent.update", id: agent.id, patch: { avatar: nextAvatar } })
            }
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Provider CLI / runtime</label>
            <Select
              value={agent.provider}
              onChange={(e) => {
                const next = e.target.value as ProviderId;
                void store.request({
                  type: "agent.update",
                  id: agent.id,
                  patch: { provider: next, model: defaultModelForProvider(next) },
                });
              }}
              className="mt-1.5 w-full"
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Model</label>
            <Select
              value={agent.model}
              onChange={(e) => void store.request({ type: "agent.update", id: agent.id, patch: { model: e.target.value } })}
              className="mt-1.5 w-full"
            >
              {!modelChoices.some((m) => m.id === agent.model) && <option value={agent.model}>{agent.model}</option>}
              {modelChoices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}{m.free ? " · free" : ""}{m.openSource ? " · OSS" : ""}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <Toggle
          label="Auto-approve tool calls"
          description="Let this agent run commands and edit workspace files without waiting for approval."
          checked={agent.autoApprove}
          onChange={(v) => void store.request({ type: "agent.update", id: agent.id, patch: { autoApprove: v } })}
        />
        <div>
          <label className="text-xs font-medium text-ink-300">Role</label>
          <input value={role} onChange={(e) => setRole(e.target.value)}
            className="mt-1.5 w-full h-9 px-3 rounded-lg bg-ink-900 border border-ink-700 text-sm focus:outline-none focus:border-[var(--color-accent)]" />
        </div>
        <div>
          <label className="text-xs font-medium text-ink-300">Instructions</label>
          <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={6}
            placeholder="Describe how this teammate should work, what it owns, and what good output looks like."
            className="mt-1.5 w-full px-3 py-2 rounded-lg bg-ink-900 border border-ink-700 text-sm resize-none focus:outline-none focus:border-[var(--color-accent)]" />
          <p className="text-[11px] text-ink-500 mt-1.5">Written to {agent.instructionFile} in the workspace before each run.</p>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" size="sm" disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save instructions"}</Button>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-400 mb-3">Recent tasks</h3>
        <div className="space-y-1">
          {tasks.slice(0, 8).map((task) => (
            <div key={task.id} className="flex items-center gap-2.5 py-1.5">
              <StatusDot status={task.status} />
              <span className="text-sm text-ink-200 truncate flex-1">{task.title}</span>
              <span className="text-[11px] text-ink-500">{timeAgo(task.createdAt)}</span>
              <Badge tone={task.status === "done" ? "green" : task.status === "failed" ? "red" : task.status === "running" ? "yellow" : "neutral"}>{task.status}</Badge>
            </div>
          ))}
          {tasks.length === 0 && <p className="text-sm text-ink-400">No tasks yet.</p>}
        </div>
      </Card>
    </div>
  );
}

function InfoCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <Card className="p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] text-ink-400">{icon} {label}</div>
      <div className="text-sm text-ink-100 mt-1 truncate" title={value}>{value}</div>
    </Card>
  );
}
