import { createHash, randomBytes } from "node:crypto";
import { RE2JS } from "re2js";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import type { Workflow, WorkflowLogEntry, WorkflowRun, WorkflowStep } from "@opencrew/contracts";
import { resolveRealPathInsideRoot } from "./path-safety";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { id, now, truncate } from "./util";

const MAX_WORKFLOW_STEPS = 200;
const MAX_WATCH_FILE_BYTES = 16 * 1024 * 1024;
type WatchSnapshot = { identity: string; hash: string };
type WatchCheck = { kind: "baseline" | "unchanged" | "changed"; snapshot: WatchSnapshot } | { kind: "error"; reason: string };

export class WorkflowBusyError extends Error {
  constructor() { super("This workflow already has an active run. Wait for it to finish or cancel it before starting another; external events are not queued."); this.name = "WorkflowBusyError"; }
}
export class WorkflowTriggerDisabledError extends Error {
  constructor(message = "Workflow is disabled; the external trigger was not run or queued.") { super(message); this.name = "WorkflowTriggerDisabledError"; }
}

/** Return a user-facing reason for unsupported schedules, or null if valid. */
export function validateWorkflowSchedule(value: string): string | null {
  const schedule = value.trim();
  const interval = /^@every\s+(\d+)([mh])$/i.exec(schedule);
  if (interval) {
    const amount = Number(interval[1]);
    const duration = amount * (interval[2]?.toLowerCase() === "h" ? 3_600_000 : 60_000);
    return Number.isSafeInteger(amount) && amount > 0 && Number.isSafeInteger(duration) ? null : "Interval must be a positive, safely representable number of minutes or hours.";
  }
  const daily = /^(\d{1,2}):(\d{2})$/.exec(schedule);
  if (daily && Number(daily[1]) <= 23 && Number(daily[2]) <= 59) return null;
  return "Use @every 15m, @every 2h, or a local time such as 09:00. Cron expressions are not supported.";
}

