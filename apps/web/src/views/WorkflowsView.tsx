import { useState } from "react";
import { Check, Clock, GitBranch, Play, Plus, ShieldCheck, Sparkles, Trash2, X, Zap } from "lucide-react";
import type { Workflow, WorkflowStep } from "@opencrew/contracts";
import { Badge, Button, Card, EmptyState, Input, Modal, Textarea } from "../components/ui";
import { useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";

export function WorkflowsView() {
  const store = useStore();
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Workflow | null>(null);
  const waitingRuns = store.workflowRuns.filter((r) => r.status === "waiting-approval");

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-semibold">Workflows</h1>
            <p className="text-sm text-ink-400 mt-1">Chain agents, models and approval steps into repeatable processes.</p>
          </div>
          <Button variant="primary" onClick={() => setCreating(true)}><Plus size={14} /> New workflow</Button>
        </div>

        {waitingRuns.length > 0 && (
          <Card className="p-4 mb-6 border-violet-500/30 bg-violet-500/5">
            <div className="flex items-center gap-2 text-sm font-medium text-violet-200"><ShieldCheck size={16} /> Waiting for your approval</div>
            <div className="mt-3 space-y-2">
              {waitingRuns.map((run) => {
                const workflow = store.workflows.find((w) => w.id === run.workflowId);
                return (
                  <div key={run.id} className="flex items-center gap-3 bg-ink-900/60 rounded-lg px-3 py-2.5">
                    <span className="text-lg">{workflow?.icon ?? "⚡"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm">{workflow?.name ?? run.workflowId}</div>
                      <div className="text-xs text-ink-400">{run.log.at(-1)?.stepTitle}</div>
                    </div>
                    <Button size="sm" variant="primary" onClick={() => void store.request({ type: "workflow.approve", runId: run.id, approved: true })}><Check size={13} /> Approve</Button>
                    <Button size="sm" variant="danger" onClick={() => void store.request({ type: "workflow.approve", runId: run.id, approved: false })}><X size={13} /> Reject</Button>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {store.workflows.map((workflow) => (
            <Card key={workflow.id} className="p-5 hover:border-ink-600 transition-colors">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-ink-800 border border-ink-700 flex items-center justify-center text-xl">{workflow.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{workflow.name}</h3>
                    {workflow.schedule && <Badge tone="blue"><Clock size={10} /> {workflow.schedule}</Badge>}
                  </div>
                  <p className="text-xs text-ink-400 mt-0.5">{workflow.description}</p>
                </div>
                <Button size="icon" variant="ghost" onClick={() => void store.request({ type: "workflow.delete", id: workflow.id })}><Trash2 size={14} /></Button>
              </div>

              <div className="mt-4 flex items-center gap-1.5 flex-wrap">
                {workflow.steps.map((step, index) => (
                  <div key={step.id} className="flex items-center gap-1.5">
                    <span className={cx("inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] border", step.kind === "approval" ? "bg-violet-500/10 border-violet-500/25 text-violet-300" : "bg-ink-800 border-ink-700 text-ink-300")}>
                      {step.kind === "approval" ? <ShieldCheck size={10} /> : <Zap size={10} />}
                      {step.title}
                    </span>
                    {index < workflow.steps.length - 1 && <span className="text-ink-600">→</span>}
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center gap-2">
                <Button size="sm" variant="primary" onClick={() => void store.request({ type: "workflow.run", id: workflow.id })}><Play size={12} /> Run</Button>
                <Button size="sm" variant="secondary" onClick={() => setSelected(workflow)}>Edit</Button>
                {workflow.lastRunAt && <span className="text-[11px] text-ink-500 ml-auto">Last run {timeAgo(workflow.lastRunAt)}</span>}
              </div>
            </Card>
          ))}
        </div>

        {store.workflows.length === 0 && (
          <EmptyState icon={<GitBranch size={36} />} title="No workflows yet" body="Create a repeatable process: an agent does the work, a reviewer checks it, you approve the result." action={<Button variant="primary" onClick={() => setCreating(true)}>Create workflow</Button>} />
        )}

        <div className="mt-8">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-400 mb-3">Recent runs</h2>
          <Card>
            <div className="divide-y divide-ink-800">
              {store.workflowRuns.slice(0, 10).map((run) => {
                const workflow = store.workflows.find((w) => w.id === run.workflowId);
                return (
                  <div key={run.id} className="px-4 py-3 flex items-center gap-3">
                    <span className="text-lg">{workflow?.icon ?? "⚡"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm">{workflow?.name ?? run.workflowId}</div>
                      <div className="text-xs text-ink-400 truncate">{run.log.map((l) => l.stepTitle).join(" → ")}</div>
                    </div>
                    <Badge tone={run.status === "done" ? "green" : run.status === "failed" ? "red" : run.status === "waiting-approval" ? "purple" : "yellow"}>{run.status}</Badge>
                    <span className="text-[11px] text-ink-500">{timeAgo(run.startedAt)}</span>
                  </div>
                );
              })}
              {store.workflowRuns.length === 0 && <div className="px-4 py-6 text-center text-sm text-ink-400">No runs yet.</div>}
            </div>
          </Card>
        </div>
      </div>

      <WorkflowEditor open={creating || Boolean(selected)} workflow={selected} onClose={() => { setCreating(false); setSelected(null); }} />
    </div>
  );
}

function WorkflowEditor({ open, workflow, onClose }: { open: boolean; workflow: Workflow | null; onClose: () => void }) {
  const store = useStore();
  const [name, setName] = useState(workflow?.name ?? "");
  const [description, setDescription] = useState(workflow?.description ?? "");
  const [schedule, setSchedule] = useState(workflow?.schedule ?? "");
  const [steps, setSteps] = useState<WorkflowStep[]>(workflow?.steps ?? []);

  const reset = () => {
    setName(workflow?.name ?? "");
    setDescription(workflow?.description ?? "");
    setSchedule(workflow?.schedule ?? "");
    setSteps(workflow?.steps ?? []);
  };

  const save = async () => {
    if (!name.trim()) return;
    if (workflow) {
      await store.request({ type: "workflow.update", id: workflow.id, patch: { name, description, schedule: schedule || undefined, steps } });
    } else {
      await store.request({ type: "workflow.create", input: { name, description, schedule: schedule || undefined, steps, icon: "⚡" } });
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={() => { reset(); onClose(); }} title={workflow ? "Edit workflow" : "New workflow"} width="max-w-2xl">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekly report" className="mt-1.5" />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Schedule (optional)</label>
            <Input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="@every 1h or 09:00" className="mt-1.5" />
          </div>
        </div>
        <div>
          <label className="text-xs font-medium text-ink-300">Description</label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1.5" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-ink-300">Steps</label>
            <div className="flex gap-1.5">
              <Button size="sm" variant="soft" onClick={() => setSteps((prev) => [...prev, { id: `s_${Math.random().toString(36).slice(2, 9)}`, kind: "agent", title: "Agent step", agentId: store.agents[0]?.id, prompt: "" }])}><Plus size={12} /> Agent</Button>
              <Button size="sm" variant="soft" onClick={() => setSteps((prev) => [...prev, { id: `s_${Math.random().toString(36).slice(2, 9)}`, kind: "approval", title: "Approval" }])}><ShieldCheck size={12} /> Approval</Button>
            </div>
          </div>
          <div className="space-y-2">
            {steps.map((step, index) => (
              <div key={step.id} className="rounded-lg border border-ink-800 bg-ink-900 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-ink-500 w-5">{index + 1}.</span>
                  <Input value={step.title} onChange={(e) => setSteps((prev) => prev.map((s) => s.id === step.id ? { ...s, title: e.target.value } : s))} className="h-8 text-xs" />
                  <Badge tone={step.kind === "approval" ? "purple" : "neutral"}>{step.kind}</Badge>
                  <Button size="icon" variant="ghost" onClick={() => setSteps((prev) => prev.filter((s) => s.id !== step.id))}><Trash2 size={13} /></Button>
                </div>
                {step.kind === "agent" && (
                  <div className="mt-2 grid grid-cols-[160px_1fr] gap-2">
                    <select value={step.agentId ?? ""} onChange={(e) => setSteps((prev) => prev.map((s) => s.id === step.id ? { ...s, agentId: e.target.value } : s))}
                      className="h-8 px-2 rounded-lg bg-ink-850 border border-ink-700 text-xs">
                      <option value="">Any agent</option>
                      {store.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                    </select>
                    <Textarea value={step.prompt ?? ""} onChange={(e) => setSteps((prev) => prev.map((s) => s.id === step.id ? { ...s, prompt: e.target.value } : s))} rows={2} placeholder="What should the agent do?" className="text-xs" />
                  </div>
                )}
              </div>
            ))}
            {steps.length === 0 && <p className="text-xs text-ink-500 py-3 text-center">Add steps to build the process.</p>}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} disabled={!name.trim()}>Save workflow</Button>
        </div>
      </div>
    </Modal>
  );
}
