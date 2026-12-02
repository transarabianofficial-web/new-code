import type { Workflow, WorkflowLogEntry, WorkflowRun, WorkflowStep } from "@opencrew/contracts";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { id, now, truncate } from "./util";

/**
 * Workflow engine: ordered steps of agent work, approvals, conditions and delays.
 * Inspired by OpenBot's "Combine agents, models and approval steps into clear,
 * multi-step workflows" — runs are persisted so a restart can resume them.
 */
export class WorkflowEngine {
  #timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly store: Store,
    private readonly runtime: AgentRuntime,
  ) {}

  startScheduler(): void {
    // Evaluate cron-ish schedules once a minute. Supports "@every Nm" and "HH:MM" daily.
    setInterval(() => void this.tick(), 60_000).unref();
    void this.tick();
  }

  async tick(): Promise<void> {
    const nowDate = new Date();
    for (const workflow of this.store.workflows) {
      if (!workflow.enabled || !workflow.schedule) continue;
      if (this.#timers.has(workflow.id)) continue;
      if (!this.isDue(workflow, nowDate)) continue;
      await this.run(workflow.id).catch(() => undefined);
    }
  }

  isDue(workflow: Workflow, date: Date): boolean {
    const schedule = workflow.schedule?.trim();
    if (!schedule) return false;
    const last = workflow.lastRunAt ? new Date(workflow.lastRunAt) : null;
    const every = /^@every\s+(\d+)([mh])$/i.exec(schedule);
    if (every) {
      const amount = Number(every[1]);
      const ms = amount * (every[2]?.toLowerCase() === "h" ? 3_600_000 : 60_000);
      return !last || date.getTime() - last.getTime() >= ms;
    }
    const daily = /^(\d{1,2}):(\d{2})$/.exec(schedule);
    if (daily) {
      const hour = Number(daily[1]);
      const minute = Number(daily[2]);
      const due = date.getHours() === hour && date.getMinutes() === minute;
      return due && (!last || date.getTime() - last.getTime() > 60 * 60_000);
    }
    return false;
  }

  async run(workflowId: string): Promise<WorkflowRun> {
    const workflow = this.store.workflow(workflowId);
    if (!workflow) throw new Error("Workflow not found");
    const run: WorkflowRun = {
      id: id("wfrun"),
      workflowId,
      status: "running",
      currentStepId: workflow.steps[0]?.id ?? null,
      log: [],
      startedAt: now(),
    };
    workflow.lastRunAt = now();
    this.store.upsertWorkflow(workflow);
    this.store.upsertWorkflowRun(run);
    this.store.logActivity({ kind: "workflow.started", summary: `Workflow "${workflow.name}" started` });
    void this.advance(run.id);
    return run;
  }

  async advance(runId: string): Promise<void> {
    const run = this.store.workflowRun(runId);
    if (!run || run.status === "cancelled" || run.status === "done" || run.status === "failed") return;
    const workflow = this.store.workflow(run.workflowId);
    if (!workflow) return;
    const step = workflow.steps.find((s) => s.id === run.currentStepId);
    if (!step) {
      run.status = "done";
      run.finishedAt = now();
      this.store.upsertWorkflowRun(run);
      return;
    }

    const entry: WorkflowLogEntry = { stepId: step.id, stepTitle: step.title, status: "running", at: now() };
    run.log.push(entry);
    this.store.upsertWorkflowRun(run);

    try {
      if (step.kind === "approval") {
        run.status = "waiting-approval";
        entry.status = "waiting";
        this.store.upsertWorkflowRun(run);
        this.store.bus.emit({ type: "toast", level: "info", text: `Approval needed: ${step.title}` });
        return;
      }
      if (step.kind === "delay") {
        const minutes = Math.max(0, step.delayMinutes ?? 1);
        entry.status = "waiting";
        this.store.upsertWorkflowRun(run);
        const timer = setTimeout(() => {
          this.#timers.delete(runId);
          entry.status = "done";
          run.currentStepId = step.next ?? null;
          this.store.upsertWorkflowRun(run);
          void this.advance(runId);
        }, minutes * 60_000);
        this.#timers.set(runId, timer);
        return;
      }
      if (step.kind === "condition") {
        const previous = [...run.log].reverse().find((l) => l.output)?.output ?? "";
        const matches = step.condition ? new RegExp(step.condition, "i").test(previous) : true;
        entry.status = matches ? "done" : "skipped";
        entry.output = matches ? "condition true" : "condition false";
        run.currentStepId = matches ? step.next ?? null : null;
        if (!matches) run.status = "done";
        this.store.upsertWorkflowRun(run);
        if (matches) void this.advance(runId);
        return;
      }
      // agent step
      const agentId = step.agentId ?? this.store.agents[0]?.id;
      if (!agentId) throw new Error("No agent assigned");
      const conversation = this.runtime.ensureDm(agentId);
      const prompt = (step.prompt ?? step.title).trim();
      const task = await this.runtime.enqueueTask({
        agentId,
        conversationId: conversation.id,
        title: `${workflow.name}: ${step.title}`,
        prompt,
      });
      entry.output = `task:${task.id}`;
      entry.status = "done";
      run.currentStepId = step.next ?? null;
      this.store.upsertWorkflowRun(run);
      void this.advance(runId);
    } catch (error) {
      entry.status = "failed";
      entry.output = error instanceof Error ? error.message : String(error);
      run.status = "failed";
      run.finishedAt = now();
      this.store.upsertWorkflowRun(run);
    }
  }

  approve(runId: string, approved: boolean): WorkflowRun {
    const run = this.store.workflowRun(runId);
    if (!run) throw new Error("Run not found");
    const workflow = this.store.workflow(run.workflowId);
    if (!workflow) throw new Error("Workflow not found");
    const entry = [...run.log].reverse().find((l) => l.status === "waiting");
    const step = workflow.steps.find((s) => s.id === run.currentStepId);
    if (entry) {
      entry.status = approved ? "done" : "skipped";
      entry.output = approved ? "approved" : "rejected";
    }
    if (!approved) {
      run.status = "cancelled";
      run.finishedAt = now();
      this.store.upsertWorkflowRun(run);
      return run;
    }
    run.status = "running";
    run.currentStepId = step?.next ?? null;
    this.store.upsertWorkflowRun(run);
    void this.advance(runId);
    return run;
  }

  cancel(runId: string): void {
    const timer = this.#timers.get(runId);
    if (timer) clearTimeout(timer);
    this.#timers.delete(runId);
    const run = this.store.workflowRun(runId);
    if (!run) return;
    run.status = "cancelled";
    run.finishedAt = now();
    this.store.upsertWorkflowRun(run);
  }
}

