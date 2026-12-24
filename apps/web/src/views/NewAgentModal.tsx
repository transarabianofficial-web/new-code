import { useEffect, useRef, useState } from "react";
import { Plus, X, Zap } from "lucide-react";
import type { ProviderId, Skill } from "@opencrew/contracts";
import { PROVIDERS, defaultModelForProvider, defaultSpecializedTasksForRole, modelsForProvider } from "@opencrew/contracts";
import { AGENT_AVATARS, AgentStage3D, AvatarPicker, Badge, Button, Input, Modal, Select, Textarea } from "../components/ui";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { useStandaloneAgents, useStore } from "../lib/store";

function nextAgentDefaultName(existing: { name: string }[]): string {
  const used = new Set(existing.map((a) => a.name.trim().toUpperCase()));
  let idx = 1;
  while (used.has(`AGENT ${String(idx).padStart(2, "0")}`)) idx += 1;
  return `AGENT ${String(idx).padStart(2, "0")}`;
}

const ROLES = [
  "AI teammate",
  "Frontend engineer",
  "Backend engineer",
  "Full-stack engineer",
  "Code reviewer",
  "Researcher",
  "Reverse engineer",
  "DevOps engineer",
  "Technical writer",
];

interface LiveModelOption {
  id: string;
  name: string;
  free?: boolean;
  openSource?: boolean;
  description?: string;
}

