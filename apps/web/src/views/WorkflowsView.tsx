import { useEffect, useState } from "react";
import { Check, ChevronDown, ClipboardCopy, Clock, GitBranch, KeyRound, Play, Plus, ShieldCheck, Trash2, Webhook, X, Zap } from "lucide-react";
import type { Workflow, WorkflowStep, WorkflowTriggerKind } from "@opencrew/contracts";
import { Badge, Button, Card, Input, Modal, SectionHeader, Select, Textarea, Toggle } from "../components/ui";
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

interface WorkflowTemplateCard {
  id: "morning-brief" | "answer-issues" | "weekly-report" | "price-watch" | "post-with-picture" | "ship-pr-loop" | "bug-triage-fix" | "blank";
  name: string;
  description: string;
  icon: string;
  schedule?: string;
  steps: { kind: WorkflowStep["kind"]; title: string; prompt?: string; condition?: string }[];
}

const TEMPLATE_CARDS: WorkflowTemplateCard[] = [
  {
    id: "ship-pr-loop",
    name: "Code Ship PR Loop",
    description: "SDLC intent->spec->plan -> implement -> 4-stage verified code review -> local PR Steward readiness & safe rollback review -> approval gate.",
    icon: "🚀",
    steps: [
      { kind: "agent", title: "Generate intent -> spec -> plan", prompt: "Create intent.md, spec.md, and plan.md (`ship_generate_sdlc_artifact`) before editing code." },
      { kind: "agent", title: "Implement & 4-stage line-by-line review", prompt: "Implement plan.md cleanly without weakening tests, run `ship_review_line_by_line`, and fix Important findings." },
      { kind: "agent", title: "Local PR Steward readiness & rollback review", prompt: "Run `ship_pr_steward_evaluate` as a local-only assessment (it does not approve a remote PR), verify typecheck/tests pass, and report changed files plus safe rollback guidance only when identifiable. Never suggest destructive reset commands." },
      { kind: "approval", title: "Ship Approvals: Ready to ship / merge?" },
    ],
  },
  {
    id: "bug-triage-fix",
    name: "Reproduce, Line-Audit & Fix Bug",
    description: "Test-first bug reproduction -> locked-test production fix -> line-by-line verification & regression capture.",
    icon: "🩺",
    steps: [
      { kind: "agent", title: "Reproduce bug as failing test", prompt: "Write a failing test reproducing the exact bug and confirm expected failure." },
      { kind: "agent", title: "Line-by-line root cause & fix", prompt: "Inspect stack trace lines (`line ± 4`), keep test assertions locked, and patch production root cause." },
      { kind: "agent", title: "Verify green & capture memory", prompt: "Confirm full tests/typecheck pass, run `ship_review_line_by_line`, and save lesson to MEMORY.md." },
    ],
  },
  {
    id: "morning-brief",
    name: "Morning brief",
    description: "Every morning at 08:00, get 5 lines of news on your topics.",
    icon: "☀️",
    schedule: "08:00",
    steps: [
      { kind: "agent", title: "Gather news on your topics", prompt: "Fetch top 5 news items on the configured topics using search or browser." },
      { kind: "agent", title: "Write 5-line morning brief", prompt: "Summarize into 5 crisp bullet lines in morning-brief.md." },
    ],
  },
  {
    id: "answer-issues",
    name: "Answer new issues",
    description: "When someone opens a GitHub issue, reply to it and add a label.",
    icon: "🐛",
    steps: [
      { kind: "agent", title: "Triage & reproduce issue", prompt: "Inspect the new issue, reproduce in the workspace, and find root cause." },
      { kind: "agent", title: "Draft reply & label", prompt: "Draft the maintainer reply and pick an appropriate triage label." },
      { kind: "approval", title: "Post reply and add label?" },
    ],
  },
  {
    id: "weekly-report",
    name: "Weekly report",
    description: "Manually prepare a weekly report for review. Weekly scheduling is not supported.",
    icon: "📊",
    steps: [
      { kind: "agent", title: "Summarize last week's work", prompt: "Summarize git commits, completed tasks, and usage stats for the week." },
      { kind: "approval", title: "Approve weekly report?" },
      { kind: "agent", title: "Send the weekly report", prompt: "Publish the approved weekly report." },
    ],
  },
  {
    id: "price-watch",
    name: "Price watch",
    description: "Every morning at 09:00, check a product price. Get a notification when it is below your limit.",
    icon: "🏷️",
    schedule: "09:00",
    steps: [
      { kind: "agent", title: "Check product page price", prompt: "Open the tracked product URL in Virtual Browser and extract the current price." },
      { kind: "condition", title: "Price below target limit?", condition: "below|drop|\\$" },
      { kind: "agent", title: "Notify user", prompt: "Alert the user with the updated price and product link." },
    ],
  },
  {
    id: "post-with-picture",
    name: "Post with a picture",
    description: "Write one idea. Get a short post and a square picture for it.",
    icon: "🖼️",
    steps: [
      { kind: "agent", title: "Write short post", prompt: "Draft a crisp social post from the prompt idea." },
      { kind: "agent", title: "Generate square picture", prompt: "Create a clean square SVG/PNG illustration for the post in the workspace." },
    ],
  },
];