function compileSafeRegex(pattern: string): RE2JS {
  if (pattern.length > 300) {
    throw new Error("Condition regex pattern exceeds 300 characters");
  }
  // RE2-style matching avoids catastrophic backtracking. Unsupported syntax,
  // including lookaround and backreferences, fails the workflow rather than
  // falling back to JavaScript's potentially exponential RegExp engine.
  try {
    return RE2JS.compile(pattern, RE2JS.CASE_INSENSITIVE);
  } catch (error) {
    throw new Error(`Invalid or unsupported workflow condition (RE2 syntax): ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Workflow engine: ordered steps of agent work, approvals, conditions and delays.
 * OpenCrew workflow model: "Combine agents, models and approval steps into clear,
 * multi-step workflows" — interrupted runs fail closed rather than being replayed.
 */
export class WorkflowEngine {
  #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #runHops = new Map<string, number>();
  #watchHashes = new Map<string, WatchSnapshot>();
  #watchErrors = new Map<string, string>();
  #scheduleErrors = new Map<string, string>();
  #ticking = false;
  #waitingTasks = new Map<string, { taskId: string; unsubscribe: () => void }>();

  constructor(
    private readonly store: Store,
    private readonly runtime: AgentRuntime,
    readonly automaticTriggersPaused = false,
  ) {}

  startScheduler(): void {
    this.recoverInterruptedRuns();
    if (this.automaticTriggersPaused) return;
    // Evaluate cron-ish schedules once a minute. Supports "@every Nm" and "HH:MM" daily.
    setInterval(() => void this.tick(), 60_000).unref();
    void this.tick();
  }

  /** Do not replay an interrupted run: external side effects may already have happened. */
  recoverInterruptedRuns(): void {
    for (const run of this.store.workflowRuns) {
      if (run.status !== "running") continue;
      run.status = "failed";
      run.finishedAt = now();
      const current = [...run.log].reverse().find((entry) => entry.status === "running" || entry.status === "waiting");
      if (current) {
        current.status = "failed";
        current.output = `${current.output ? `${current.output}\n` : ""}Interrupted by server restart; outcome and side effects require inspection before retry.`;
      } else {
        run.log.push({ stepId: run.currentStepId ?? "restart", stepTitle: "Restart recovery", status: "failed", output: "Interrupted by server restart; inspect side effects before retry.", at: now() });
      }
      const workflow = this.store.workflow(run.workflowId);
      if (workflow) {
        workflow.lastStatus = "failed";
        // Avoid treating an interrupted scheduled run as immediately due again.
        workflow.lastRunAt = now();
        this.store.upsertWorkflow(workflow);
      }
      this.store.upsertWorkflowRun(run);
    }
  }

  async tick(): Promise<void> {
    if (this.automaticTriggersPaused || this.#ticking) return;
    this.#ticking = true;
    try {
      const nowDate = new Date();
      for (const workflow of this.store.workflows) {
        if (!workflow.enabled) continue;
        if (this.store.workflowRuns.some((run) => run.workflowId === workflow.id && (run.status === "running" || run.status === "waiting-approval"))) continue;
        if (workflow.triggerKind === "file-watch") {
          if (!workflow.watchPath?.trim()) {
            const reason = "No watch path configured.";
            if (this.#watchErrors.get(workflow.id) !== reason) this.recordWatchFailure(workflow, reason);
            this.#watchErrors.set(workflow.id, reason);
            continue;
          }
          const watchPath = workflow.watchPath;
          const check = await this.checkFileWatchChanged(workflow);
          if (!workflow.enabled || workflow.triggerKind !== "file-watch" || workflow.watchPath !== watchPath || this.store.workflowRuns.some((run) => run.workflowId === workflow.id && (run.status === "running" || run.status === "waiting-approval"))) continue;
          if (check.kind === "error") {
            if (this.#watchErrors.get(workflow.id) !== check.reason) this.recordWatchFailure(workflow, check.reason);
            this.#watchErrors.set(workflow.id, check.reason);
          } else {
            if (check.kind === "changed") {
              try {
                await this.run(workflow.id, { triggerPayloadSummary: `File changed: ${workflow.watchPath}` });
                this.#watchHashes.set(workflow.id, check.snapshot);
                this.#watchErrors.delete(workflow.id);
              } catch (error) {
                const reason = `Unable to start workflow: ${error instanceof Error ? error.message : String(error)}`;
                if (this.#watchErrors.get(workflow.id) !== reason) this.recordWatchFailure(workflow, reason);
                this.#watchErrors.set(workflow.id, reason);
              }
            } else {
              this.#watchHashes.set(workflow.id, check.snapshot);
              this.#watchErrors.delete(workflow.id);
            }
          }
          continue;
        }
        // Explicit manual/webhook/email triggers must not wake on a stale schedule.
        // Older workflows with no triggerKind retain their historical scheduling.
        if (workflow.triggerKind && workflow.triggerKind !== "schedule") continue;
        if (!workflow.schedule?.trim()) {
          if (workflow.triggerKind === "schedule") this.recordScheduleFailureOnce(workflow, "No schedule configured.");
          continue;
        }
        const invalid = validateWorkflowSchedule(workflow.schedule);
        if (invalid) { this.recordScheduleFailureOnce(workflow, invalid); continue; }
        if (workflow.lastRunAt && !Number.isFinite(Date.parse(workflow.lastRunAt))) {
          this.recordScheduleFailureOnce(workflow, "The previous run time is invalid; inspect the workflow before scheduling.");
          continue;
        }
        this.#scheduleErrors.delete(workflow.id);
        if (this.#timers.has(workflow.id) || !this.isDue(workflow, nowDate)) continue;
        await this.run(workflow.id, { fromScheduler: true }).catch(() => undefined);
      }
    } finally {
      this.#ticking = false;
    }
  }

  private recordScheduleFailureOnce(workflow: Workflow, reason: string): void {
    if (this.#scheduleErrors.get(workflow.id) === reason) return;
    this.#scheduleErrors.set(workflow.id, reason);
    const timestamp = now();
    workflow.lastStatus = "failed";
    this.store.upsertWorkflow(workflow);
    this.store.upsertWorkflowRun({
      id: id("wfrun"), workflowId: workflow.id, status: "failed", currentStepId: null,
      log: [{ stepId: "schedule", stepTitle: "Schedule validation", status: "failed", output: reason, at: timestamp }],
      startedAt: timestamp, finishedAt: timestamp,
    });
    this.store.bus.emit({ type: "toast", level: "error", text: `Invalid schedule for "${workflow.name}"; inspect workflow history.` });
  }

  private recordWatchFailure(workflow: Workflow, reason: string): WorkflowRun {
    const timestamp = now();
    workflow.lastStatus = "failed";
    workflow.lastRunAt = timestamp;
    this.store.upsertWorkflow(workflow);
    const run: WorkflowRun = {
      id: id("wfrun"), workflowId: workflow.id, status: "failed", currentStepId: null,
      log: [{ stepId: "file-watch", stepTitle: "File watch check", status: "failed", output: `File watch could not be checked: ${reason}`, at: timestamp }],
      startedAt: timestamp, finishedAt: timestamp,
    };
    this.store.upsertWorkflowRun(run);
    this.store.bus.emit({ type: "toast", level: "error", text: `File watch failed for "${workflow.name}"; inspect workflow history.` });
    return run;
  }

  private async checkFileWatchChanged(workflow: Workflow): Promise<WatchCheck> {
    if (!workflow.watchPath) return { kind: "error", reason: "No watch path configured." };
    const primaryAgentId = workflow.steps.find((s) => s.agentId)?.agentId ?? this.store.agents[0]?.id;
    const agent = primaryAgentId ? this.store.agent(primaryAgentId) : undefined;
    if (!agent) return { kind: "error", reason: "The assigned agent is unavailable." };
    try {
      const ws = this.runtime.workspaceFor(agent);
      const identity = JSON.stringify([agent.id, ws, workflow.watchPath]);
      const safePath = await resolveRealPathInsideRoot(ws, workflow.watchPath);
      // O_NONBLOCK prevents FIFOs from hanging the scheduler on supported platforms.
      const file = await open(safePath, constants.O_RDONLY | constants.O_NONBLOCK);
      let hash: string;
      try {
        const before = await file.stat();
        if (!before.isFile()) throw new Error("Watch path must be a regular file.");
        if (before.size > MAX_WATCH_FILE_BYTES) throw new Error("Watch file exceeds the 16 MiB limit.");
        const digest = createHash("sha256");
        const buffer = Buffer.alloc(64 * 1024);
        let total = 0;
        for (;;) {
          const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, MAX_WATCH_FILE_BYTES + 1 - total), null);
          if (!bytesRead) break;
          total += bytesRead;
          if (total > MAX_WATCH_FILE_BYTES) throw new Error("Watch file exceeds the 16 MiB limit.");
          digest.update(buffer.subarray(0, bytesRead));
        }
        const after = await file.stat();
        if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs || total !== after.size) {
          throw new Error("Watch file changed while being read; it will be checked again.");
        }
        hash = digest.digest("hex");
      } finally { await file.close(); }
      const snapshot = { identity, hash };
      const prev = this.#watchHashes.get(workflow.id);
      return { kind: !prev || prev.identity !== identity ? "baseline" : prev.hash === hash ? "unchanged" : "changed", snapshot };
    } catch (error) {
      return { kind: "error", reason: error instanceof Error ? error.message : String(error) };
    }
  }

  regenerateSecret(workflowId: string): Workflow {
    const wf = this.store.workflow(workflowId);
    if (!wf) throw new Error("Workflow not found");
    wf.webhookSecret = `ocwh_${randomBytes(18).toString("hex")}`;
    wf.updatedAt = now();
    return this.store.upsertWorkflow(wf);
  }

  async triggerWebhook(workflowId: string, payload?: unknown): Promise<WorkflowRun> {
    if (this.automaticTriggersPaused) throw new WorkflowTriggerDisabledError("Automatic workflow triggers are paused for this server; the event was not run or queued.");
    const wf = this.store.workflow(workflowId);
    if (!wf) throw new Error("Workflow not found");
    if (!wf.enabled) throw new WorkflowTriggerDisabledError();
    const serialized =
      typeof payload === "string"
        ? payload
        : payload && typeof payload === "object"
          ? JSON.stringify(payload, null, 2)
          : "";
    const triggerPayloadSummary = serialized ? truncate(serialized, 1800) : "Event trigger received";
    return this.run(workflowId, { fromScheduler: false, triggerPayloadSummary });
  }

  isDue(workflow: Workflow, date: Date): boolean {
    const schedule = workflow.schedule?.trim();
    if (!schedule || validateWorkflowSchedule(schedule)) return false;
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

  async run(
    workflowId: string,
    options: { fromScheduler?: boolean; triggerPayloadSummary?: string } = {},
  ): Promise<WorkflowRun> {
    const workflow = this.store.workflow(workflowId);
    if (!workflow) throw new Error("Workflow not found");
    const isBusy = () => this.store.workflowRuns.some((run) => run.workflowId === workflowId && (run.status === "running" || run.status === "waiting-approval"));
    if (isBusy()) throw new WorkflowBusyError();

    // Only a configured file source can support a quiet skip. A lack of app
    // messages is not evidence that an external or time-based task is empty.
    let watchSnapshot: WatchSnapshot | undefined;
    if (options.fromScheduler && workflow.quietWhenEmpty && workflow.watchPath) {
      const watchedPath = workflow.watchPath;
      const triggerKind = workflow.triggerKind;
      const check = await this.checkFileWatchChanged(workflow);
      if (isBusy()) throw new WorkflowBusyError();
      if (!workflow.enabled || workflow.triggerKind !== triggerKind || workflow.watchPath !== watchedPath) throw new Error("Workflow trigger changed during the scheduled check; no run was started.");
      if (check.kind === "error") return this.recordWatchFailure(workflow, check.reason);
      this.#watchErrors.delete(workflow.id);
      watchSnapshot = check.snapshot;
      if (check.kind !== "changed") {
        this.#watchHashes.set(workflow.id, check.snapshot);
        const checkedAt = workflow.lastRunAt;
        workflow.lastRunAt = now();
        workflow.lastStatus = "quiet-skip";
        workflow.quietSkipsCount = (workflow.quietSkipsCount ?? 0) + 1;
        this.store.upsertWorkflow(workflow);
        const skippedRun: WorkflowRun = {
          id: id("wfrun"),
          workflowId,
          status: "done",
          currentStepId: null,
          quietSkipped: true,
          log: [
            {
              stepId: "quiet-gate",
              stepTitle: "Quiet-When-Empty Gate",
              status: "skipped",
              output: `Skipped: no file change was detected${checkedAt ? ` since the previous run (${checkedAt})` : ""}. The file may be unchanged or newly baselined. Token savings were not measured.`,
              at: now(),
            },
          ],
          startedAt: now(),
          finishedAt: now(),
        };
        this.store.upsertWorkflowRun(skippedRun);
        return skippedRun;
      }
    }

    const run: WorkflowRun = {
      id: id("wfrun"),
      workflowId,
      status: "running",
      currentStepId: workflow.steps[0]?.id ?? null,
      stepSnapshot: structuredClone(workflow.steps),
      ...(options.triggerPayloadSummary ? { triggerPayloadSummary: options.triggerPayloadSummary } : {}),
      log: [],
      startedAt: now(),
    };
    workflow.lastRunAt = now();
    workflow.lastStatus = "ran";
    this.store.upsertWorkflow(workflow);
    this.store.upsertWorkflowRun(run);
    if (watchSnapshot) this.#watchHashes.set(workflow.id, watchSnapshot);
    this.store.logActivity({ kind: "workflow.started", summary: `Workflow "${workflow.name}" started` });
    void this.advance(run.id);
    return run;
  }

  async advance(runId: string): Promise<void> {
    const run = this.store.workflowRun(runId);
    if (!run || run.status !== "running") {
      this.#runHops.delete(runId);
      return;
    }
    const hops = (this.#runHops.get(runId) ?? 0) + 1;
    this.#runHops.set(runId, hops);
    if (hops > MAX_WORKFLOW_STEPS) {
      run.status = "failed";
      run.finishedAt = now();
      run.log.push({
        stepId: run.currentStepId ?? "cycle-guard",
        stepTitle: "Step Cycle Guard",
        status: "failed",
        output: `Workflow exceeded maximum ${MAX_WORKFLOW_STEPS} transitions (possible cycle)`,
        at: now(),
      });
      this.#runHops.delete(runId);
      this.store.upsertWorkflowRun(run);
      return;
    }
    const workflow = this.store.workflow(run.workflowId);
    if (!workflow || !run.stepSnapshot || (run.currentStepId !== null && !run.stepSnapshot.some((s) => s.id === run.currentStepId))) {
      run.status = "failed";
      run.finishedAt = now();
      run.log.push({ stepId: run.currentStepId ?? "definition", stepTitle: "Workflow definition", status: "failed", output: "Workflow definition or step snapshot is unavailable. Inspect prior effects and start a new run after review.", at: now() });
      this.#runHops.delete(runId);
      if (workflow) { workflow.lastStatus = "failed"; this.store.upsertWorkflow(workflow); }
      this.store.upsertWorkflowRun(run);
      return;
    }
    const step = run.stepSnapshot.find((s) => s.id === run.currentStepId);
    if (!step) {
      this.#runHops.delete(runId);
      run.status = "done";
      run.finishedAt = now();
      workflow.lastStatus = "ran";
      this.store.upsertWorkflow(workflow);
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
        workflow.lastStatus = "waiting-approval";
        this.store.upsertWorkflow(workflow);
        this.store.upsertWorkflowRun(run);
        this.store.bus.emit({ type: "toast", level: "info", text: `Approval needed: ${step.title}` });
        return;
      }
      if (step.kind === "delay") {
        const minutes = Math.min(1440, Math.max(0, Number(step.delayMinutes ?? 1) || 0));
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
        const previousEntry = [...run.log].reverse().find((l) => l.output);
        // Older logs lack the flag; an 8,000-character task output may have
        // been truncated by an earlier version, so treat it as uncertain.
        const truncated = previousEntry?.outputTruncated === true ||
          (previousEntry?.outputTruncated === undefined && Boolean(previousEntry?.taskId) && (previousEntry?.output?.length ?? 0) >= 8000);
        if (step.condition && truncated) throw new Error("Cannot evaluate condition: the prior agent output was truncated. Inspect the full response and revise the workflow before retrying.");
        const matches = step.condition ? compileSafeRegex(step.condition).test(previousEntry?.output ?? "") : true;
        entry.status = matches ? "done" : "skipped";
        entry.output = matches ? "condition true" : "condition false";
        run.currentStepId = matches ? step.next ?? null : null;
        if (!matches) {
          this.#runHops.delete(runId);
          run.status = "done";
          run.finishedAt = now();
          workflow.lastStatus = "ran";
          this.store.upsertWorkflow(workflow);
        }
        this.store.upsertWorkflowRun(run);
        if (matches) void this.advance(runId);
        return;
      }
      // agent step
      const agentId = step.agentId ?? this.store.agents[0]?.id;
      if (!agentId) throw new Error("No agent assigned");
      const conversation = this.runtime.ensureDm(agentId);
      const basePrompt = (step.prompt ?? step.title).trim();
      const prompt =
        run.log.length === 1 && run.triggerPayloadSummary
          ? `${basePrompt}\n\n[Trigger Payload]\n${run.triggerPayloadSummary}`
          : basePrompt;
      entry.status = "waiting";
      this.store.upsertWorkflowRun(run);
      const task = await this.runtime.enqueueTask({
        agentId,
        conversationId: conversation.id,
        title: `${workflow.name}: ${step.title}`,
        prompt,
      });
      entry.taskId = task.id;
      entry.output = `Waiting for task ${task.id}; provider completion is not independent verification.`;
      const latestRun = this.store.workflowRun(runId);
      if (!latestRun || latestRun.status !== "running") {
        // Cancellation may race with enqueue. Avoid leaving the just-created task running.
        if (latestRun?.status === "cancelled") void this.runtime.cancelTask(task.id).catch(() => undefined);
        return;
      }
      this.store.upsertWorkflowRun(run);
      let handled = false;
      const finishTask = (latest: typeof task) => {
        if (handled || !["done", "failed", "cancelled"].includes(latest.status)) return;
        handled = true;
        const pending = this.#waitingTasks.get(runId);
        pending?.unsubscribe();
        this.#waitingTasks.delete(runId);
        if (run.status !== "running" || run.currentStepId !== step.id) return;
        if (latest.status !== "done") {
          entry.status = "failed";
          entry.output = `Task ${latest.id} ${latest.status}: ${latest.error ?? "no further details"}`;
          run.status = "failed";
          run.finishedAt = now();
          workflow.lastStatus = "failed";
          this.#runHops.delete(runId);
          this.store.upsertWorkflow(workflow);
          this.store.upsertWorkflowRun(run);
          return;
        }
        const replyMessage = latest.resultMessageId ? this.store.message(latest.resultMessageId) : undefined;
        if (!replyMessage || !replyMessage.text.trim() || replyMessage.text.trim() === "(no output)" || replyMessage.stoppedEarly || replyMessage.stopReason === "refusal") {
          entry.status = "failed";
          entry.output = `Task ${latest.id} ended without a usable final response or requested further input. Inspect the agent response before retrying; outcome not independently verified.`;
          run.status = "failed";
          run.finishedAt = now();
          workflow.lastStatus = "failed";
          this.#runHops.delete(runId);
          this.store.upsertWorkflow(workflow);
          this.store.upsertWorkflowRun(run);
          return;
        }
        entry.output = truncate(replyMessage.text, 8000);
        entry.outputTruncated = replyMessage.text.length > 8000;
        entry.status = "done";
        run.currentStepId = step.next ?? null;
        this.store.upsertWorkflowRun(run);
        void this.advance(runId);
      };
      const unsubscribe = this.store.bus.subscribe((event) => {
        if (event.type === "task.upsert" && event.task.id === task.id) finishTask(event.task);
      });
      this.#waitingTasks.set(runId, { taskId: task.id, unsubscribe });
      // The task may have completed while enqueueTask was resolving, before subscription.
      finishTask(this.store.task(task.id) ?? task);
    } catch (error) {
      if (this.store.workflowRun(runId)?.status !== "running") return;
      entry.status = "failed";
      entry.output = error instanceof Error ? error.message : String(error);
      run.status = "failed";
      run.finishedAt = now();
      workflow.lastStatus = "failed";
      this.#runHops.delete(runId);
      this.store.upsertWorkflow(workflow);
      this.store.upsertWorkflowRun(run);
    }
  }

  approve(runId: string, approved: boolean): WorkflowRun {
    const run = this.store.workflowRun(runId);
    if (!run) throw new Error("Run not found");
    if (run.status !== "waiting-approval") throw new Error("Workflow run is not waiting for an approval step");
    const entry = [...run.log].reverse().find((l) => l.status === "waiting");
    if (!approved) {
      if (entry) { entry.status = "skipped"; entry.output = "rejected"; }
      run.status = "cancelled";
      run.finishedAt = now();
      this.#runHops.delete(runId);
      this.store.upsertWorkflowRun(run);
      return run;
    }
    const workflow = this.store.workflow(run.workflowId);
    const step = run.stepSnapshot?.find((s) => s.id === run.currentStepId);
    if (!workflow || step?.kind !== "approval" || !entry || entry.stepId !== step.id) {
      throw new Error("Cannot approve: the original workflow step snapshot is unavailable or inconsistent. Reject this run and inspect prior effects before starting again.");
    }
    entry.status = "done";
    entry.output = "approved";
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
    if (!run || (run.status !== "running" && run.status !== "waiting-approval")) return;
    run.status = "cancelled";
    run.finishedAt = now();
    this.#runHops.delete(runId);
    const pending = this.#waitingTasks.get(runId);
    if (pending) {
      pending.unsubscribe();
      this.#waitingTasks.delete(runId);
      void this.runtime.cancelTask(pending.taskId).catch(() => undefined);
    }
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
  | "ship-pr-loop"
  | "bug-triage-fix"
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
    return { name: "Morning brief", description: "Every morning at 08:00, get 5 lines of news on your topics.", icon: "☀️", schedule: "08:00", steps: [s1, s2, s3], enabled: false };
  }
  if (template === "answer-issues") {
    const s1 = step("agent", "Inspect newly opened issue", { prompt: "Inspect the new GitHub issue or bug report, reproduce it in the workspace, and gather root cause." });
    const s2 = step("agent", "Draft reply & propose label", { prompt: "Draft a helpful maintainer reply and select the right triage label." });
    const s3 = step("approval", "Post reply and apply label?");
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Answer new issues", description: "When someone opens a GitHub issue, reply to it and add a label.", icon: "🐛", steps: [s1, s2, s3], enabled: false };
  }
  if (template === "weekly-report") {
    const s1 = step("agent", "Summarize last week's activity", { prompt: "Summarize what this crew shipped last week from git logs and task history. Write weekly-report.md." });
    const s2 = step("agent", "Collect usage numbers", { prompt: "Collect token usage and task counts per agent and append them to weekly-report.md." });
    const s3 = step("approval", "Approve weekly report before sending?");
    const s4 = step("agent", "Send the weekly report", { prompt: "Finalize weekly-report.md into a crisp executive report and publish it." });
    s1.next = s2.id; s2.next = s3.id; s3.next = s4.id; s4.next = null;
    return { name: "Weekly report", description: "Manually prepare a weekly report for review. Weekly scheduling is not supported.", icon: "📊", steps: [s1, s2, s3, s4], enabled: false };
  }
  if (template === "price-watch") {
    const s1 = step("agent", "Open product page in browser", { prompt: "Use the built-in browser tool to open the tracked product page and read the current price." });
    const s2 = step("condition", "Check if price is below limit", { condition: "below|drop|\\$" });
    const s3 = step("agent", "Send price drop alert", { prompt: "Summarize the price change, compare against the target threshold, and notify the user." });
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Price watch", description: "Every morning at 09:00, check a product price. Get a notification when it is below your limit.", icon: "🏷️", schedule: "09:00", steps: [s1, s2, s3], enabled: false };
  }
  if (template === "post-with-picture") {
    const s1 = step("agent", "Expand idea into post", { prompt: "Write a punchy, high-engagement short post based on the user's idea. Save draft to post.md." });
    const s2 = step("agent", "Create square picture asset", { prompt: "Generate or render a clean square SVG/PNG cover visual matching post.md and save it in the workspace." });
    s1.next = s2.id; s2.next = null;
    return { name: "Post with a picture", description: "Write one idea. Get a short post and a square picture for it.", icon: "🖼️", steps: [s1, s2], enabled: false };
  }
  if (template === "blank") {
    const s1 = step("agent", "First step", { prompt: "Describe what this agent should accomplish." });
    s1.next = null;
    return { name: "Untitled workflow", description: "Custom multi-step agent workflow.", icon: "✨", steps: [s1], enabled: false };
  }
  if (template === "review-and-ship") {
    const s1 = step("agent", "Implement the change", { prompt: "Implement the requested change in the workspace and run the tests." });
    const s2 = step("agent", "Review the diff", { prompt: "Review the current git diff for bugs and security issues. Report findings." });
    const s3 = step("approval", "Open the pull request?");
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return { name: "Review and ship", description: "Implement, review, approve, then open a PR.", icon: "🚢", steps: [s1, s2, s3], enabled: false };
  }
  if (template === "ship-pr-loop") {
    const s1 = step("agent", "Generate intent -> spec -> plan", {
      prompt: "Create intent.md, spec.md, and plan.md (`ship_generate_sdlc_artifact`) listing files to modify and proof criteria before coding.",
    });
    const s2 = step("agent", "Implement & 4-stage line-by-line review", {
      prompt: "Implement plan.md cleanly without weakening tests, run `ship_review_line_by_line` (`Find -> Verify -> Rank`), and fix all verified Important issues.",
    });
    const s3 = step("agent", "Local PR Steward readiness & rollback review", {
      prompt: "Run `ship_pr_steward_evaluate` as a local-only assessment (it does not approve a remote PR), verify typecheck/tests exit 0, and report changed files plus safe rollback guidance only when identifiable. Never suggest destructive reset commands.",
    });
    const s4 = step("approval", "Ship Approvals: Ready to ship / merge?");
    s1.next = s2.id; s2.next = s3.id; s3.next = s4.id; s4.next = null;
    return {
      name: "Code Ship PR Loop",
      description: "SDLC intent->spec->plan -> implement -> 4-stage verified code review -> local PR Steward readiness & safe rollback review -> human approval gate.",
      icon: "🚀",
      steps: [s1, s2, s3, s4],
      enabled: false,
    };
  }
  if (template === "bug-triage-fix") {
    const s1 = step("agent", "Reproduce bug as failing test", {
      prompt: "Write a minimal failing test reproducing the exact reported error and run it to confirm the expected failure.",
    });
    const s2 = step("agent", "Line-by-line root cause & fix", {
      prompt: "Run `ship_analyze_errors_and_fix_plan` (`line ± 4`), keep test assertions locked (never skip/weaken tests), patch production root cause, and check sibling files.",
    });
    const s3 = step("agent", "Verify green & log lesson", {
      prompt: "Run `ship_review_line_by_line`, confirm full test/typecheck pass, and save the root cause & regression note to MEMORY.md.",
    });
    s1.next = s2.id; s2.next = s3.id; s3.next = null;
    return {
      name: "Reproduce, Line-Audit & Fix Bug",
      description: "Test-first bug reproduction -> locked-test production fix -> line-by-line verification & regression capture.",
      icon: "🩺",
      steps: [s1, s2, s3],
      enabled: false,
    };
  }
  const s1 = step("agent", "Research the topic", { prompt: "Research the topic using web search. Save sources to research.md." });
  const s2 = step("agent", "Write the brief", { prompt: "Write a concise sourced brief from research.md." });
  s1.next = s2.id; s2.next = null;
  return { name: "Research brief", description: "Research with sources, then write a brief.", icon: "🔎", steps: [s1, s2], enabled: false };
}

export function describeWorkflow(workflow: Workflow): string {
  return `${workflow.name}: ${workflow.steps.map((s) => s.title).join(" → ")}`;
}

export function workflowPreview(workflow: Workflow): string {
  return truncate(workflow.steps.map((s) => s.title).join(" → "), 160);
}