import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronUp, Clock, GitBranch, GripVertical, Play, Plus, ShieldCheck, Trash2, X, Zap } from "lucide-react";
import type { Workflow, WorkflowStep, WorkflowTemplate } from "@opencrew/contracts";
import { WORKFLOW_TEMPLATES } from "@opencrew/contracts";
import { Badge, Button, Card, Input, Modal, Textarea, Toggle } from "../components/ui";
import { Section3DIcon, SubSectionIcon, type SubIconId } from "../components/Bevel3DIcons";
import { useStandaloneAgents, useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";

function workflowSubIcon(wf?: { name?: string; schedule?: string } | null): SubIconId {
  const n = (wf?.name ?? "").toLowerCase();
  if (/report|weekly|brief|analytics|usage/.test(n)) return "insights";
  if (/review|ship|code|issue|pr|bug/.test(n)) return "engineering";
  if (/research|search|audit|study/.test(n)) return "side-question";
  if (/post|social|video|tiktok|youtube|higgsfield|picture|image/.test(n)) return "social";
  if (/price|shop|commerce|deal/.test(n)) return "commerce";
  if (wf?.schedule) return "schedule";
  return "workflows";
}

function instantiateTemplateNodes(template: WorkflowTemplate, agentId?: string): WorkflowStep[] {
  const steps: WorkflowStep[] = template.steps.map((step) => ({
    id: `wfstep_${Math.random().toString(36).slice(2, 9)}`,
    ...step,
    agentId: step.kind === "agent" ? agentId : undefined,
    next: null,
  }));
  for (let index = 0; index < steps.length - 1; index += 1) {
    steps[index]!.next = steps[index + 1]!.id;
  }
  return steps;
}

export function WorkflowsView() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const wfView = store.view.kind === "workflows" ? store.view : null;
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(wfView?.workflowId ?? null);
  const [subMode, setSubMode] = useState<"templates" | "schedule" | "runs">(wfView?.tab === "schedule" ? "schedule" : "templates");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [editing, setEditing] = useState<Workflow | null>(null);
  const [creating, setCreating] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<WorkflowTemplate | null>(null);

  useEffect(() => {
    if (store.view.kind === "workflows") {
      const wfId = store.view.workflowId;
      if (wfId) {
        setActiveId(wfId);
        setOpenTabs((prev) => (prev.includes(wfId) ? prev : [...prev, wfId]));
      } else if (store.view.tab === "schedule") {
        setActiveId(null);
        setSubMode("schedule");
      }
    }
  }, [store.view]);

  const activeWorkflow = activeId ? store.workflows.find((w) => w.id === activeId) ?? null : null;
  const waitingRuns = store.workflowRuns.filter((r) => r.status === "waiting-approval");
  const scheduledWorkflows = store.workflows.filter((w) => Boolean(w.schedule));

  const openWorkflow = (wfId: string) => {
    setActiveId(wfId);
    setOpenTabs((prev) => (prev.includes(wfId) ? prev : [...prev, wfId]));
    setDropdownOpen(false);
  };

  const closeTab = (wfId: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((x) => x !== wfId);
      if (activeId === wfId) setActiveId(next[next.length - 1] ?? null);
      return next;
    });
  };

  const createFromTemplate = (template: WorkflowTemplate) => {
    setEditing(null);
    setTemplateDraft(template);
    setCreating(true);
  };

  return (
    <div className="h-full flex flex-col min-w-0 bg-transparent">
      {/* Top tab bar */}
      <div className="h-12 shrink-0 border-b bevel-panel px-3 flex items-center gap-2 overflow-x-auto">
        <Section3DIcon name={subMode === "schedule" ? "schedule" : "workflows"} size="xs" active />
        <div className="relative">
          <button
            onClick={() => setDropdownOpen((v) => !v)}
            className={cx(
              "h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-xs border transition-colors",
              !activeWorkflow ? "bg-ink-800 border-ink-700 text-ink-100" : "border-transparent text-ink-300 hover:bg-ink-800/60",
            )}
          >
            <GitBranch size={13} />
            <span>All workflows</span>
            <span className="text-ink-400">{store.workflows.length}</span>
            <ChevronDown size={12} className="text-ink-400" />
          </button>
          {dropdownOpen && (
            <div className="absolute left-0 top-9 z-30 w-64 rounded-xl border border-ink-700 glass-popover p-1.5 shadow-2xl">
              <button
                onClick={() => { setActiveId(null); setSubMode("templates"); setDropdownOpen(false); }}
                className="w-full px-2.5 py-2 rounded-lg text-xs text-left text-ink-200 hover:bg-ink-800 flex items-center gap-2"
              >
                <SubSectionIcon name="templates" size="xs" /> Start from a template
              </button>
              <button
                onClick={() => { setActiveId(null); setSubMode("schedule"); setDropdownOpen(false); }}
                className="w-full px-2.5 py-2 rounded-lg text-xs text-left text-ink-200 hover:bg-ink-800 flex items-center gap-2"
              >
                <SubSectionIcon name="schedule" size="xs" /> Schedule ({scheduledWorkflows.length})
              </button>
              {store.workflows.length > 0 && <div className="my-1 border-t border-ink-700/70" />}
              {store.workflows.map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => openWorkflow(wf.id)}
                  className="w-full px-2.5 py-2 rounded-lg text-xs text-left text-ink-200 hover:bg-ink-800 flex items-center gap-2"
                >
                  <SubSectionIcon name={workflowSubIcon(wf)} size="xs" />
                  <span className="flex-1 truncate">{wf.name}</span>
                  {wf.schedule && <span className="text-[10px] text-ink-400">{wf.schedule}</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="h-4 w-px bg-ink-800 mx-1" />

        {openTabs.map((tabId) => {
          const wf = store.workflows.find((w) => w.id === tabId);
          if (!wf) return null;
          return (
            <div
              key={wf.id}
              onClick={() => setActiveId(wf.id)}
              className={cx(
                "h-7 pl-2 pr-1.5 rounded-lg flex items-center gap-1.5 text-xs cursor-pointer transition-colors shrink-0",
                activeId === wf.id ? "bg-ink-800 text-ink-100 border border-ink-700" : "text-ink-400 hover:bg-ink-800/50",
              )}
            >
              <SubSectionIcon name={workflowSubIcon(wf)} size="xs" active={activeId === wf.id} />
              <span className="max-w-[140px] truncate">{wf.name}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(wf.id);
                }}
                className="p-0.5 text-ink-500 hover:text-ink-100"
              >
                <X size={11} />
              </button>
            </div>
          );
        })}

        <button
          onClick={() => { setTemplateDraft(null); setCreating(true); }}
          className="h-7 w-7 rounded-lg flex items-center justify-center text-ink-400 hover:text-ink-100 hover:bg-ink-800"
          title="New blank workflow"
        >
          <Plus size={14} />
        </button>

        {!activeWorkflow && (
          <div className="ml-auto flex items-center gap-1">
            {(["templates", "schedule", "runs"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setSubMode(m)}
                className={cx(
                  "px-2.5 h-7 rounded-md text-xs capitalize inline-flex items-center gap-1.5",
                  subMode === m ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-400 hover:text-ink-200",
                )}
              >
                <SubSectionIcon name={m} size="xs" active={subMode === m} />
                <span>{m === "runs" ? `Runs (${store.workflowRuns.length})` : m === "schedule" ? `Schedule (${scheduledWorkflows.length})` : "Templates"}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Dotted Canvas */}
      <div className="flex-1 overflow-y-auto dotted-canvas">
        <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
          {/* Approval banner */}
          {waitingRuns.length > 0 && (
            <Card className="p-4 border-violet-500/35 bg-violet-500/10">
              <div className="flex items-center gap-2 text-sm font-medium text-violet-200">
                <ShieldCheck size={16} /> Waiting for your approval
              </div>
              <div className="mt-3 space-y-2">
                {waitingRuns.map((run) => {
                  const workflow = store.workflows.find((w) => w.id === run.workflowId);
                  return (
                    <div key={run.id} className="flex items-center gap-3 bg-ink-900/80 rounded-lg px-3 py-2.5">
                      <SubSectionIcon name={workflowSubIcon(workflow)} size="sm" active />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm">{workflow?.name ?? run.workflowId}</div>
                        <div className="text-xs text-ink-400">{run.log.at(-1)?.stepTitle}</div>
                      </div>
                      <Button size="sm" variant="primary" onClick={() => void store.request({ type: "workflow.approve", runId: run.id, approved: true })}>
                        <Check size={13} /> Approve
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void store.request({ type: "workflow.approve", runId: run.id, approved: false })}>
                        <X size={13} /> Reject
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {activeWorkflow ? (
            <WorkflowCanvasView
              workflow={activeWorkflow}
              runs={store.workflowRuns.filter((r) => r.workflowId === activeWorkflow.id)}
              onRun={() => void store.request({ type: "workflow.run", id: activeWorkflow.id })}
              onEdit={() => setEditing(activeWorkflow)}
              onDelete={async () => {
                await store.request({ type: "workflow.delete", id: activeWorkflow.id });
                closeTab(activeWorkflow.id);
              }}
            />
          ) : subMode === "schedule" ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Section3DIcon name="schedule" size="md" active />
                  <div>
                    <h2 className="text-lg font-semibold text-ink-100">Schedule</h2>
                    <p className="text-xs text-ink-400">Workflows running automatically on daily times or recurring intervals.</p>
                  </div>
                </div>
                <Button variant="primary" size="sm" onClick={() => { setTemplateDraft(null); setCreating(true); }}>
                  <Plus size={14} /> Add scheduled workflow
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {scheduledWorkflows.map((wf) => (
                  <Card key={wf.id} className="p-5 flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <SubSectionIcon name={workflowSubIcon(wf)} size="md" active />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{wf.name}</span>
                          <Badge tone="blue"><Clock size={10} /> {wf.schedule}</Badge>
                        </div>
                        <p className="text-xs text-ink-400 mt-0.5">{wf.description}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="primary" onClick={() => void store.request({ type: "workflow.run", id: wf.id })}>
                          <Play size={12} /> Run now
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openWorkflow(wf.id)}>Open canvas</Button>
                      </div>
                      <Toggle
                        label={wf.enabled ? "Enabled" : "Paused"}
                        checked={wf.enabled}
                        onChange={(v) => void store.request({ type: "workflow.update", id: wf.id, patch: { enabled: v } })}
                      />
                    </div>
                  </Card>
                ))}
                {scheduledWorkflows.length === 0 && (
                  <Card className="col-span-full p-8 text-center text-xs text-ink-400">
                    No scheduled workflows yet. Start from a daily stand-up or feedback digest, then review and enable its schedule.
                  </Card>
                )}
              </div>
            </div>
          ) : subMode === "runs" ? (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-ink-100 flex items-center gap-2.5">
                <SubSectionIcon name="runs" size="sm" active />
                <span>Recent runs</span>
              </h2>
              <Card>
                <div className="divide-y divide-ink-800">
                  {store.workflowRuns.slice(0, 20).map((run) => {
                    const workflow = store.workflows.find((w) => w.id === run.workflowId);
                    return (
                      <div key={run.id} className="px-4 py-3 flex items-center gap-3">
                        <SubSectionIcon name={workflowSubIcon(workflow)} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm">{workflow?.name ?? run.workflowId}</div>
                          <div className="text-xs text-ink-400 truncate">{run.log.map((l) => l.stepTitle).join(" → ")}</div>
                        </div>
                        <Badge tone={run.status === "done" ? "green" : run.status === "failed" ? "red" : run.status === "waiting-approval" ? "purple" : "yellow"}>
                          {run.status}
                        </Badge>
                        <span className="text-[11px] text-ink-500">{timeAgo(run.startedAt)}</span>
                      </div>
                    );
                  })}
                  {store.workflowRuns.length === 0 && <div className="px-4 py-8 text-center text-sm text-ink-400">No runs yet.</div>}
                </div>
              </Card>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Saved workflows quick strip if any exist */}
              {store.workflows.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-300 flex items-center gap-2">
                      <SubSectionIcon name="workflows" size="xs" />
                      <span>Your workflows ({store.workflows.length})</span>
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {store.workflows.map((workflow) => (
                      <Card key={workflow.id} className="p-4 hover:border-ink-600 transition-colors flex flex-col justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <SubSectionIcon name={workflowSubIcon(workflow)} size="md" active />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold truncate">{workflow.name}</span>
                              {workflow.schedule && <Badge tone="blue">{workflow.schedule}</Badge>}
                            </div>
                            <p className="text-xs text-ink-400 line-clamp-2 mt-0.5">{workflow.description}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="primary" onClick={() => void store.request({ type: "workflow.run", id: workflow.id })}>
                            <Play size={11} /> Run
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => openWorkflow(workflow.id)}>Open</Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="ml-auto"
                            onClick={() => void store.request({ type: "workflow.delete", id: workflow.id })}
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}

              {/* Page 2 "Start from a template" gallery */}
              <section className="space-y-4">
                <div className="text-center space-y-1">
                  <h2 className="text-lg font-medium text-ink-200 flex items-center justify-center gap-2.5">
                    <SubSectionIcon name="templates" size="sm" active />
                    <span>Start from a template</span>
                  </h2>
                  <p className="text-[11px] text-ink-500">
                    Editable, executable node flows inspired by n8n ·{" "}
                    <a href="https://docs.n8n.io/" target="_blank" rel="noreferrer" className="text-[var(--color-accent-soft)] hover:underline">Docs</a> ·{" "}
                    <a href="https://github.com/n8n-io/n8n" target="_blank" rel="noreferrer" className="text-[var(--color-accent-soft)] hover:underline">GitHub</a> ·{" "}
                    <a href="https://n8n.io" target="_blank" rel="noreferrer" className="text-[var(--color-accent-soft)] hover:underline">n8n</a>
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-4xl mx-auto">
                  {WORKFLOW_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => void createFromTemplate(tpl)}
                      className="text-left rounded-2xl border border-ink-800 bg-ink-900/90 hover:border-ink-600 transition-all overflow-hidden group shadow-sm"
                    >
                      <div className="h-28 bg-ink-950/80 dotted-canvas border-b border-ink-800/70 flex items-center justify-center px-3">
                        <TemplateNodePreview steps={tpl.steps} />
                      </div>
                      <div className="p-4">
                        <div className="flex items-center gap-2">
                          <span className="text-lg" aria-hidden="true">{tpl.icon}</span>
                          <div className="text-sm font-semibold text-ink-100 group-hover:text-white">{tpl.name}</div>
                        </div>
                        <p className="text-xs text-ink-400 mt-1 leading-relaxed">{tpl.description}</p>
                        <p className="text-[10px] text-ink-500 mt-2">{tpl.steps.length} executable nodes · customize before running{tpl.schedule ? ` · paused schedule ${tpl.schedule}` : ""}</p>
                      </div>
                    </button>
                  ))}

                  {/* Blank canvas card matching Page 2 */}
                  <button
                    onClick={() => { setTemplateDraft(null); setCreating(true); }}
                    className="rounded-2xl border border-dashed border-ink-700 bg-ink-900/40 hover:bg-ink-900/80 hover:border-ink-500 transition-all flex flex-col items-center justify-center min-h-[210px] gap-2.5 text-ink-400 hover:text-ink-100"
                  >
                    <Plus size={22} />
                    <span className="text-sm font-medium">Blank canvas</span>
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      <WorkflowEditor
        open={creating || Boolean(editing)}
        workflow={editing}
        template={creating ? templateDraft : null}
        onClose={() => {
          setCreating(false);
          setEditing(null);
          setTemplateDraft(null);
        }}
      />
    </div>
  );
}

function TemplateNodePreview({ steps }: { steps: readonly WorkflowTemplate["steps"][number][] }) {
  const tone: Record<WorkflowStep["kind"], string> = {
    agent: "border-emerald-500/45 bg-emerald-950/40 text-emerald-200",
    condition: "border-purple-500/45 bg-purple-950/40 text-purple-200",
    approval: "border-rose-500/45 bg-rose-950/40 text-rose-200",
    delay: "border-amber-500/45 bg-amber-950/40 text-amber-200",
  };
  return (
    <div className="flex items-center justify-center gap-1.5 w-full overflow-hidden">
      <div className="shrink-0 rounded-lg border border-orange-500/45 bg-orange-950/35 px-2 py-2 text-[9px] font-semibold text-orange-200">
        Trigger
      </div>
      {steps.slice(0, 4).map((step, index) => (
        <div key={`${step.kind}-${index}`} className="flex items-center gap-1.5 min-w-0">
          <ArrowRight size={12} className="shrink-0 text-ink-500" />
          <div className={cx("w-[82px] min-w-0 rounded-lg border px-2 py-1.5", tone[step.kind])}>
            <div className="text-[8px] uppercase tracking-wide opacity-75">{step.kind}</div>
            <div className="truncate text-[9px] font-medium" title={step.title}>{step.title}</div>
          </div>
        </div>
      ))}
      {steps.length > 4 && <span className="text-[9px] text-ink-400 shrink-0">+{steps.length - 4}</span>}
    </div>
  );
}

function WorkflowCanvasView({
  workflow,
  runs,
  onRun,
  onEdit,
  onDelete,
}: {
  workflow: Workflow;
  runs: ReturnType<typeof useStore>["workflowRuns"];
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const store = useStore();

  return (
    <div className="space-y-6">
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <SubSectionIcon name={workflowSubIcon(workflow)} size="md" active />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-ink-100">{workflow.name}</h2>
              {workflow.schedule && <Badge tone="blue"><Clock size={10} /> {workflow.schedule}</Badge>}
              {workflow.schedule && <Badge tone={workflow.enabled ? "green" : "yellow"}>{workflow.enabled ? "Scheduled" : "Paused"}</Badge>}
            </div>
            <p className="text-xs text-ink-400 mt-0.5">{workflow.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="primary" onClick={onRun}><Play size={12} /> Run workflow</Button>
          <Button size="sm" variant="secondary" onClick={onEdit}>Edit steps</Button>
          <Button size="sm" variant="danger" onClick={onDelete}><Trash2 size={12} /></Button>
        </div>
      </Card>

      {/* Visual Horizontal Node Graph */}
      <div className="rounded-2xl border border-ink-800 bg-ink-900/60 p-8 overflow-x-auto">
        <div className="flex items-center gap-4 min-w-max mx-auto">
          {workflow.schedule && (
            <>
              <div className="w-48 rounded-xl border border-orange-500/40 bg-orange-950/25 p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-orange-300">Trigger</div>
                <div className="text-sm font-medium text-ink-100 mt-1">Schedule · {workflow.schedule}</div>
              </div>
              <span className="text-ink-500 text-lg">→</span>
            </>
          )}
          {workflow.steps.map((step, index) => {
            const agent = step.agentId ? store.agents.find((a) => a.id === step.agentId) : undefined;
            const style =
              step.kind === "approval"
                ? "border-rose-500/40 bg-rose-950/20"
                : step.kind === "condition"
                  ? "border-purple-500/40 bg-purple-950/20"
                  : "border-emerald-500/35 bg-emerald-950/15";
            return (
              <div key={step.id} className="flex items-center gap-4">
                <div className={cx("w-56 rounded-xl border p-3.5 space-y-1.5", style)}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-300">{step.kind}</span>
                    <span className="text-[10px] text-ink-500">#{index + 1}</span>
                  </div>
                  <div className="text-sm font-medium text-ink-100">{step.title}</div>
                  {agent && <div className="text-[11px] text-ink-400">Agent: {agent.name}</div>}
                  {step.prompt && <p className="text-[11px] text-ink-400 line-clamp-2">{step.prompt}</p>}
                  {step.condition && <p className="text-[11px] text-purple-300 font-mono">{step.condition}</p>}
                </div>
                {index < workflow.steps.length - 1 && <span className="text-ink-500 text-lg">→</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Runs for this workflow */}
      <Card>
        <div className="px-4 py-3 border-b border-ink-800 text-xs font-semibold uppercase tracking-wider text-ink-400">
          Run history ({runs.length})
        </div>
        <div className="divide-y divide-ink-800">
          {runs.slice(0, 10).map((run) => (
            <div key={run.id} className="px-4 py-3 flex items-center gap-3">
              <Zap size={14} className="text-ink-400" />
              <div className="min-w-0 flex-1">
                <div className="text-xs text-ink-200 truncate">{run.log.map((l) => l.stepTitle).join(" → ") || "Starting…"}</div>
              </div>
              <Badge tone={run.status === "done" ? "green" : run.status === "failed" ? "red" : run.status === "waiting-approval" ? "purple" : "yellow"}>
                {run.status}
              </Badge>
              <span className="text-[11px] text-ink-500">{timeAgo(run.startedAt)}</span>
            </div>
          ))}
          {runs.length === 0 && <div className="px-4 py-6 text-center text-xs text-ink-400">No runs yet. Click Run workflow above.</div>}
        </div>
      </Card>
    </div>
  );
}


function WorkflowEditor({ open, workflow, template, onClose }: { open: boolean; workflow: Workflow | null; template: WorkflowTemplate | null; onClose: () => void }) {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [name, setName] = useState(workflow?.name ?? template?.name ?? "");
  const [description, setDescription] = useState(workflow?.description ?? template?.description ?? "");
  const [schedule, setSchedule] = useState(workflow?.schedule ?? template?.schedule ?? "");
  const [enabled, setEnabled] = useState(workflow?.enabled ?? !template?.schedule);
  const [steps, setSteps] = useState<WorkflowStep[]>(workflow?.steps ?? (template ? instantiateTemplateNodes(template, standaloneAgents[0]?.id) : []));
  const [draggedStepId, setDraggedStepId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(workflow?.name ?? template?.name ?? "");
    setDescription(workflow?.description ?? template?.description ?? "");
    setSchedule(workflow?.schedule ?? template?.schedule ?? "");
    setEnabled(workflow?.enabled ?? !template?.schedule);
    setSteps(workflow?.steps ?? (template ? instantiateTemplateNodes(template, standaloneAgents[0]?.id) : []));
    setDraggedStepId(null);
  }, [workflow, template, open]);

  const addStep = (kind: WorkflowStep["kind"]) => {
    const defaults: Record<WorkflowStep["kind"], Pick<WorkflowStep, "title"> & Partial<WorkflowStep>> = {
      agent: { title: "Agent task", agentId: standaloneAgents[0]?.id, prompt: "" },
      condition: { title: "Check previous result", condition: "" },
      approval: { title: "Human approval" },
      delay: { title: "Wait before continuing", delayMinutes: 5 },
    };
    setSteps((current) => [...current, { id: `wfstep_${Math.random().toString(36).slice(2, 9)}`, kind, ...defaults[kind] }]);
  };

  const updateStep = (stepId: string, patch: Partial<WorkflowStep>) => {
    setSteps((current) => current.map((step) => (step.id === stepId ? { ...step, ...patch } : step)));
  };

  const moveStep = (stepId: string, direction: -1 | 1) => {
    setSteps((current) => {
      const from = current.findIndex((step) => step.id === stepId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      const [step] = next.splice(from, 1);
      if (step) next.splice(to, 0, step);
      return next;
    });
  };

  const moveStepBefore = (movingId: string, targetId: string) => {
    if (movingId === targetId) return;
    setSteps((current) => {
      const from = current.findIndex((step) => step.id === movingId);
      const to = current.findIndex((step) => step.id === targetId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [moving] = next.splice(from, 1);
      const insertAt = from < to ? to - 1 : to;
      if (moving) next.splice(insertAt, 0, moving);
      return next;
    });
  };

  const save = async () => {
    if (!name.trim() || saving) return;
    const cleanSchedule = schedule.trim();
    if (cleanSchedule && !/^(?:(?:[01]?\d|2[0-3]):[0-5]\d|@every\s+[1-9]\d*[mh])$/i.test(cleanSchedule)) {
      store.pushToast("error", "Use HH:MM for a daily trigger or @every with a positive minute/hour interval.");
      return;
    }
    setSaving(true);
    const linked = steps.map((step, index) => ({ ...step, next: steps[index + 1]?.id ?? null }));
    try {
      if (workflow) {
        await store.request({ type: "workflow.update", id: workflow.id, patch: { name: name.trim(), description, schedule: cleanSchedule || null, steps: linked, enabled } });
      } else {
        await store.request({ type: "workflow.create", input: { name: name.trim(), description, schedule: cleanSchedule || undefined, steps: linked, icon: template?.icon ?? "⚡", enabled } });
      }
      onClose();
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : "Could not save the workflow.");
    } finally {
      setSaving(false);
    }
  };

  const nodeStyle: Record<WorkflowStep["kind"], string> = {
    agent: "border-emerald-500/40 bg-emerald-950/20",
    condition: "border-purple-500/45 bg-purple-950/25",
    approval: "border-rose-500/45 bg-rose-950/25",
    delay: "border-amber-500/45 bg-amber-950/20",
  };

  return (
    <Modal open={open} onClose={onClose} title={workflow ? "Workflow node editor" : template ? `Customize · ${template.name}` : "New workflow canvas"} width="max-w-6xl">
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Workflow name</label>
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Daily project digest" className="mt-1.5" />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Schedule trigger (optional)</label>
            <Input value={schedule} onChange={(event) => setSchedule(event.target.value)} placeholder="Manual, 09:00, or @every 1h" className="mt-1.5 font-mono" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-ink-300">Description</label>
            <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What this workflow coordinates" className="mt-1.5" />
          </div>
          {schedule.trim() && (
            <div className="md:col-span-2 rounded-xl border border-[var(--line-subtle)] bg-[var(--surface-1)]/50 px-3">
              <Toggle
                label={enabled ? "Scheduled runs enabled" : "Scheduled runs paused"}
                description="Review the agent prompts and schedule before enabling recurring work. Manual Run stays available while paused."
                checked={enabled}
                onChange={setEnabled}
              />
            </div>
          )}
        </div>

        <section className="space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-200">Workflow canvas · {steps.length} nodes</h3>
              <p className="text-[11px] text-ink-400 mt-0.5">Drag nodes to reorder, or use the arrows. Connections execute in order; a condition that does not match ends the run.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="soft" onClick={() => addStep("agent")}><Plus size={12} /> Agent</Button>
              <Button size="sm" variant="soft" onClick={() => addStep("condition")}>Condition</Button>
              <Button size="sm" variant="soft" onClick={() => addStep("approval")}><ShieldCheck size={12} /> Approval</Button>
              <Button size="sm" variant="soft" onClick={() => addStep("delay")}>Delay</Button>
            </div>
          </div>

          <div className="dotted-canvas rounded-2xl border border-[var(--line-strong)] p-4 overflow-x-auto">
            <div className="flex items-center gap-2 min-w-max min-h-[280px]">
              <div className="w-[220px] shrink-0 rounded-xl border border-orange-500/45 bg-orange-950/25 p-3.5 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-orange-300">Trigger</div>
                <div className="text-sm font-semibold text-ink-100">{schedule.trim() ? `Schedule · ${schedule.trim()}` : "Manual start"}</div>
                <div className="text-[10px] text-ink-400">Starts this OpenCrew workflow.</div>
              </div>
              {steps.map((step, index) => {
                const update = (patch: Partial<WorkflowStep>) => updateStep(step.id, patch);
                return (
                  <div key={step.id} className="flex items-center gap-2">
                    <ArrowRight size={17} className="text-ink-500 shrink-0" />
                    <article
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", step.id);
                        setDraggedStepId(step.id);
                      }}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const movingId = draggedStepId ?? event.dataTransfer.getData("text/plain");
                        if (movingId) moveStepBefore(movingId, step.id);
                        setDraggedStepId(null);
                      }}
                      onDragEnd={() => setDraggedStepId(null)}
                      className={cx(
                        "w-[286px] shrink-0 rounded-xl border p-3 space-y-2.5 shadow-lg cursor-grab active:cursor-grabbing transition-opacity",
                        nodeStyle[step.kind],
                        draggedStepId === step.id && "opacity-40",
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <GripVertical size={14} className="text-ink-500 shrink-0" />
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-300 flex-1">{step.kind} · {index + 1}</span>
                        <button type="button" aria-label="Move node earlier" title="Move earlier" disabled={index === 0} onClick={() => moveStep(step.id, -1)} className="p-1 rounded text-ink-400 hover:text-ink-100 disabled:opacity-30"><ChevronUp size={13} /></button>
                        <button type="button" aria-label="Move node later" title="Move later" disabled={index === steps.length - 1} onClick={() => moveStep(step.id, 1)} className="p-1 rounded text-ink-400 hover:text-ink-100 disabled:opacity-30"><ChevronDown size={13} /></button>
                        <button type="button" aria-label="Remove node" title="Remove node" onClick={() => setSteps((current) => current.filter((item) => item.id !== step.id))} className="p-1 rounded text-ink-500 hover:text-rose-300"><X size={13} /></button>
                      </div>
                      <Input value={step.title} onChange={(event) => update({ title: event.target.value })} placeholder="Node title" className="h-8 text-xs bg-ink-950/60" />
                      {step.kind === "agent" && (
                        <div className="space-y-2">
                          <select
                            value={step.agentId ?? ""}
                            onChange={(event) => update({ agentId: event.target.value || undefined })}
                            className="w-full h-8 px-2 rounded-lg bg-ink-950/70 border border-[var(--line-strong)] text-xs text-ink-100"
                          >
                            <option value="">Any configured agent</option>
                            {standaloneAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                          </select>
                          <Textarea value={step.prompt ?? ""} onChange={(event) => update({ prompt: event.target.value })} rows={4} placeholder="What should this agent do?" className="text-xs bg-ink-950/60" />
                        </div>
                      )}
                      {step.kind === "condition" && (
                        <div className="space-y-1.5">
                          <Input value={step.condition ?? ""} onChange={(event) => update({ condition: event.target.value })} placeholder="Regex for previous output" className="h-8 text-xs font-mono bg-ink-950/60" />
                          <p className="text-[10px] text-purple-200/80">If true, continue to the next node. If false, finish.</p>
                        </div>
                      )}
                      {step.kind === "approval" && <p className="text-[10px] text-rose-200/80">Pauses this run until a human approves or rejects it.</p>}
                      {step.kind === "delay" && (
                        <label className="block text-[10px] text-amber-200/80">Wait minutes
                          <Input type="number" min={0} max={1440} value={step.delayMinutes ?? 1} onChange={(event) => update({ delayMinutes: Math.max(0, Math.min(1440, Number(event.target.value) || 0)) })} className="mt-1 h-8 text-xs bg-ink-950/60" />
                        </label>
                      )}
                    </article>
                  </div>
                );
              })}
              {steps.length === 0 && <div className="w-[260px] text-center text-xs text-ink-500">Add a node to start building your flow.</div>}
            </div>
          </div>
        </section>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} disabled={!name.trim() || saving}>{saving ? "Saving…" : template && !workflow ? "Create workflow" : "Save workflow"}</Button>
        </div>
      </div>
    </Modal>
  );
}
