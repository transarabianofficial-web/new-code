import { useEffect, useState } from "react";
import type { ProviderId } from "@opencrew/contracts";
import { PROVIDERS, OPENCODE_FREE_MODELS, modelsForProvider } from "@opencrew/contracts";
import { Button, Input, Modal, Select, Textarea } from "../components/ui";
import { useStore } from "../lib/store";

const ROLES = ["AI teammate", "Frontend engineer", "Backend engineer", "Full-stack engineer", "Code reviewer", "Researcher", "Reverse engineer", "DevOps engineer", "Technical writer"];

export function NewAgentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const [name, setName] = useState("");
  const [role, setRole] = useState("AI teammate");
  const [provider, setProvider] = useState<ProviderId>("opencode");
  const [model, setModel] = useState("opencode/big-pickle");
  const [instructions, setInstructions] = useState("");
  const [acpCommand, setAcpCommand] = useState("");
  const [skills, setSkills] = useState<string[]>(["skill_code_review", "skill_browser"]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setRole("AI teammate");
    setProvider("opencode");
    setModel("opencode/big-pickle");
    setInstructions("");
    setSkills(["skill_code_review", "skill_browser"]);
  }, [open]);

  const modelOptions = modelsForProvider(provider);
  const providerInfo = PROVIDERS.find((p) => p.id === provider);

  const create = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const [acpBin, ...acpRest] = acpCommand.trim().split(/\s+/).filter(Boolean);
      await store.request({
        type: "agent.create",
        input: {
          name: name.trim(),
          role,
          provider,
          model,
          instructions,
          skills,
          acpCommand: provider === "acp" ? acpBin : undefined,
          acpArgs: provider === "acp" ? acpRest : undefined,
        },
      });
      onClose();
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New AI teammate" width="max-w-xl">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Atlas" className="mt-1.5" autoFocus />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Role</label>
            <Select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1.5 w-full">
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Provider</label>
            <Select value={provider} onChange={(e) => {
              const next = e.target.value as ProviderId;
              setProvider(next);
              const first = modelsForProvider(next)[0];
              setModel(first?.id ?? "default");
            }} className="mt-1.5 w-full">
              {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <p className="text-[11px] text-ink-500 mt-1">{providerInfo?.installHint}</p>
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Model</label>
            <Select value={model} onChange={(e) => setModel(e.target.value)} className="mt-1.5 w-full">
              {modelOptions.length === 0 && <option value="default">default</option>}
              {modelOptions.map((m) => <option key={m.id} value={m.id}>{m.name}{m.free ? " · free" : ""}</option>)}
            </Select>
            {provider === "opencode" && <p className="text-[11px] text-emerald-400 mt-1">Free models need no account.</p>}
          </div>
        </div>

        {provider === "acp" && (
          <div>
            <label className="text-xs font-medium text-ink-300">ACP agent command</label>
            <Input value={acpCommand} onChange={(e) => setAcpCommand(e.target.value)} placeholder="goose acp   or   npx -y rea-agents@latest mcp" className="mt-1.5" />
            <p className="text-[11px] text-ink-500 mt-1">Any Agent Client Protocol agent. The first word is the binary, the rest are args.</p>
          </div>
        )}

        <div>
          <label className="text-xs font-medium text-ink-300">Instructions</label>
          <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={4}
            placeholder="Own the web app. Keep components small, test your changes, and report what you shipped."
            className="mt-1.5" />
        </div>

        <div>
          <label className="text-xs font-medium text-ink-300">Skills</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {store.skills.map((skill) => {
              const active = skills.includes(skill.id);
              return (
                <button key={skill.id}
                  onClick={() => setSkills((prev) => active ? prev.filter((s) => s !== skill.id) : [...prev, skill.id])}
                  className={`px-2.5 h-7 rounded-full text-xs border transition-colors ${active ? "bg-[var(--color-accent)]/15 border-[var(--color-accent)]/40 text-[var(--color-accent-soft)]" : "bg-ink-900 border-ink-700 text-ink-400 hover:text-ink-200"}`}>
                  {skill.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void create()} disabled={!name.trim() || creating}>
            {creating ? "Creating…" : "Create teammate"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