export function WorkflowsView() {
  const store = useStore();
  const wfView = store.view.kind === "workflows" ? store.view : null;
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(wfView?.workflowId ?? null);
  const [subMode, setSubMode] = useState<"templates" | "schedule" | "runs">(wfView?.tab === "schedule" ? "schedule" : "templates");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [editing, setEditing] = useState<Workflow | null>(null);
  const [creating, setCreating] = useState(false);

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

  const createFromTemplate = async (tpl: WorkflowTemplateCard) => {
    const steps: WorkflowStep[] = tpl.steps.map((s) => ({
      id: `wfstep_${Math.random().toString(36).slice(2, 9)}`,
      kind: s.kind,
      title: s.title,
      prompt: s.prompt,
      condition: s.condition,
      agentId: s.kind === "agent" ? store.agents[0]?.id : undefined,
      next: null,
    }));
    for (let i = 0; i < steps.length - 1; i += 1) {
      steps[i]!.next = steps[i + 1]!.id;
    }
    const created = await store.request<Workflow>({
      type: "workflow.create",
      input: {
        name: tpl.name,
        description: tpl.description,
        icon: tpl.icon,
        schedule: tpl.schedule,
        steps,
        enabled: false,
      },
    });
    if (created?.id) openWorkflow(created.id);
  };

  return (
    <div className="h-full flex flex-col min-w-0 bg-transparent">
      {store.automaticTriggersPaused && <div role="status" className="shrink-0 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">Automatic workflow triggers are paused on this server. Scheduled, file-watch and external events will not run or queue. Manual runs and approvals can still execute agent actions; review them first.</div>}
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
          onClick={() => setCreating(true)}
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
                  const approvalStep = run.stepSnapshot?.find((step) => step.id === run.currentStepId);
                  const nextStep = run.stepSnapshot?.find((step) => step.id === approvalStep?.next);
                  return (
                    <div key={run.id} className="flex items-center gap-3 bg-ink-900/80 rounded-lg px-3 py-2.5">
                      <SubSectionIcon name={workflowSubIcon(workflow)} size="sm" active />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm">{workflow?.name ?? run.workflowId}</div>
                        <div className="text-xs text-ink-400">{run.log.at(-1)?.stepTitle}</div>
                      </div>
                      <Button size="sm" variant="primary" disabled={!run.stepSnapshot} onClick={() => void store.request({ type: "workflow.approve", runId: run.id, approved: true }).catch((e: unknown) => alert(e instanceof Error ? e.message : "Approval failed"))}>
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
              onRun={() => void store.request({ type: "workflow.run", id: activeWorkflow.id }).catch((e: unknown) => alert(e instanceof Error ? e.message : "Could not start workflow."))}
              onEdit={() => setEditing(activeWorkflow)}
              onDelete={async () => {
                try { await store.request({ type: "workflow.delete", id: activeWorkflow.id }); closeTab(activeWorkflow.id); }
                catch (e) { alert(e instanceof Error ? e.message : "Could not delete workflow."); }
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
                <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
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
                    No scheduled workflows yet. Pick a scheduled template like Morning brief and enable it after review.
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
                  {[...store.workflowRuns].sort((a, b) => Number(b.status === "running" || b.status === "waiting-approval") - Number(a.status === "running" || a.status === "waiting-approval") || b.startedAt.localeCompare(a.startedAt)).slice(0, 20).map((run) => {
                    const workflow = store.workflows.find((w) => w.id === run.workflowId);
                    return (
                      <div key={run.id} className="px-4 py-3 flex items-center gap-3">
                        <SubSectionIcon name={workflowSubIcon(workflow)} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm">{workflow?.name ?? run.workflowId}</div>
                          <div className="text-xs text-ink-400 truncate">{run.log.map((l) => l.stepTitle).join(" → ")}</div>
                          {run.status === "failed" && <p className="mt-1 text-xs text-red-300 whitespace-pre-wrap break-words">{[...run.log].reverse().find((entry) => entry.status === "failed")?.output ?? "Run failed; inspect details before retrying."}</p>}
                        </div>
                        {(run.status === "running" || run.status === "waiting-approval") && <Button size="sm" variant="danger" onClick={() => { if (confirm("Cancel this workflow? External actions may still continue; inspect their effects.")) void store.request({ type: "workflow.cancel", runId: run.id }).catch((e: unknown) => alert(e instanceof Error ? e.message : "Cancellation failed")); }}>Cancel</Button>}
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
                          <Button size="sm" variant="primary" onClick={() => void store.request({ type: "workflow.run", id: workflow.id }).catch((e: unknown) => alert(e instanceof Error ? e.message : "Could not start workflow."))}>
                            <Play size={11} /> Run
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => openWorkflow(workflow.id)}>Open</Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="ml-auto"
                            onClick={() => void store.request({ type: "workflow.delete", id: workflow.id }).catch((e: unknown) => alert(e instanceof Error ? e.message : "Could not delete workflow."))}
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
                <h2 className="text-center text-lg font-medium text-ink-200 flex items-center justify-center gap-2.5">
                  <SubSectionIcon name="templates" size="sm" active />
                  <span>Start from a template</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-4xl mx-auto">
                  {TEMPLATE_CARDS.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => void createFromTemplate(tpl)}
                      className="text-left rounded-2xl border border-ink-800 bg-ink-900/90 hover:border-ink-600 transition-all overflow-hidden group shadow-sm"
                    >
                      <div className="h-28 bg-ink-950/80 dotted-canvas border-b border-ink-800/70 flex items-center justify-center px-4">
                        <TemplateNodePreview id={tpl.id} />
                      </div>
                      <div className="p-4">
                        <div className="text-sm font-semibold text-ink-100 group-hover:text-white">{tpl.name}</div>
                        <p className="text-xs text-ink-400 mt-1 leading-relaxed">{tpl.description}</p>
                      </div>
                    </button>
                  ))}

                  {/* Blank canvas card matching Page 2 */}
                  <button
                    onClick={() => setCreating(true)}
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
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
    </div>
  );
}

function TemplateNodePreview({ id }: { id: WorkflowTemplateCard["id"] }) {
  if (id === "morning-brief") {
    return (
      <svg viewBox="0 0 220 60" className="w-full max-w-[200px] h-14">
        <line x1="56" y1="30" x2="88" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <line x1="132" y1="30" x2="164" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <rect x="24" y="19" width="32" height="22" rx="6" fill="#431407" stroke="#f97316" strokeWidth="1.2" />
        <circle cx="40" cy="30" r="4" fill="#fb923c" />
        <rect x="88" y="19" width="44" height="22" rx="6" fill="#052e16" stroke="#22c55e" strokeWidth="1.2" />
        <circle cx="110" cy="30" r="4" fill="#4ade80" />
        <rect x="164" y="19" width="32" height="22" rx="6" fill="#172554" stroke="#3b82f6" strokeWidth="1.2" />
        <circle cx="180" cy="30" r="4" fill="#60a5fa" />
      </svg>
    );
  }
  if (id === "answer-issues") {
    return (
      <svg viewBox="0 0 220 60" className="w-full max-w-[200px] h-14">
        <line x1="54" y1="30" x2="86" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <path d="M126 30 C140 30, 144 16, 160 16" fill="none" stroke="#4b5563" strokeWidth="1.5" />
        <path d="M126 30 C140 30, 144 44, 160 44" fill="none" stroke="#4b5563" strokeWidth="1.5" />
        <rect x="22" y="19" width="32" height="22" rx="6" fill="#431407" stroke="#f97316" strokeWidth="1.2" />
        <rect x="86" y="19" width="40" height="22" rx="6" fill="#052e16" stroke="#22c55e" strokeWidth="1.2" />
        <rect x="160" y="7" width="34" height="18" rx="5" fill="#172554" stroke="#3b82f6" strokeWidth="1.2" />
        <rect x="160" y="35" width="34" height="18" rx="5" fill="#172554" stroke="#3b82f6" strokeWidth="1.2" />
      </svg>
    );
  }
  if (id === "weekly-report") {
    return (
      <svg viewBox="0 0 230 60" className="w-full max-w-[210px] h-14">
        <line x1="46" y1="30" x2="66" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <line x1="98" y1="30" x2="118" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <line x1="150" y1="30" x2="170" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <rect x="16" y="19" width="30" height="22" rx="6" fill="#431407" stroke="#f97316" strokeWidth="1.2" />
        <rect x="66" y="19" width="32" height="22" rx="6" fill="#052e16" stroke="#22c55e" strokeWidth="1.2" />
        <rect x="118" y="19" width="32" height="22" rx="6" fill="#4c0519" stroke="#f43f5e" strokeWidth="1.2" />
        <rect x="170" y="19" width="32" height="22" rx="6" fill="#172554" stroke="#3b82f6" strokeWidth="1.2" />
      </svg>
    );
  }
  if (id === "price-watch") {
    return (
      <svg viewBox="0 0 230 60" className="w-full max-w-[210px] h-14">
        <line x1="46" y1="30" x2="66" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <line x1="98" y1="30" x2="118" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <line x1="150" y1="30" x2="170" y2="30" stroke="#4b5563" strokeWidth="1.5" />
        <rect x="16" y="19" width="30" height="22" rx="6" fill="#431407" stroke="#f97316" strokeWidth="1.2" />
        <rect x="66" y="19" width="32" height="22" rx="6" fill="#052e16" stroke="#22c55e" strokeWidth="1.2" />
        <rect x="118" y="19" width="32" height="22" rx="6" fill="#3b0764" stroke="#a855f7" strokeWidth="1.2" />
        <rect x="170" y="19" width="32" height="22" rx="6" fill="#172554" stroke="#3b82f6" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 220 60" className="w-full max-w-[200px] h-14">
      <path d="M84 30 C102 30, 108 16, 126 16" fill="none" stroke="#4b5563" strokeWidth="1.5" />
      <path d="M84 30 C102 30, 108 44, 126 44" fill="none" stroke="#4b5563" strokeWidth="1.5" />
      <rect x="46" y="19" width="38" height="22" rx="6" fill="#172554" stroke="#3b82f6" strokeWidth="1.2" />
      <rect x="126" y="7" width="44" height="18" rx="5" fill="#3b0764" stroke="#a855f7" strokeWidth="1.2" />
      <rect x="126" y="35" width="44" height="18" rx="5" fill="#500724" stroke="#ec4899" strokeWidth="1.2" />
    </svg>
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
  const [testingWebhook, setTestingWebhook] = useState(false);
  const webhookPath = `/api/webhooks/routine/${encodeURIComponent(workflow.id)}`;

  const toggleQuietWhenEmpty = async () => {
    await store.request({
      type: "workflow.update",
      id: workflow.id,
      patch: { quietWhenEmpty: !(workflow.quietWhenEmpty ?? false) },
    });
  };

  const regenerateWebhookSecret = async () => {
    const res = await store.request<{ webhookSecret: string }>({
      type: "workflow.regenerateSecret",
      id: workflow.id,
    });
    if (res?.webhookSecret) {
      void navigator.clipboard?.writeText(res.webhookSecret);
      store.pushToast("success", "Rotated webhook secret & copied to clipboard.");
    }
  };

  const testWebhookTrigger = async () => {
    setTestingWebhook(true);
    try {
      await store.request({
        type: "workflow.triggerWebhook",
        id: workflow.id,
        payload: { source: "ui-test", timestamp: new Date().toISOString() },
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SubSectionIcon name={workflowSubIcon(workflow)} size="md" active />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink-100">{workflow.name}</h2>
                {workflow.schedule && <Badge tone="blue"><Clock size={10} /> {workflow.schedule}</Badge>}
                {workflow.triggerKind && <Badge tone="purple">{workflow.triggerKind}</Badge>}
                {workflow.quietWhenEmpty && (
                  <Badge tone="green">
                    <Zap size={10} /> {workflow.watchPath ? `File quiet gate (${workflow.quietSkipsCount ?? 0} skips)` : "Quiet gate inactive: no watched file"}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-ink-400 mt-0.5">{workflow.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={onRun}><Play size={12} /> Run workflow</Button>
            <Button size="sm" variant="secondary" onClick={onEdit}>Edit steps</Button>
            <Button size="sm" variant="danger" onClick={onDelete}><Trash2 size={12} /></Button>
          </div>
        </div>

        {/* Quiet-When-Empty & Event Trigger Strip */}
        <div className="pt-3 border-t border-ink-800/80 flex flex-wrap items-center justify-between gap-3">
          <Toggle
            checked={Boolean(workflow.quietWhenEmpty)}
            onChange={() => void toggleQuietWhenEmpty()}
            label="Quiet-When-Empty file gate"
            description="Scheduled quiet checks require a watched file; no app messages alone never suppresses a scheduled job. Savings are not measured."
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono text-ink-400 px-2 py-1 rounded-lg bg-ink-950 border border-ink-800">
              POST {webhookPath}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  `${typeof location !== "undefined" ? location.origin : ""}${webhookPath}`,
                );
                store.pushToast("success", "Copied webhook URL.");
              }}
            >
              <ClipboardCopy size={12} /> Copy URL
            </Button>
            <Button size="sm" variant="ghost" onClick={regenerateWebhookSecret}>
              <KeyRound size={12} /> {workflow.webhookSecret ? "Rotate Secret" : "Create Secret"}
            </Button>
            <Button size="sm" variant="secondary" disabled={testingWebhook} onClick={testWebhookTrigger}>
              <Webhook size={12} /> {testingWebhook ? "Firing..." : "Test Webhook"}
            </Button>
          </div>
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
        <p className="px-4 py-2 text-xs text-ink-400">A completed agent turn is not independent verification. Older runs may have advanced before their tasks finished.</p>
        <div className="divide-y divide-ink-800">
          {runs.slice(0, 10).map((run) => (
            <div key={run.id} className="px-4 py-3 flex items-center gap-3">
              <Zap size={14} className="text-ink-400" />
              <div className="min-w-0 flex-1">
                <div className="text-xs text-ink-200 truncate">{run.log.map((l) => l.stepTitle).join(" → ") || "Starting…"}</div>
                {run.status === "failed" && <p className="mt-1 text-xs text-red-300 whitespace-pre-wrap break-words">{[...run.log].reverse().find((entry) => entry.status === "failed")?.output ?? "Run failed; inspect details before retrying."}</p>}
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

function WorkflowEditor({ open, workflow, onClose }: { open: boolean; workflow: Workflow | null; onClose: () => void }) {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [name, setName] = useState(workflow?.name ?? "");
  const [description, setDescription] = useState(workflow?.description ?? "");
  const [schedule, setSchedule] = useState(workflow?.schedule ?? "");
  const [triggerKind, setTriggerKind] = useState<WorkflowTriggerKind>(workflow?.triggerKind ?? (workflow?.schedule ? "schedule" : "manual"));
  const [quietWhenEmpty, setQuietWhenEmpty] = useState<boolean>(workflow?.quietWhenEmpty ?? true);
  const [watchPath, setWatchPath] = useState<string>(workflow?.watchPath ?? "");
  const [steps, setSteps] = useState<WorkflowStep[]>(workflow?.steps ?? []);

  useEffect(() => {
    setName(workflow?.name ?? "");
    setDescription(workflow?.description ?? "");
    setSchedule(workflow?.schedule ?? "");
    setTriggerKind(workflow?.triggerKind ?? (workflow?.schedule ? "schedule" : "manual"));
    setQuietWhenEmpty(workflow?.quietWhenEmpty ?? true);
    setWatchPath(workflow?.watchPath ?? "");
    setSteps(workflow?.steps ?? []);
  }, [workflow, open]);

  const save = async () => {
    if (!name.trim()) return;
    const linked = steps.map((s, idx) => ({ ...s, next: steps[idx + 1]?.id ?? null }));
    if (workflow) {
      await store.request({
        type: "workflow.update",
        id: workflow.id,
        patch: {
          name,
          description,
          schedule: schedule.trim(),
          triggerKind,
          quietWhenEmpty,
          watchPath: watchPath.trim(),
          steps: linked,
        },
      });
    } else {
      await store.request({
        type: "workflow.create",
        input: {
          name,
          description,
          schedule: schedule.trim(),
          triggerKind,
          quietWhenEmpty,
          watchPath: watchPath.trim(),
          steps: linked,
          icon: "⚡",
        },
      });
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={workflow ? "Edit workflow" : "New workflow"} width="max-w-2xl">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-300">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekly report" className="mt-1.5" />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Trigger Mode</label>
            <Select
              value={triggerKind}
              onChange={(e) => setTriggerKind(e.target.value as WorkflowTriggerKind)}
              className="mt-1.5 w-full"
            >
              <option value="manual">Manual</option>
              <option value="schedule">Schedule (daily / interval)</option>
              <option value="webhook">HTTP Webhook</option>
              <option value="file-watch">File Change Watch</option>
              <option value="email">Inbound Email Alias</option>
            </Select>
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Schedule (server local time)</label>
            <Input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="@every 1h or 09:00" className="mt-1.5" />
            <p className="mt-1 text-[11px] text-ink-400">Only @every Nm/Nh or HH:MM; cron is unsupported. Missed times are not replayed.</p>
          </div>
        </div>
        {triggerKind === "file-watch" && (
          <div>
            <label className="text-xs font-medium text-ink-300">Workspace Relative File Path to Watch (SHA-256 gate)</label>
            <Input value={watchPath} onChange={(e) => setWatchPath(e.target.value)} placeholder="reports/inbox.csv" className="mt-1.5" />
            <p className="mt-1 text-[11px] text-ink-400">Regular files up to 16 MiB. The first check establishes a baseline; check failures appear in run history. Changes while offline may be missed.</p>
          </div>
        )}
        <div className="p-2.5 rounded-xl bg-ink-900 border border-ink-800">
          <Toggle
            checked={quietWhenEmpty}
            onChange={(val) => setQuietWhenEmpty(val)}
            label="Quiet-When-Empty"
            description="Applies to scheduled checks with a watched file; does not infer that external jobs are idle from chat activity."
          />
        </div>
        <div>
          <label className="text-xs font-medium text-ink-300">Description</label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1.5" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-ink-300">Steps</label>
            <div className="flex gap-1.5">
              <Button size="sm" variant="soft" onClick={() => setSteps((prev) => [...prev, { id: `s_${Math.random().toString(36).slice(2, 9)}`, kind: "agent", title: "Agent step", agentId: store.agents[0]?.id, prompt: "" }])}>
                <Plus size={12} /> Agent
              </Button>
              <Button size="sm" variant="soft" onClick={() => setSteps((prev) => [...prev, { id: `s_${Math.random().toString(36).slice(2, 9)}`, kind: "condition", title: "Condition", condition: "" }])}>
                Condition
              </Button>
              <Button size="sm" variant="soft" onClick={() => setSteps((prev) => [...prev, { id: `s_${Math.random().toString(36).slice(2, 9)}`, kind: "approval", title: "Approval" }])}>
                <ShieldCheck size={12} /> Approval
              </Button>
            </div>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {steps.map((step, index) => (
              <div key={step.id} className="rounded-lg border border-ink-800 bg-ink-900 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-ink-500 w-5">{index + 1}.</span>
                  <Input value={step.title} onChange={(e) => setSteps((prev) => prev.map((s) => (s.id === step.id ? { ...s, title: e.target.value } : s)))} className="h-8 text-xs" />
                  <Badge tone={step.kind === "approval" ? "purple" : "neutral"}>{step.kind}</Badge>
                  <Button size="icon" variant="ghost" onClick={() => setSteps((prev) => prev.filter((s) => s.id !== step.id))}><Trash2 size={13} /></Button>
                </div>
                {step.kind === "agent" && (
                  <div className="mt-2 grid grid-cols-[160px_1fr] gap-2">
                    <select
                      value={step.agentId ?? ""}
                      onChange={(e) => setSteps((prev) => prev.map((s) => (s.id === step.id ? { ...s, agentId: e.target.value } : s)))}
                      className="h-8 px-2 rounded-lg bg-ink-850 border border-ink-700 text-xs"
                    >
                      <option value="">Any agent</option>
                      {standaloneAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                    </select>
                    <Textarea
                      value={step.prompt ?? ""}
                      onChange={(e) => setSteps((prev) => prev.map((s) => (s.id === step.id ? { ...s, prompt: e.target.value } : s)))}
                      rows={2}
                      placeholder="What should the agent do?"
                      className="text-xs"
                    />
                  </div>
                )}
                {step.kind === "condition" && (
                  <div className="mt-2">
                    <Input
                      value={step.condition ?? ""}
                      onChange={(e) => setSteps((prev) => prev.map((s) => (s.id === step.id ? { ...s, condition: e.target.value } : s)))}
                      placeholder="Regex to match previous step output"
                      className="h-8 text-xs font-mono"
                    />
                    <p className="mt-1 text-[11px] text-ink-400">Case-insensitive RE2 syntax, up to 300 characters. Lookaround and backreferences are unsupported; an invalid condition fails the run. Conditions fail if the previous agent output was truncated.</p>
                  </div>
                )}
              </div>
            ))}
            {steps.length === 0 && <p className="text-xs text-ink-500 py-3 text-center">Add steps to build the process.</p>}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save().catch((e: unknown) => alert(e instanceof Error ? e.message : "Could not save workflow."))} disabled={!name.trim()}>Save workflow</Button>
        </div>
      </div>
    </Modal>
  );
}
