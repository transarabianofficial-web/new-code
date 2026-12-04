import type { Workflow, WorkflowLogEntry, WorkflowRun, WorkflowStep } from "@opencrew/contracts";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { id, now, truncate } from "./util";

/**
 * Workflow engine: ordered steps of agent work, approvals, conditions and delays.
 * OpenCrew workflow model: "Combine agents, models and approval steps into clear,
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

export type WorkflowTemplateId =
  | "morning-brief"
  | "answer-issues"
  | "weekly-report"
  | "price-watch"
  | "post-with-picture"
  | "blank"
  | "review-and-ship"
  | "research-brief";

export function workflowFromTemplate(template: WorkflowTemplateId): Omit<Workflow, "id" | "createdAt" | "updatedAt"> {
  const step = (kind: WorkflowStep["kind"], title: string, extra: Partial<WorkflowStep> = {}): WorkflowStep => ({
    id: id("wfstep"),
    kind,
    title,
    ...extra,
  });
  if (template === "morning-brief") {
    const s1 = step("agent", "Gather news on your topics", { prompt: "Fetch top 5 news updates on the configured topics using web search or browser tools." });
    const s2 = step("agent", "Write 5-line morning brief", { prompt: "Distill the gathered items into 5 concise, high-signal bullet lines with links in morning-brief.md." });
    const s3 = step("agent", "Post morning brief summary", { prompt: "Deliver the 5-line morning brief clearly to the chat." });
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Morning brief", description: "Every morning at 08:00, get 5 lines of news on your topics.", icon: "☀️", schedule: "08:00", steps: [s1, s2, s3], enabled: true };
  }
  if (template === "answer-issues") {
    const s1 = step("agent", "Inspect newly opened issue", { prompt: "Inspect the new GitHub issue or bug report, reproduce it in the workspace, and gather root cause." });
    const s2 = step("agent", "Draft reply & propose label", { prompt: "Draft a helpful maintainer reply and select the right triage label." });
    const s3 = step("approval", "Post reply and apply label?");
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Answer new issues", description: "When someone opens a GitHub issue, reply to it and add a label.", icon: "🐛", steps: [s1, s2, s3], enabled: true };
  }
  if (template === "weekly-report") {
    const s1 = step("agent", "Summarize last week's activity", { prompt: "Summarize what this crew shipped last week from git logs and task history. Write weekly-report.md." });
    const s2 = step("agent", "Collect usage numbers", { prompt: "Collect token usage and task counts per agent and append them to weekly-report.md." });
    const s3 = step("approval", "Approve weekly report before sending?");
    const s4 = step("agent", "Send the weekly report", { prompt: "Finalize weekly-report.md into a crisp executive report and publish it." });
    s1.next = s2.id; s2.next = s3.id; s3.next = s4.id; s4.next = null;
    return { name: "Weekly report", description: "Every Friday at 16:00, sum up the week. You approve it before it is sent.", icon: "📊", schedule: "16:00", steps: [s1, s2, s3, s4], enabled: true };
  }
  if (template === "price-watch") {
    const s1 = step("agent", "Open product page in browser", { prompt: "Use the built-in browser tool to open the tracked product page and read the current price." });
    const s2 = step("condition", "Check if price is below limit", { condition: "below|drop|\\$" });
    const s3 = step("agent", "Send price drop alert", { prompt: "Summarize the price change, compare against the target threshold, and notify the user." });
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Price watch", description: "Every morning at 09:00, check a product price. Get a notification when it is below your limit.", icon: "🏷️", schedule: "09:00", steps: [s1, s2, s3], enabled: true };
  }
  if (template === "post-with-picture") {
    const s1 = step("agent", "Expand idea into post", { prompt: "Write a punchy, high-engagement short post based on the user's idea. Save draft to post.md." });
    const s2 = step("agent", "Create square picture asset", { prompt: "Generate or render a clean square SVG/PNG cover visual matching post.md and save it in the workspace." });
    s1.next = s2.id; s2.next = null;
    return { name: "Post with a picture", description: "Write one idea. Get a short post and a square picture for it.", icon: "🖼️", steps: [s1, s2], enabled: true };
  }
  if (template === "blank") {
    const s1 = step("agent", "First step", { prompt: "Describe what this agent should accomplish." });
    s1.next = null;
    return { name: "Untitled workflow", description: "Custom multi-step agent workflow.", icon: "✨", steps: [s1], enabled: true };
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