export function workflowFromTemplate(template: "weekly-report" | "review-and-ship" | "research-brief"): Omit<Workflow, "id" | "createdAt" | "updatedAt"> {
  const step = (kind: WorkflowStep["kind"], title: string, extra: Partial<WorkflowStep> = {}): WorkflowStep => ({
    id: id("wfstep"),
    kind,
    title,
    ...extra,
  });
  if (template === "weekly-report") {
    const s1 = step("agent", "Summarize last week's activity", { prompt: "Summarize what this crew shipped last week from git logs and task history. Write weekly-report.md." });
    const s2 = step("agent", "Collect usage numbers", { prompt: "Collect token usage and task counts per agent and append them to weekly-report.md." });
    const s3 = step("agent", "Write the weekly report", { prompt: "Turn weekly-report.md into a polished weekly update with highlights and risks." });
    const s4 = step("approval", "Post the report?");
    s1.next = s2.id; s2.next = s3.id; s3.next = s4.id; s4.next = null;
    return { name: "Weekly report", description: "Summarize, collect numbers, write, then ask before posting.", icon: "📊", steps: [s1, s2, s3, s4], enabled: true };
  }
  if (template === "review-and-ship") {
    const s1 = step("agent", "Implement the change", { prompt: "Implement the requested change in the workspace and run the tests." });
    const s2 = step("agent", "Review the diff", { prompt: "Review the current git diff for bugs and security issues. Report findings." });
    const s3 = step("approval", "Open the pull request?");
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Review and ship", description: "Implement, review, approve, then open a PR.", icon: "🚢", steps: [s1, s2, s3], enabled: true };
  }
  const s1 = step("agent", "Research the topic", { prompt: "Research the topic using web search. Save sources to research.md." });
  const s2 = step("agent", "Write the brief", { prompt: "Write a concise sourced brief from research.md." });
  s1.next = s2.id; s2.next = null;
  return { name: "Research brief", description: "Research with sources, then write a brief.", icon: "🔎", steps: [s1, s2], enabled: true };
}

export function describeWorkflow(workflow: Workflow): string {
  return `${workflow.name}: ${workflow.steps.map((s) => s.title).join(" → ")}`;
}

export function workflowPreview(workflow: Workflow): string {
  return truncate(workflow.steps.map((s) => s.title).join(" → "), 160);
}