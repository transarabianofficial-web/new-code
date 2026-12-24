import { WORKFLOW_TEMPLATES, type Workflow, type WorkflowLogEntry, type WorkflowRun, type WorkflowStep } from "@opencrew/contracts";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { id, now, truncate } from "./util";

export function isScheduleDue(scheduleValue: string | undefined, lastRunAt: string | undefined, date: Date): boolean {
  const schedule = scheduleValue?.trim();
  if (!schedule) return false;
  const last = lastRunAt ? new Date(lastRunAt) : null;
  if (last && Number.isNaN(last.getTime())) return false;
  const every = /^@every\s+(\d+)([mh])$/i.exec(schedule);
  if (every) {
    const amount = Number(every[1]);
    if (amount <= 0) return false;
    const ms = amount * (every[2]?.toLowerCase() === "h" ? 3_600_000 : 60_000);
    return !last || date.getTime() - last.getTime() >= ms;
  }
  const daily = /^(\d{1,2}):(\d{2})$/.exec(schedule);
  if (daily) {
    const hour = Number(daily[1]);
    const minute = Number(daily[2]);
    if (hour > 23 || minute > 59) return false;
    const due = date.getHours() === hour && date.getMinutes() === minute;
    return due && (!last || date.getTime() - last.getTime() >= 60 * 60_000);
  }
  return false;
}

/**
 * Workflow engine: ordered steps of agent work, approvals, conditions and delays.
 * OpenCrew workflow model: "Combine agents, models and approval steps into clear,
 * multi-step workflows" — workflow runs and step logs are persisted for inspection.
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

    // Agent work schedules use the same local scheduler and supported HH:MM / @every syntax.
    for (const agent of this.store.agents) {
      const isVideoProductionMember = this.store.teams.some(
        (team) => team.domain === "video-production" && team.members.some((member) => member.agentId === agent.id),
      );
      if (isVideoProductionMember) continue;
      const work = agent.workSchedule;
      if (!work?.schedule || !work.prompt.trim()) continue;
      if (!isScheduleDue(work.schedule, agent.lastScheduledWorkAt, nowDate)) continue;
      agent.lastScheduledWorkAt = nowDate.toISOString();
      this.store.upsertAgent(agent);
      const conversation = this.runtime.ensureDm(agent.id);
      await this.runtime.enqueueTask({
        agentId: agent.id,
        conversationId: conversation.id,
        title: `Scheduled work · ${agent.name}`,
        prompt: work.prompt,
        freshContext: true,
      }).catch(() => undefined);
    }
  }

  isDue(workflow: Workflow, date: Date): boolean {
    return isScheduleDue(workflow.schedule, workflow.lastRunAt, date);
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
        if (!matches) {
          run.status = "done";
          run.finishedAt = now();
        }
        this.store.upsertWorkflowRun(run);
        if (matches) void this.advance(runId);
        return;
      }
      // agent step
      const selectedAgent = step.agentId
        ? this.store.agent(step.agentId)
        : this.store.agents.find((agent) => !agent.teamOnly);
      if (!selectedAgent) throw new Error(step.agentId ? "Agent not found" : "No standalone agent assigned");
      const isVideoProductionMember = this.store.teams.some(
        (team) => team.domain === "video-production" && team.members.some((member) => member.agentId === selectedAgent.id),
      );
      if (isVideoProductionMember) throw new Error("YouTube specialists can only run through the sequential production pipeline and its approval gates.");
      if (selectedAgent.teamOnly) throw new Error("Team-only agents can only run through their team workflows.");
      const agentId = selectedAgent.id;
      // Share history only with steps for this agent in this workflow run. The next run gets
      // a new archived context, while the WorkflowRun log remains the user-visible history.
      const conversation = this.runtime.ensureRunConversation(agentId, run.id, workflow.name);
      const prompt = (step.prompt ?? step.title).trim();
      const result = await this.runtime.enqueueTaskAndWait({
        agentId,
        conversationId: conversation.id,
        title: `${workflow.name}: ${step.title}`,
        prompt,
      });
      if (result.task.status === "cancelled") {
        entry.status = "skipped";
        entry.output = "Agent task cancelled";
        run.status = "cancelled";
        run.finishedAt = now();
        this.store.upsertWorkflowRun(run);
        return;
      }
      if (result.task.status !== "done") {
        throw new Error(result.error ?? result.task.error ?? `Agent task ${result.task.status}`);
      }
      entry.output = truncate(result.replyText || `Completed task ${result.task.id}`, 12_000);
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

export type { WorkflowTemplateId } from "@opencrew/contracts";

export function workflowFromTemplate(template: import("@opencrew/contracts").WorkflowTemplateId): Omit<Workflow, "id" | "createdAt" | "updatedAt"> {
  const definition = WORKFLOW_TEMPLATES.find((candidate) => candidate.id === template);
  if (!definition) throw new Error(`Unknown workflow template: ${template}`);
  const steps: WorkflowStep[] = definition.steps.map((step) => ({
    id: id("wfstep"),
    ...step,
  }));
  for (let index = 0; index < steps.length; index += 1) {
    steps[index]!.next = steps[index + 1]?.id ?? null;
  }
  return {
    name: definition.name,
    description: definition.description,
    icon: definition.icon,
    schedule: definition.schedule,
    steps,
    enabled: !definition.schedule,
  };
}

export function describeWorkflow(workflow: Workflow): string {
  return `${workflow.name}: ${workflow.steps.map((s) => s.title).join(" → ")}`;
}

export function workflowPreview(workflow: Workflow): string {
  return truncate(workflow.steps.map((s) => s.title).join(" → "), 160);
}