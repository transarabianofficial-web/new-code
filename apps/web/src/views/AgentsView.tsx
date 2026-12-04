import { useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  Check,
  FolderOpen,
  Globe,
  MessageSquare,
  Pencil,
  Pin,
  Play,
  Plug,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import type { Agent, ProviderId, Skill } from "@opencrew/contracts";
import { PROVIDERS, defaultModelForProvider, defaultSpecializedTasksForRole, modelsForProvider } from "@opencrew/contracts";
import { AgentStage3D, Avatar, AvatarPicker, Badge, Button, Card, EmptyState, Input, Modal, Select, StatusDot, Textarea, Toggle } from "../components/ui";
import { Section3DIcon, SubSectionIcon, type SubIconId } from "../components/Bevel3DIcons";
import { ComposioBrandLogo } from "../components/ComposioBrandLogo";
import { useGsapStagger } from "../components/MotionStudio";
import { useAgentTasks, useStandaloneAgents, useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";

export function AgentsView({ onNew }: { onNew: () => void }) {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = standaloneAgents.find((a) => a.id === selectedId) ?? standaloneAgents[0];
  const listRef = useRef<HTMLDivElement>(null);

  useGsapStagger(listRef, [standaloneAgents.length]);

  return (
    <div className="h-full flex min-w-0">
      <div className="w-[340px] shrink-0 border-r bevel-panel overflow-y-auto flex flex-col">
        <div className="p-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Section3DIcon name="agents" size="md" active />
            <div>
              <h1 className="text-lg font-semibold">Agents</h1>
              <p className="text-xs text-ink-400 mt-0.5">{standaloneAgents.length} standalone crewmates</p>
            </div>
          </div>
          <Button size="sm" variant="primary" onClick={onNew}><Plus size={14} /> New</Button>
        </div>
        <div ref={listRef} className="px-3 pb-4 space-y-1.5 flex-1">
          {standaloneAgents.map((agent) => {
            const activeSkills = agent.skills
              .map((sid) => store.skills.find((s) => s.id === sid))
              .filter((s): s is Skill => Boolean(s));
            const specTasks =
              agent.specializedTasks && agent.specializedTasks.length > 0
                ? agent.specializedTasks
                : defaultSpecializedTasksForRole(agent.role, agent.skills);
            return (
              <button
                key={agent.id}
                data-gsap-card="1"
                data-agent-track="1"
                onClick={() => setSelectedId(agent.id)}
                className={cx(
                  "w-full flex items-start gap-3 p-3 rounded-2xl text-left transition-all border",
                  selected?.id === agent.id
                    ? "bevel-card border-[var(--color-accent)]/45"
                    : "border-transparent hover:bg-[var(--chip-bg)]",
                )}
              >
                <Avatar value={agent.avatar} size={50} color={agent.color} status={agent.status} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold tracking-wide truncate">{agent.name}</span>
                    <StatusDot status={agent.status} />
                    {agent.providerMode !== "pinned" && (
                      <span className="ml-auto text-[9.5px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 shrink-0">
                        Any LLM
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-medium text-ink-200 truncate">{agent.role}</div>
                  <div className="flex flex-wrap gap-1">
                    {activeSkills.slice(0, 2).map((sk) => (
                      <span
                        key={sk.id}
                        className="text-[10px] px-1.5 py-0.5 rounded-md bg-ink-900/80 border border-[var(--line-subtle)] text-ink-300 truncate max-w-[110px]"
                      >
                        {sk.name}
                      </span>
                    ))}
                    {activeSkills.length > 2 && (
                      <span className="text-[10px] text-ink-400 px-1">+{activeSkills.length - 2} skills</span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-ink-500 truncate">
                    {specTasks.length} specialized tasks · runs on {agent.provider}/{agent.model.split("/").pop()}
                  </div>
                </div>
              </button>
            );
          })}
          {standaloneAgents.length === 0 && (
            <EmptyState
              icon={<AgentStage3D value="/avatars/atlas.png" size={120} />}
              title="No standalone agents"
              body="Create a standalone crewmate with a provider, workspace and role — team specialists live under Teams."
              action={<Button variant="primary" onClick={onNew}>Create agent</Button>}
            />
          )}
        </div>
        <div className="p-3 border-t border-[var(--line-subtle)] bg-[var(--surface-1)]/40">
          <button
            type="button"
            onClick={() => store.setView({ kind: "teams" })}
            className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--chip-hover)] text-[11px] text-ink-400 hover:text-ink-200 flex items-center justify-between gap-2 transition-colors"
          >
            <span>Team specialists are managed under Teams</span>
            <span className="text-[var(--color-accent-soft)] font-medium shrink-0">Open Teams →</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {selected ? (
          <AgentDetail agent={selected} />
        ) : (
          <EmptyState
            icon={<AgentStage3D value="/avatars/atlas.png" size={136} />}
            title="Select an agent"
            body="Pick a teammate to rename, manage skills, view cross-chat memory, and configure tools."
          />
        )}
      </div>
    </div>
  );
}

function AgentDetail({ agent }: { agent: Agent }) {
  const store = useStore();
  const tasks = useAgentTasks(agent.id);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(agent.name);
  const [instructions, setInstructions] = useState(agent.instructions);
  const [role, setRole] = useState(agent.role);
  const [liveModels, setLiveModels] = useState<{ id: string; name: string; free?: boolean; openSource?: boolean }[]>([]);
  const [saving, setSaving] = useState(false);

  // Manual & Automatic skill UI state
  const [manualSkillOpen, setManualSkillOpen] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillInstructions, setSkillInstructions] = useState("");
  const [autoGoal, setAutoGoal] = useState("");
  const [generatingSkill, setGeneratingSkill] = useState(false);

  // Persistent Memory state
  const [memoryTopic, setMemoryTopic] = useState("");
  const [memorySummary, setMemorySummary] = useState("");
  const [newTaskInput, setNewTaskInput] = useState("");

  const dirty = instructions !== agent.instructions || role !== agent.role;

  const specializedTasks = useMemo(
    () =>
      agent.specializedTasks && agent.specializedTasks.length > 0
        ? agent.specializedTasks
        : defaultSpecializedTasksForRole(agent.role, agent.skills),
    [agent.specializedTasks, agent.role, agent.skills],
  );

  const includedSkills = useMemo(
    () =>
      agent.skills
        .map((sid) => store.skills.find((s) => s.id === sid))
        .filter((s): s is Skill => Boolean(s)),
    [agent.skills, store.skills],
  );

  useEffect(() => {
    setNameInput(agent.name);
    setEditingName(false);
    setInstructions(agent.instructions);
    setRole(agent.role);
  }, [agent.id, agent.name, agent.instructions, agent.role]);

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

  const modelChoices = useMemo(() => {
    const raw =
      liveModels.length > 0
        ? liveModels
        : modelsForProvider(agent.provider).map((m) => ({
            id: m.id,
            name: m.name,
            free: m.free,
            openSource: m.openSource,
          }));
    return agent.provider === "opencode" ? raw.filter((m) => m.free !== false) : raw;
  }, [liveModels, agent.provider]);

  const memories = useMemo(
    () =>
      store.memories
        .filter((m) => m.agentId === agent.id)
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt)),
    [store.memories, agent.id],
  );

  const commitRename = async () => {
    const clean = nameInput.trim();
    setEditingName(false);
    if (!clean || clean === agent.name) {
      setNameInput(agent.name);
      return;
    }
    await store.request({ type: "agent.update", id: agent.id, patch: { name: clean } });
    store.pushToast("success", `Renamed agent to "${clean}"`);
  };

  const save = async () => {
    setSaving(true);
    await store.request({ type: "agent.update", id: agent.id, patch: { instructions, role } }).catch(() => undefined);
    setSaving(false);
    store.pushToast("success", "Saved agent instructions.");
  };

  const toggleSkillOnAgent = async (skillId: string) => {
    const next = agent.skills.includes(skillId)
      ? agent.skills.filter((s) => s !== skillId)
      : [...agent.skills, skillId];
    await store.request({ type: "agent.update", id: agent.id, patch: { skills: next } });
  };

  const createManualSkill = async () => {
    if (!skillName.trim()) return;
    const created = await store.request<Skill>({
      type: "skill.upsert",
      skill: {
        name: skillName.trim(),
        description: skillDesc.trim() || "Custom teammate skill",
        instructions: skillInstructions.trim() || `Follow ${skillName.trim()} accurately.`,
        targets: ["agents", "claude", "gemini"],
      },
    });
    if (created?.id && !agent.skills.includes(created.id)) {
      await store.request({ type: "agent.update", id: agent.id, patch: { skills: [...agent.skills, created.id] } });
    }
    setSkillName("");
    setSkillDesc("");
    setSkillInstructions("");
    setManualSkillOpen(false);
    store.pushToast("success", `Added skill "${created.name}" to ${agent.name}`);
  };

  const autoGenerateSkill = async () => {
    if (!autoGoal.trim()) return;
    setGeneratingSkill(true);
    try {
      const created = await store.request<Skill>({
        type: "skill.generate",
        goal: autoGoal.trim(),
        agentId: agent.id,
      });
      setAutoGoal("");
      store.pushToast("success", `Auto-generated & attached "${created.name}"`);
    } finally {
      setGeneratingSkill(false);
    }
  };

  const addMemory = async () => {
    if (!memorySummary.trim()) return;
    await store.request({
      type: "memory.upsert",
      entry: {
        agentId: agent.id,
        topic: memoryTopic.trim() || "Preference",
        summary: memorySummary.trim(),
        pinned: true,
      },
    });
    setMemoryTopic("");
    setMemorySummary("");
    store.pushToast("success", `Saved persistent memory for ${agent.name}`);
  };

  const addSpecializedTask = async () => {
    const clean = newTaskInput.trim();
    if (!clean) return;
    const next = Array.from(new Set([...specializedTasks, clean]));
    await store.request({ type: "agent.update", id: agent.id, patch: { specializedTasks: next } });
    setNewTaskInput("");
    store.pushToast("success", `Added specialized task "${clean}"`);
  };

  const removeSpecializedTask = async (taskName: string) => {
    const next = specializedTasks.filter((t) => t !== taskName);
    await store.request({ type: "agent.update", id: agent.id, patch: { specializedTasks: next } });
  };

  const launchSpecializedTask = async (taskName: string) => {
    const conv = store.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agent.id);
    if (!conv) return;
    await store.request({
      type: "task.create",
      agentId: agent.id,
      conversationId: conv.id,
      title: taskName,
      prompt: `Execute your specialized task "${taskName}" for this workspace. Use your active skills (${includedSkills.map((s) => s.name).join(", ") || "all configured skills"}) and report verifiable outputs.`,
    });
    store.setActiveConversationId(conv.id);
    store.setView({ kind: "chat", conversationId: conv.id });
    store.pushToast("success", `Launched "${taskName}" with ${agent.name}`);
  };

  const browserAttached = agent.mcpServers.includes("mcp_browser");
  const higgsfieldAttached = agent.mcpServers.includes("mcp_higgsfield");
  const connectedApps = store.composio.toolkits.filter((t) => t.connected && t.enabled);
  const universalMode = agent.providerMode !== "pinned";

  return (
    <div className="max-w-3xl mx-auto p-8 space-y-6">
      {/* Header + 3D Stage + Inline Rename */}
      <div data-agent-track="1" className="flex items-center gap-6">
        <AgentStage3D value={agent.avatar} size={138} color={agent.color} status={agent.status} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {editingName ? (
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void commitRename();
                }}
              >
                <Input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="h-8 text-base font-semibold w-52"
                  autoFocus
                  onBlur={() => void commitRename()}
                />
                <Button type="submit" size="sm" variant="primary"><Check size={13} /></Button>
              </form>
            ) : (
              <>
                <h2 className="text-xl font-semibold truncate">{agent.name}</h2>
                <button
                  onClick={() => setEditingName(true)}
                  title="Rename agent"
                  className="h-7 w-7 rounded-lg hover:bg-[var(--chip-hover)] flex items-center justify-center text-ink-400 hover:text-ink-100"
                >
                  <Pencil size={13} />
                </button>
              </>
            )}
            <StatusDot status={agent.status} />
            <span className="text-xs text-ink-400">{agent.status}</span>
          </div>
          <p className="text-sm font-medium text-ink-200 mt-0.5">{agent.role}</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <Badge tone={universalMode ? "green" : "neutral"}>
              {universalMode ? "Universal · Any Provider" : `Pinned · ${agent.provider}`}
            </Badge>
            <Badge tone="purple">{agent.provider} / {agent.model}</Badge>
            <Badge tone="blue">{includedSkills.length} skills</Badge>
            <Badge>{specializedTasks.length} specialized tasks</Badge>
            {browserAttached && <Badge tone="green"><Globe size={10} /> Virtual Browser</Badge>}
            {higgsfieldAttached && <Badge tone="yellow"><Sparkles size={10} /> Higgsfield MCP</Badge>}
            {connectedApps.length > 0 && <Badge tone="blue"><Plug size={10} /> {connectedApps.length} Composio</Badge>}
          </div>
          {connectedApps.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {connectedApps.slice(0, 10).map((app) => (
                <button
                  key={app.slug}
                  onClick={() => store.setView({ kind: "composio" })}
                  className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-[11px] text-ink-200"
                >
                  <ComposioBrandLogo slug={app.slug} name={app.name} category={app.category} size={16} className="rounded-md" />
                  <span>{app.name}</span>
                </button>
              ))}
              {connectedApps.length > 10 && (
                <button
                  onClick={() => store.setView({ kind: "composio" })}
                  className="text-[11px] text-[var(--color-accent-soft)] hover:underline px-1"
                >
                  +{connectedApps.length - 10} more
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const conv = store.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agent.id);
              if (conv) {
                store.setActiveConversationId(conv.id);
                store.setView({ kind: "chat" });
              }
            }}
          >
            <MessageSquare size={13} /> Chat
          </Button>
          {agent.status === "working" || agent.status === "queued" ? (
            <Button size="sm" variant="danger" onClick={() => void store.request({ type: "agent.stop", id: agent.id })}>
              <Square size={12} /> Stop
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => void store.request({ type: "agent.start", id: agent.id })}>
              <Play size={12} /> Resume
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (confirm(`Remove ${agent.name}?`)) void store.request({ type: "agent.delete", id: agent.id });
            }}
          >
            <Trash2 size={13} />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <InfoCard label="Workspace" value={agent.workspacePath || "Not created"} icon={<SubSectionIcon name="workspace" size="xs" />} />
        <InfoCard label="Queued" value={String(tasks.filter((t) => t.status === "queued" || t.status === "running").length)} icon={<SubSectionIcon name="active" size="xs" />} />
        <InfoCard label="Last active" value={agent.lastActiveAt ? timeAgo(agent.lastActiveAt) : "Never"} icon={<SubSectionIcon name="runs" size="xs" />} />
      </div>

      {/* Specialization: Included Skills & Specialized Tasks */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-300 flex items-center gap-2">
              <SubSectionIcon name="sparkles" size="xs" />
              <span>Specialization, Included Skills &amp; Specialized Tasks</span>
            </h3>
            <p className="text-xs text-ink-400 mt-0.5">
              What {agent.name} specializes in — launch specialized tasks directly or customize skills in Skill Factory.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => store.setView({ kind: "skills" })} className="shrink-0">
            <SubSectionIcon name="skills-mcp" size="xs" /> Open Skill Factory
          </Button>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
            Included Skills ({includedSkills.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {includedSkills.map((skill) => {
              const cat = skill.category;
              const iconName: SubIconId =
                cat === "engineering"
                  ? "engineering"
                  : cat === "design"
                    ? "design"
                    : cat === "research"
                      ? "insights"
                      : cat === "social"
                        ? "social"
                        : cat === "automation"
                          ? "automation"
                          : cat === "security"
                            ? "server-general"
                            : "skills-mcp";
              return (
                <div
                  key={skill.id}
                  className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-[var(--color-accent)]/12 border border-[var(--color-accent)]/35 text-xs min-w-0"
                >
                  <SubSectionIcon name={iconName} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ink-100 leading-tight truncate">{skill.name}</div>
                    <div className="text-[11px] text-ink-400 truncate mt-0.5">{skill.description}</div>
                  </div>
                </div>
              );
            })}
            {includedSkills.length === 0 && (
              <p className="text-xs text-ink-500 sm:col-span-2">No skills attached yet — enable skills below or assign from Skill Factory.</p>
            )}
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-[var(--line-subtle)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
            Specialized Tasks ({specializedTasks.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {specializedTasks.map((taskLabel) => (
              <div
                key={taskLabel}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-xs"
              >
                <Zap size={12} className="text-amber-400 shrink-0" />
                <span className="flex-1 truncate text-ink-100 font-medium" title={taskLabel}>{taskLabel}</span>
                <button
                  onClick={() => void launchSpecializedTask(taskLabel)}
                  title={`Launch "${taskLabel}"`}
                  className="px-2 h-6 rounded-lg bg-[var(--color-accent)]/20 hover:bg-[var(--color-accent)]/35 text-[var(--color-accent-soft)] text-[10.5px] font-medium inline-flex items-center gap-1 shrink-0"
                >
                  <Play size={10} /> Run
                </button>
                <button
                  onClick={() => void removeSpecializedTask(taskLabel)}
                  title="Remove specialized task"
                  className="p-1 rounded hover:bg-[var(--chip-hover)] text-ink-500 hover:text-rose-400"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addSpecializedTask();
            }}
            className="flex items-center gap-2 pt-1"
          >
            <Input
              value={newTaskInput}
              onChange={(e) => setNewTaskInput(e.target.value)}
              placeholder={`Add a specialized task for ${agent.name} (e.g., Security diff audit, E2E Playwright triage)…`}
              className="flex-1 h-8 text-xs"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newTaskInput.trim()}>
              <Plus size={12} /> Add task
            </Button>
          </form>
        </div>
      </Card>

      {/* Identity, Provider-Agnostic Runtime & Instructions */}
      <Card className="p-5 space-y-4">
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <SubSectionIcon name="pool" size="xs" />
              <span>Provider-Agnostic Runtime</span>
            </div>
            <p className="text-[11px] text-ink-300 mt-0.5">
              Not dedicated to any single provider. Switch across OpenCode, Gemini CLI, Claude Code, Codex, Qwen, OpenRouter, Ollama, LM Studio, or ACP anytime — AGENTS.md, CLAUDE.md, and GEMINI.md stay in sync.
            </p>
          </div>
          <div className="flex items-center gap-1 bg-ink-950/60 p-1 rounded-xl border border-[var(--line-subtle)] shrink-0">
            {(
              [
                { mode: "any", label: "Universal (Any)" },
                { mode: "pinned", label: "Pinned" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.mode}
                type="button"
                onClick={() => void store.request({ type: "agent.update", id: agent.id, patch: { providerMode: opt.mode } })}
                className={cx(
                  "px-2.5 h-6 rounded-lg text-[11px] transition-colors",
                  (agent.providerMode ?? "any") === opt.mode
                    ? "bg-[var(--color-accent)] text-white font-medium"
                    : "text-ink-400 hover:text-ink-100",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs font-medium text-ink-300 flex items-center gap-2 mb-2">
            <SubSectionIcon name="agent" size="xs" />
            <span>Cute 3D Agent Icon</span>
          </label>
          <AvatarPicker
            value={agent.avatar}
            onChange={(nextAvatar) =>
              void store.request({ type: "agent.update", id: agent.id, patch: { avatar: nextAvatar } })
            }
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Active Provider CLI / engine</label>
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
          label="Virtual Browser tool (auto-connect)"
          description="Give this agent live DOM reading, clicks, screenshots, and web browsing."
          checked={browserAttached}
          onChange={(v) => {
            const next = v
              ? Array.from(new Set([...agent.mcpServers, "mcp_browser"]))
              : agent.mcpServers.filter((idVal) => idVal !== "mcp_browser");
            void store.request({ type: "agent.update", id: agent.id, patch: { mcpServers: next } });
          }}
        />
        <Toggle
          label="Auto-approve tool calls"
          description="Let this agent run commands and edit workspace files without waiting for approval."
          checked={agent.autoApprove}
          onChange={(v) => void store.request({ type: "agent.update", id: agent.id, patch: { autoApprove: v } })}
        />
        <div>
          <label className="text-xs font-medium text-ink-300">Role</label>
          <Input value={role} onChange={(e) => setRole(e.target.value)} className="mt-1.5" />
        </div>
        <div>
          <label className="text-xs font-medium text-ink-300">Instructions</label>
          <Textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={5}
            placeholder="Describe how this teammate should work, what it owns, and what good output looks like."
            className="mt-1.5"
          />
          <p className="text-[11px] text-ink-500 mt-1.5">Written to {agent.instructionFile} alongside active skills &amp; persistent memory.</p>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" size="sm" disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save instructions"}
          </Button>
        </div>
      </Card>

      {/* Skills: Toggle, Manual Add & Automatic Generation */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-300 flex items-center gap-2">
              <SubSectionIcon name="skills-mcp" size="xs" />
              <span>Skill Factory Library ({agent.skills.length} active on {agent.name})</span>
            </h3>
            <p className="text-xs text-ink-400 mt-0.5">
              Toggle skills from Skill Factory, add a new manual skill, or auto-generate one from any goal.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => store.setView({ kind: "skills" })}>
              Open Skill Factory ›
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setManualSkillOpen(true)}>
              <Plus size={13} /> Add manual skill
            </Button>
          </div>
        </div>

        {/* Auto-generate skill bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void autoGenerateSkill();
          }}
          className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)]"
        >
          <Wand2 size={14} className="text-[var(--color-accent-soft)] shrink-0 ml-1" />
          <Input
            value={autoGoal}
            onChange={(e) => setAutoGoal(e.target.value)}
            placeholder="Describe a skill to auto-generate (e.g., Export Canva social banners & post to Slack)…"
            className="flex-1 h-8 text-xs"
          />
          <Button type="submit" size="sm" variant="primary" disabled={!autoGoal.trim() || generatingSkill}>
            {generatingSkill ? "Generating…" : "Auto-generate"}
          </Button>
        </form>

        <div className="flex flex-wrap gap-2">
          {store.skills.map((skill) => {
            const active = agent.skills.includes(skill.id);
            return (
              <button
                key={skill.id}
                onClick={() => void toggleSkillOnAgent(skill.id)}
                title={skill.description}
                className={cx(
                  "px-3 py-1.5 rounded-xl text-xs border transition-all flex items-center gap-1.5",
                  active
                    ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)]/45 text-ink-100 font-medium"
                    : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                )}
              >
                {active && <Check size={11} className="text-[var(--color-accent-soft)]" />}
                <span>{skill.name}</span>
                {!skill.builtin && <span className="text-[10px] text-emerald-400">custom</span>}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Cross-Conversation Persistent Memory */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-300 flex items-center gap-2">
              <SubSectionIcon name="memory" size="xs" />
              <span>Persistent Memory Across Conversations ({memories.length})</span>
            </h3>
            <p className="text-xs text-ink-400 mt-0.5">
              Automatically remembered from past chats (including single-turn topics before auto-cleanup) and injected into new conversations.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addMemory();
          }}
          className="grid grid-cols-[140px_1fr_auto] gap-2"
        >
          <Input
            value={memoryTopic}
            onChange={(e) => setMemoryTopic(e.target.value)}
            placeholder="Topic"
            className="h-8 text-xs"
          />
          <Input
            value={memorySummary}
            onChange={(e) => setMemorySummary(e.target.value)}
            placeholder="Add persistent context or preference for this agent to remember…"
            className="h-8 text-xs"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={!memorySummary.trim()}>
            Save memory
          </Button>
        </form>

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {memories.map((mem) => (
            <div key={mem.id} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink-100">{mem.topic}</span>
                  <span className="text-[10px] text-ink-500">{timeAgo(mem.updatedAt)}</span>
                </div>
                <p className="text-ink-300 mt-0.5 leading-relaxed">{mem.summary}</p>
              </div>
              <button
                onClick={() =>
                  void store.request({
                    type: "memory.upsert",
                    entry: { ...mem, pinned: !mem.pinned },
                  })
                }
                title={mem.pinned ? "Unpin memory" : "Pin memory"}
                className={cx("p-1 rounded hover:bg-[var(--chip-hover)]", mem.pinned ? "text-amber-400" : "text-ink-500")}
              >
                <Pin size={12} />
              </button>
              <button
                onClick={() => void store.request({ type: "memory.delete", id: mem.id })}
                title="Delete memory"
                className="p-1 rounded hover:bg-[var(--chip-hover)] text-ink-500 hover:text-rose-400"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {memories.length === 0 && (
            <p className="text-xs text-ink-500">No memories stored yet — talk to {agent.name} or add a preference above.</p>
          )}
        </div>
      </Card>

      {/* Recent Tasks */}
      <Card className="p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-300 flex items-center gap-2 mb-3">
          <SubSectionIcon name="runs" size="xs" />
          <span>Recent tasks</span>
        </h3>
        <div className="space-y-1">
          {tasks.slice(0, 8).map((task) => (
            <div key={task.id} className="flex items-center gap-2.5 py-1.5">
              <StatusDot status={task.status} />
              <span className="text-sm text-ink-200 truncate flex-1">{task.title}</span>
              <span className="text-[11px] text-ink-500">{timeAgo(task.createdAt)}</span>
              <Badge tone={task.status === "done" ? "green" : task.status === "failed" ? "red" : task.status === "running" ? "yellow" : "neutral"}>
                {task.status}
              </Badge>
            </div>
          ))}
          {tasks.length === 0 && <p className="text-sm text-ink-400">No tasks yet.</p>}
        </div>
      </Card>

      {/* Manual Skill Modal */}
      <Modal open={manualSkillOpen} onClose={() => setManualSkillOpen(false)} title="Add manual skill" width="max-w-md">
        <div className="space-y-3.5">
          <div>
            <label className="text-xs text-ink-300">Skill name</label>
            <Input value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder="e.g., Brand Design QA" className="mt-1" autoFocus />
          </div>
          <div>
            <label className="text-xs text-ink-300">Short description</label>
            <Input value={skillDesc} onChange={(e) => setSkillDesc(e.target.value)} placeholder="What this skill achieves" className="mt-1" />
          </div>
          <div>
            <label className="text-xs text-ink-300">Instructions</label>
            <Textarea
              value={skillInstructions}
              onChange={(e) => setSkillInstructions(e.target.value)}
              rows={5}
              placeholder="Step-by-step instructions injected into agent prompt & AGENTS.md"
              className="mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setManualSkillOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={!skillName.trim()} onClick={() => void createManualSkill()}>
              Save &amp; attach skill
            </Button>
          </div>
        </div>
      </Modal>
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