export function NewAgentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<string>(AGENT_AVATARS[0]!.path);
  const [color, setColor] = useState<string>(AGENT_AVATARS[0]!.accent);
  const [role, setRole] = useState("AI teammate");
  const [provider, setProvider] = useState<ProviderId>("opencode");
  const [providerMode, setProviderMode] = useState<"any" | "pinned">("any");
  const [model, setModel] = useState("opencode/big-pickle");
  const [liveModels, setLiveModels] = useState<LiveModelOption[]>([]);
  const [instructions, setInstructions] = useState("");
  const [acpCommand, setAcpCommand] = useState("");
  const [skills, setSkills] = useState<string[]>(["skill_code_review", "skill_browser"]);
  const [specializedTasks, setSpecializedTasks] = useState<string[]>(() =>
    defaultSpecializedTasksForRole("AI teammate", ["skill_code_review", "skill_browser"]),
  );
  const [tasksCustomized, setTasksCustomized] = useState(false);
  const [newTaskDraft, setNewTaskDraft] = useState("");
  const [customSkillName, setCustomSkillName] = useState("");
  const [customSkillInstructions, setCustomSkillInstructions] = useState("");
  const [workSchedule, setWorkSchedule] = useState("");
  const [scheduledPrompt, setScheduledPrompt] = useState("");
  const [creating, setCreating] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setName(nextAgentDefaultName(standaloneAgents));
    const used = new Set(standaloneAgents.map((a) => a.avatar));
    const nextAvatar =
      AGENT_AVATARS.find((opt) => !used.has(opt.path))?.path ??
      AGENT_AVATARS[standaloneAgents.length % AGENT_AVATARS.length]!.path;
    setAvatar(nextAvatar);
    setColor(AGENT_AVATARS.find((opt) => opt.path === nextAvatar)?.accent ?? AGENT_AVATARS[0]!.accent);
    setRole("AI teammate");
    setProvider("opencode");
    setProviderMode("any");
    setModel("opencode/big-pickle");
    setInstructions("");
    setSkills(["skill_code_review", "skill_browser"]);
    setSpecializedTasks(defaultSpecializedTasksForRole("AI teammate", ["skill_code_review", "skill_browser"]));
    setTasksCustomized(false);
    setNewTaskDraft("");
    setCustomSkillName("");
    setCustomSkillInstructions("");
    setWorkSchedule("");
    setScheduledPrompt("");
  }, [open, standaloneAgents]);

  useEffect(() => {
    if (!tasksCustomized) {
      setSpecializedTasks(defaultSpecializedTasksForRole(role, skills));
    }
  }, [role, skills, tasksCustomized]);

  const { request } = store;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void request<{ models: LiveModelOption[] }>({ type: "models.list", provider })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.models)) setLiveModels(res.models);
      })
      .catch(() => {
        if (!cancelled) setLiveModels([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, provider, request]);

  const staticModels = modelsForProvider(provider);
  const rawModelOptions: LiveModelOption[] =
    liveModels.length > 0
      ? liveModels
      : staticModels.map((m) => ({
          id: m.id,
          name: m.name,
          free: m.free,
          openSource: m.openSource,
          description: m.description,
        }));
  const modelOptions = provider === "opencode" ? rawModelOptions.filter((m) => m.free !== false) : rawModelOptions;

  const providerInfo = PROVIDERS.find((p) => p.id === provider);
  const providerStatus = store.server?.providers.find((p) => p.provider === provider);
  const selectedModelInfo = modelOptions.find((m) => m.id === model);

  const create = async () => {
    if (!name.trim()) return;
    const schedule = workSchedule.trim();
    if (schedule && (!/^(?:(?:[01]?\d|2[0-3]):[0-5]\d|@every\s+[1-9]\d*[mh])$/i.test(schedule) || !scheduledPrompt.trim())) {
      store.pushToast("error", "Scheduled work needs a valid HH:MM or @every interval and a task prompt.");
      return;
    }
    setCreating(true);
    try {
      const assignedSkills = [...skills];
      if (customSkillName.trim()) {
        const existing = store.skills.find((skill) => skill.name.trim().toLowerCase() === customSkillName.trim().toLowerCase());
        const saved = existing ?? await store.request<Skill>({
          type: "skill.upsert",
          skill: {
            name: customSkillName.trim(),
            description: "Custom skill created while configuring an agent.",
            instructions: customSkillInstructions.trim() || `Apply the ${customSkillName.trim()} skill carefully and report concrete results.`,
            targets: ["agents", "claude", "gemini"],
          },
        });
        if (saved?.id && !assignedSkills.includes(saved.id)) assignedSkills.push(saved.id);
      }
      const [acpBin, ...acpRest] = acpCommand.trim().split(/\s+/).filter(Boolean);
      await store.request({
        type: "agent.create",
        input: {
          name: name.trim(),
          role,
          avatar,
          color,
          provider,
          providerMode,
          model,
          specializedTasks,
          instructions,
          skills: assignedSkills,
          workSchedule: schedule ? { schedule, prompt: scheduledPrompt.trim() } : undefined,
          acpCommand: provider === "acp" ? acpBin : undefined,
          acpArgs: provider === "acp" ? acpRest : undefined,
        },
      });
      onClose();
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : "Could not create the agent.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New AI teammate" width="max-w-xl">
      <div className="space-y-4">
        <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[var(--chip-bg)] border border-[var(--line-subtle)]">
          <AgentStage3D value={avatar} size={90} color={color} />
          <div className="flex-1 grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-ink-300">Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="AGENT 07" className="mt-1" autoFocus />
            </div>
            <div>
              <label className="text-xs font-medium text-ink-300">Role</label>
              <Select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1 w-full">
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-ink-300 block mb-1.5">Avatar &amp; outfit</label>
          <AvatarPicker
            value={avatar}
            onChange={(nextAvatar) => {
              setAvatar(nextAvatar);
              const preset = AGENT_AVATARS.find((item) => item.path === nextAvatar);
              if (preset) setColor(preset.accent);
            }}
          />
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)] px-3 py-2">
            <div>
              <div className="text-xs font-medium text-ink-200">Agent color</div>
              <div className="text-[11px] text-ink-400">Personalizes the avatar glow and identity accents.</div>
            </div>
            <input
              aria-label="Agent color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-12 rounded-lg border border-[var(--line-strong)] bg-transparent p-1 cursor-pointer"
            />
          </div>
        </div>

        <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <SubSectionIcon name="pool" size="xs" />
              <span>Universal Multi-Provider Teammate</span>
            </div>
            <p className="text-[11px] text-ink-300">
              Agents are never locked to one model provider — choose a starting engine below and switch providers anytime in chat.
            </p>
          </div>
          <div className="flex gap-1 bg-ink-950/60 p-0.5 rounded-lg border border-[var(--line-subtle)] text-[11px]">
            <button
              type="button"
              onClick={() => setProviderMode("any")}
              className={`px-2 h-6 rounded-md ${providerMode === "any" ? "bg-[var(--color-accent)] text-white font-medium" : "text-ink-400"}`}
            >
              Any provider
            </button>
            <button
              type="button"
              onClick={() => setProviderMode("pinned")}
              className={`px-2 h-6 rounded-md ${providerMode === "pinned" ? "bg-[var(--color-accent)] text-white font-medium" : "text-ink-400"}`}
            >
              Pinned
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-ink-300">Starting Provider / CLI</label>
              {providerStatus && (
                <Badge tone={providerStatus.installed ? "green" : "neutral"}>
                  {providerStatus.installed ? providerStatus.version ?? "ready" : "not installed"}
                </Badge>
              )}
            </div>
            <Select
              value={provider}
              onChange={(e) => {
                const next = e.target.value as ProviderId;
                setProvider(next);
                setLiveModels([]);
                setModel(defaultModelForProvider(next));
              }}
              className="mt-1.5 w-full"
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <p className="text-[11px] text-ink-500 mt-1">{providerInfo?.installHint}</p>
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Model</label>
            <Select value={model} onChange={(e) => setModel(e.target.value)} className="mt-1.5 w-full">
              {modelOptions.length === 0 && <option value="default">default</option>}
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.free ? " · free" : ""}
                  {m.openSource ? " · OSS" : ""}
                </option>
              ))}
            </Select>
            {selectedModelInfo?.description ? (
              <p className="text-[11px] text-emerald-400 mt-1">{selectedModelInfo.description}</p>
            ) : (
              provider === "opencode" && <p className="text-[11px] text-emerald-400 mt-1">Free models need no account.</p>
            )}
          </div>
        </div>

        {provider === "acp" && (
          <div>
            <label className="text-xs font-medium text-ink-300">ACP agent command</label>
            <Input
              value={acpCommand}
              onChange={(e) => setAcpCommand(e.target.value)}
              placeholder="qwen --acp   or   goose acp   or   npx -y rea-agents@latest mcp"
              className="mt-1.5"
            />
            <p className="text-[11px] text-ink-500 mt-1">Any Agent Client Protocol agent. The first word is the binary, the rest are args.</p>
          </div>
        )}

        <div>
          <label className="text-xs font-medium text-ink-300">Instructions</label>
          <Textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={2}
            placeholder="Own the web app. Keep components small, test your changes, and report what you shipped."
            className="mt-1.5"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
            <SubSectionIcon name="skills-mcp" size="xs" />
            <span>Included Skills ({skills.length} selected from Skill Factory)</span>
          </label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {store.skills.map((skill) => {
              const active = skills.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => setSkills((prev) => (active ? prev.filter((s) => s !== skill.id) : [...prev, skill.id]))}
                  className={`px-2.5 h-7 rounded-full text-xs border transition-colors ${active ? "bg-[var(--color-accent)]/15 border-[var(--color-accent)]/40 text-[var(--color-accent-soft)]" : "bg-ink-900 border-ink-700 text-ink-400 hover:text-ink-200"}`}
                >
                  {skill.name}
                </button>
              );
            })}
          </div>
          <div className="mt-3 border-t border-[var(--line-subtle)] pt-3 space-y-2">
            <div className="text-[11px] font-medium text-ink-300">Create a custom skill for this agent</div>
            <div className="grid grid-cols-2 gap-2">
              <Input value={customSkillName} onChange={(e) => setCustomSkillName(e.target.value)} placeholder="Skill name" className="h-8 text-xs" />
              <Input value={customSkillInstructions} onChange={(e) => setCustomSkillInstructions(e.target.value)} placeholder="Instructions (optional)" className="h-8 text-xs" />
            </div>
            <p className="text-[10px] text-ink-500">The skill will be saved to Skill Factory and assigned when this teammate is created.</p>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
            <SubSectionIcon name="sparkles" size="xs" />
            <span>Specialized Tasks ({specializedTasks.length})</span>
          </label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {specializedTasks.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-xs bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-ink-200"
              >
                <Zap size={10} className="text-amber-400" />
                <span>{t}</span>
                <button
                  type="button"
                  onClick={() => {
                    setTasksCustomized(true);
                    setSpecializedTasks((prev) => prev.filter((item) => item !== t));
                  }}
                  className="text-ink-500 hover:text-rose-400 ml-0.5"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5">
            <Input
              value={newTaskDraft}
              onChange={(e) => setNewTaskDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newTaskDraft.trim()) {
                  e.preventDefault();
                  setTasksCustomized(true);
                  setSpecializedTasks((prev) => Array.from(new Set([...prev, newTaskDraft.trim()])));
                  setNewTaskDraft("");
                }
              }}
              placeholder="Add custom specialized task…"
              className="h-7 text-xs flex-1"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!newTaskDraft.trim()}
              onClick={() => {
                setTasksCustomized(true);
                setSpecializedTasks((prev) => Array.from(new Set([...prev, newTaskDraft.trim()])));
                setNewTaskDraft("");
              }}
            >
              <Plus size={12} /> Add
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line-strong)] bg-[var(--chip-bg)] p-3 space-y-2.5">
          <div className="text-xs font-semibold text-ink-200">Optional scheduled work</div>
          <div className="grid grid-cols-[150px_1fr] gap-2">
            <Input
              value={workSchedule}
              onChange={(e) => setWorkSchedule(e.target.value)}
              placeholder="09:00 or @every 1h"
              className="h-8 text-xs font-mono"
            />
            <Textarea
              value={scheduledPrompt}
              onChange={(e) => setScheduledPrompt(e.target.value)}
              rows={2}
              placeholder="What should this agent do on schedule?"
              className="text-xs"
            />
          </div>
          <p className="text-[10px] text-ink-500">Runs on the OpenCrew server’s local clock. Supports daily HH:MM or @every intervals such as @every 30m.</p>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void create()} disabled={!name.trim() || creating}>
            {creating ? "Creating…" : "Create teammate"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
