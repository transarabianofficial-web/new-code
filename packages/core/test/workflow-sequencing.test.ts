import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentTask, Workflow } from "@opencrew/contracts";
import { Store } from "../src/store";
import { WorkflowEngine } from "../src/workflows";

async function harness() {
  const dir = mkdtempSync(join(tmpdir(), "workflow-sequencing-"));
  const store = new Store(join(dir, "store.json"));
  await store.ready;
  const tasks: AgentTask[] = [];
  const cancelled: string[] = [];
  const fake = {
    ensureDm: () => ({ id: "conv" }),
    enqueueTask: async (input: { agentId: string; title: string; prompt: string }) => {
      const task: AgentTask = { id: `test-task-${tasks.length}`, agentId: input.agentId, conversationId: "conv", title: input.title, prompt: input.prompt, status: "queued", priority: 0, createdAt: new Date().toISOString(), continuations: 0, noProgressTurns: 0 };
      tasks.push(task);
      store.upsertTask(task);
      return task;
    },
    cancelTask: async (id: string) => { cancelled.push(id); },
  } as unknown as ConstructorParameters<typeof WorkflowEngine>[1];
  const engine = new WorkflowEngine(store, fake);
  const wf: Workflow = { id: "wf-sequence", name: "Sequential", description: "", icon: "", enabled: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), steps: [
    { id: "first", kind: "agent", title: "First", agentId: "agent-a", next: "second" },
    { id: "second", kind: "agent", title: "Second", agentId: "agent-a", next: null },
  ] };
  store.upsertWorkflow(wf);
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  return { dir, store, engine, tasks, cancelled, wf, flush };
}

test("workflow waits for each agent task and stops on failure", async () => {
  const h = await harness();
  try {
    const run = await h.engine.run(h.wf.id); await h.flush();
    assert.equal(h.tasks.length, 1);
    assert.equal(run.status, "running");
    assert.equal(run.log[0]?.status, "waiting");
    assert.equal(run.log[0]?.taskId, h.tasks[0]?.id);
    for (const workflow of h.store.workflows) if (workflow.id !== h.wf.id) workflow.enabled = false;
    h.wf.schedule = "@every 1m";
    h.wf.lastRunAt = new Date(0).toISOString();
    await h.engine.tick(); await h.flush();
    assert.equal(h.tasks.length, 1, "scheduler must not overlap an active workflow");
    assert.throws(() => h.engine.approve(run.id, true), /not waiting for an approval/);
    h.store.upsertMessage({ id: "first-reply", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: "First task finished", steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[0]!, status: "done", resultMessageId: "first-reply" }); await h.flush();
    assert.equal(h.tasks.length, 2);
    assert.equal(run.status, "running");
    h.store.upsertTask({ ...h.tasks[1]!, status: "failed", error: "provider failed" }); await h.flush();
    assert.equal(run.status, "failed");
    assert.match(run.log.at(-1)?.output ?? "", /provider failed/);
    assert.equal(h.tasks.length, 2);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("cancelled workflow cannot advance when a task finishes late", async () => {
  const h = await harness();
  try {
    const run = await h.engine.run(h.wf.id); await h.flush();
    h.engine.cancel(run.id);
    assert.equal(run.status, "cancelled");
    assert.deepEqual(h.cancelled, [h.tasks[0]!.id]);
    h.store.upsertTask({ ...h.tasks[0]!, status: "done" }); await h.flush();
    assert.equal(run.status, "cancelled");
    assert.equal(h.tasks.length, 1);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("restart recovery fails interrupted runs without replay and preserves explicit approvals", async () => {
  const h = await harness();
  try {
    const active = await h.engine.run(h.wf.id); await h.flush();
    const approval = h.store.upsertWorkflow({ ...h.wf, id: "wf-approval", steps: [{ id: "approve", kind: "approval", title: "Approve", next: null }] });
    const waiting = await h.engine.run(approval.id); await h.flush();
    assert.equal(waiting.status, "waiting-approval");
    const restarted = new WorkflowEngine(h.store, {} as ConstructorParameters<typeof WorkflowEngine>[1]);
    restarted.recoverInterruptedRuns();
    assert.equal(active.status, "failed");
    assert.match(active.log.at(-1)?.output ?? "", /Interrupted by server restart/);
    assert.equal(waiting.status, "waiting-approval");
    assert.equal(h.tasks.length, 1);
    assert.equal(restarted.approve(waiting.id, true).status, "done");
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("conditions inspect the completed agent reply, not a task identifier", async () => {
  const h = await harness();
  try {
    h.wf.steps = [
      { id: "first", kind: "agent", title: "First", agentId: "agent-a", next: "condition" },
      { id: "condition", kind: "condition", title: "Check output", condition: "APPROVED", next: "second" },
      { id: "second", kind: "agent", title: "Second", agentId: "agent-a", next: null },
    ];
    h.store.upsertWorkflow(h.wf);
    const run = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertMessage({ id: "reply", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: "APPROVED for next step", steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[0]!, status: "done", resultMessageId: "reply" });
    await h.flush();
    assert.equal(run.log[0]?.output, "APPROVED for next step");
    assert.equal(run.log[1]?.status, "done");
    assert.equal(h.tasks.length, 2);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("cancellation during enqueue cancels the late task and does not advance", async () => {
  const h = await harness();
  try {
    let resolveTask!: (task: AgentTask) => void;
    const pending = new Promise<AgentTask>(resolve => { resolveTask = resolve; });
    const cancelled: string[] = [];
    const runtime = { ensureDm: () => ({ id: "conv" }), enqueueTask: () => pending, cancelTask: async (id: string) => { cancelled.push(id); } } as unknown as ConstructorParameters<typeof WorkflowEngine>[1];
    const engine = new WorkflowEngine(h.store, runtime);
    const run = await engine.run(h.wf.id); await h.flush();
    engine.cancel(run.id);
    const task: AgentTask = { id: "late", agentId: "agent-a", conversationId: "conv", title: "Late", prompt: "", status: "queued", priority: 0, createdAt: new Date().toISOString(), continuations: 0, noProgressTurns: 0 };
    h.store.upsertTask(task);
    resolveTask(task); await h.flush();
    assert.deepEqual(cancelled, ["late"]);
    assert.equal(run.status, "cancelled");
    assert.equal(run.log.length, 1);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});


test("workflow stops when the completed turn requests input or has no reply", async () => {
  const h = await harness();
  try {
    const first = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertMessage({ id: "needs-input", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: "Please approve this action", stoppedEarly: true, steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[0]!, status: "done", resultMessageId: "needs-input" }); await h.flush();
    assert.equal(first.status, "failed");
    assert.match(first.log[0]?.output ?? "", /requested further input/);
    assert.equal(h.tasks.length, 1);
    const second = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertTask({ ...h.tasks[1]!, status: "done" }); await h.flush();
    assert.equal(second.status, "failed");
    assert.equal(h.tasks.length, 2);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("workflow conditions use bounded linear matching and reject unsupported regex syntax", async () => {
  const h = await harness();
  try {
    h.wf.steps = [
      { id: "first", kind: "agent", title: "First", agentId: "agent-a", next: "condition" },
      { id: "condition", kind: "condition", title: "Check output", condition: "^(a|aa)+$", next: "second" },
      { id: "second", kind: "agent", title: "Second", agentId: "agent-a", next: null },
    ];
    h.store.upsertWorkflow(h.wf);
    const run = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertMessage({ id: "long-reply", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: "a".repeat(7900) + "!", steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[0]!, status: "done", resultMessageId: "long-reply" });
    await h.flush();
    assert.equal(run.status, "done");
    assert.equal(run.log.at(-1)?.output, "condition false");
    assert.equal(h.tasks.length, 1);

    h.wf.steps[1]!.condition = "(?=APPROVED)";
    const unsupported = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertMessage({ id: "second-reply", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: "APPROVED", steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[1]!, status: "done", resultMessageId: "second-reply" });
    await h.flush();
    assert.equal(unsupported.status, "failed");
    assert.match(unsupported.log.at(-1)?.output ?? "", /unsupported workflow condition/);
    assert.equal(h.tasks.length, 2, "unsupported expressions must not advance to a side-effecting step");
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("conditions fail closed on truncated agent output and retain complete boundary output", async () => {
  const h = await harness();
  try {
    h.wf.steps = [
      { id: "first", kind: "agent", title: "First", agentId: "agent-a", next: "condition" },
      { id: "condition", kind: "condition", title: "Check output", condition: "APPROVED", next: "second" },
      { id: "second", kind: "agent", title: "Second", agentId: "agent-a", next: null },
    ];
    h.store.upsertWorkflow(h.wf);
    const run = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertMessage({ id: "long-answer", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: `APPROVED ${"x".repeat(8000)} but do not proceed`, steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[0]!, status: "done", resultMessageId: "long-answer" }); await h.flush();
    assert.equal(run.status, "failed");
    assert.equal(run.log[0]?.outputTruncated, true);
    assert.match(run.log.at(-1)?.output ?? "", /prior agent output was truncated/);
    assert.equal(h.tasks.length, 1, "must not advance even if the retained prefix matches");
    assert.ok(run.finishedAt);
    assert.equal(h.wf.lastStatus, "failed");

    const boundary = await h.engine.run(h.wf.id); await h.flush();
    h.store.upsertMessage({ id: "boundary-answer", conversationId: "conv", role: "agent", authorId: "agent-a", authorName: "Agent", text: "APPROVED" + "x".repeat(7992), steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
    h.store.upsertTask({ ...h.tasks[1]!, status: "done", resultMessageId: "boundary-answer" }); await h.flush();
    assert.equal(boundary.log[0]?.outputTruncated, false);
    assert.equal(h.tasks.length, 3, "an explicitly complete 8000-character reply may be evaluated");
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("false workflow conditions finish with a timestamp", async () => {
  const h = await harness();
  try {
    h.wf.steps = [{ id: "condition", kind: "condition", title: "Check", condition: "NEVER", next: "next" }, { id: "next", kind: "agent", title: "Next", agentId: "agent-a", next: null }];
    h.store.upsertWorkflow(h.wf);
    const run = await h.engine.run(h.wf.id); await h.flush();
    assert.equal(run.status, "done");
    assert.ok(run.finishedAt);
    assert.equal(h.tasks.length, 0);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("legacy 8000-character task log without truncation metadata is treated as uncertain", async () => {
  const h = await harness();
  try {
    h.wf.steps = [{ id: "condition", kind: "condition", title: "Check", condition: "APPROVED", next: "next" }, { id: "next", kind: "agent", title: "Next", agentId: "agent-a", next: null }];
    h.store.upsertWorkflow(h.wf);
    const timestamp = new Date().toISOString();
    const run = h.store.upsertWorkflowRun({ id: "legacy-uncertain", workflowId: h.wf.id, status: "running", currentStepId: "condition", stepSnapshot: structuredClone(h.wf.steps), startedAt: timestamp, log: [{ stepId: "old", stepTitle: "Old agent", taskId: "old-task", status: "done", output: "APPROVED" + "x".repeat(7992), at: timestamp }] });
    await h.engine.advance(run.id);
    assert.equal(run.status, "failed");
    assert.match(run.log.at(-1)?.output ?? "", /truncated/);
    assert.equal(h.tasks.length, 0);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("in-flight runs keep their step snapshot when the workflow is edited", async () => {
  const h = await harness();
  try {
    h.wf.steps = [{ id: "approve", kind: "approval", title: "Review", next: "original" }, { id: "original", kind: "agent", title: "Original action", agentId: "agent-a", prompt: "Original instruction", next: null }];
    h.store.upsertWorkflow(h.wf);
    const run = await h.engine.run(h.wf.id); await h.flush();
    assert.equal(run.status, "waiting-approval");
    h.wf.steps[0]!.next = "replacement";
    h.wf.steps[1]!.prompt = "Modified instruction";
    h.wf.steps.push({ id: "replacement", kind: "agent", title: "Replacement action", agentId: "agent-a", prompt: "Different action", next: null });
    h.store.upsertWorkflow(h.wf);
    h.engine.approve(run.id, true); await h.flush();
    assert.equal(h.tasks.length, 1);
    assert.match(h.tasks[0]!.title, /Original action/);
    assert.equal(h.tasks[0]!.prompt, "Original instruction");
    assert.equal(run.stepSnapshot?.[0]?.next, "original");
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("legacy approvals without a step snapshot cannot be approved but can be rejected", async () => {
  const h = await harness();
  try {
    const now = new Date().toISOString();
    const run = h.store.upsertWorkflowRun({ id: "old-run", workflowId: h.wf.id, status: "waiting-approval", currentStepId: "approval", log: [{ stepId: "approval", stepTitle: "Review", status: "waiting", at: now }], startedAt: now });
    assert.throws(() => h.engine.approve(run.id, true), /snapshot is unavailable/);
    assert.equal(run.status, "waiting-approval");
    assert.equal(h.engine.approve(run.id, false).status, "cancelled");
    assert.equal(h.tasks.length, 0);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("missing snapshot step fails instead of incorrectly reporting workflow completion", async () => {
  const h = await harness();
  try {
    h.wf.steps = [{ id: "start", kind: "condition", title: "Go", next: "missing" }];
    const run = await h.engine.run(h.wf.id); await h.flush();
    assert.equal(run.status, "failed");
    assert.match(run.log.at(-1)?.output ?? "", /snapshot is unavailable/);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("active workflow runs survive history limits and remain in initial snapshots", async () => {
  const h = await harness();
  try {
    const now = new Date().toISOString();
    const active = h.store.upsertWorkflowRun({ id: "old-active", workflowId: h.wf.id, status: "waiting-approval", currentStepId: "approval", log: [], startedAt: now });
    for (let i = 0; i < 210; i++) h.store.upsertWorkflowRun({ id: `done-${i}`, workflowId: h.wf.id, status: "done", currentStepId: null, log: [], startedAt: now, finishedAt: now });
    assert.equal(h.store.workflowRun(active.id), active);
    assert.ok(h.store.snapshotBase().workflowRuns.some(r => r.id === active.id));
    active.status = "cancelled"; h.store.upsertWorkflowRun(active);
    assert.equal(h.store.workflowRun(active.id), active, "recently finished active run must remain in history");
    assert.equal(h.store.workflowRuns.length, 200);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("workflow requests save trigger settings, prevent deleting active runs, and cancel them", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const h = await harness();
  try {
    const deps = { store: h.store, workflows: h.engine } as unknown as Parameters<typeof dispatch>[1];
    const created = await dispatch({ type: "workflow.create", input: { name: "File monitor", triggerKind: "file-watch", watchPath: "inbox.txt", quietWhenEmpty: true, steps: [{ id: "one", kind: "agent", title: "One", agentId: "agent-a", next: null }] } }, deps) as Workflow;
    assert.equal(created.triggerKind, "file-watch");
    assert.equal(created.watchPath, "inbox.txt");
    assert.equal(created.quietWhenEmpty, true);
    await dispatch({ type: "workflow.update", id: created.id, patch: { triggerKind: "schedule", watchPath: "", quietWhenEmpty: false } }, deps);
    assert.equal(h.store.workflow(created.id)?.triggerKind, "schedule");
    assert.equal(h.store.workflow(created.id)?.watchPath, "");
    assert.equal(h.store.workflow(created.id)?.quietWhenEmpty, false);
    const run = await h.engine.run(created.id); await h.flush();
    await assert.rejects(dispatch({ type: "workflow.delete", id: created.id }, deps), /Cancel or finish/);
    await dispatch({ type: "workflow.cancel", runId: run.id }, deps);
    assert.equal(run.status, "cancelled");
    assert.deepEqual(h.cancelled, [h.tasks[0]!.id]);
    await dispatch({ type: "workflow.delete", id: created.id }, deps);
    assert.equal(h.store.workflow(created.id), undefined);
    const finishedAt = run.finishedAt;
    await dispatch({ type: "workflow.cancel", runId: run.id }, deps);
    assert.equal(run.finishedAt, finishedAt);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("saved approval resumes the original step snapshot after store reload", async () => {
  const h = await harness();
  try {
    h.wf.steps = [{ id: "approval", kind: "approval", title: "Review", next: "action" }, { id: "action", kind: "agent", title: "Original", prompt: "Original request", agentId: "agent-a", next: null }];
    h.store.upsertWorkflow(h.wf);
    const run = await h.engine.run(h.wf.id); await h.flush();
    h.wf.steps[1]!.prompt = "Changed after approval was requested";
    h.store.upsertWorkflow(h.wf);
    await h.store.persist();
    const reloaded = new Store(join(h.dir, "store.json")); await reloaded.ready;
    const captured: string[] = [];
    const fake = { ensureDm: () => ({ id: "conv" }), enqueueTask: async (input: { prompt: string }) => {
      captured.push(input.prompt);
      const task: AgentTask = { id: "after-reload", agentId: "agent-a", conversationId: "conv", title: "Original", prompt: input.prompt, status: "queued", priority: 0, createdAt: new Date().toISOString(), continuations: 0, noProgressTurns: 0 };
      reloaded.upsertTask(task); return task;
    } } as unknown as ConstructorParameters<typeof WorkflowEngine>[1];
    const restarted = new WorkflowEngine(reloaded, fake);
    restarted.recoverInterruptedRuns();
    restarted.approve(run.id, true); await h.flush();
    assert.deepEqual(captured, ["Original request"]);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("scheduler honors trigger mode, validates schedules, and reports misconfiguration once", async () => {
  const { validateWorkflowSchedule } = await import("../src/workflows");
  for (const valid of ["@every 1m", "@every 2h", "09:00", "23:59", "0:00"]) assert.equal(validateWorkflowSchedule(valid), null);
  for (const invalid of ["@every 0m", "@every 1d", "* * * * *", "24:00", "09:60", "@every 999999999999999999999h"]) assert.ok(validateWorkflowSchedule(invalid));
  const h = await harness();
  try {
    for (const wf of h.store.workflows) wf.enabled = false;
    const template = { ...h.wf, enabled: true, schedule: "@every 1m", lastRunAt: new Date(0).toISOString(), steps: structuredClone(h.wf.steps) };
    for (const kind of ["manual", "webhook", "email"] as const) h.store.upsertWorkflow({ ...template, id: `not-${kind}`, triggerKind: kind });
    h.store.upsertWorkflow({ ...template, id: "scheduled", triggerKind: "schedule" });
    h.store.upsertWorkflow({ ...template, id: "legacy-scheduled", triggerKind: undefined });
    h.store.upsertWorkflow({ ...template, id: "invalid-schedule", triggerKind: "schedule", schedule: "* * * * *" });
    h.store.upsertWorkflow({ ...template, id: "missing-watch", triggerKind: "file-watch", watchPath: "" });
    await h.engine.tick(); await h.flush();
    assert.equal(h.tasks.length, 2);
    assert.ok(h.store.workflowRuns.some(run => run.workflowId === "scheduled" && run.status === "running"));
    assert.ok(h.store.workflowRuns.some(run => run.workflowId === "legacy-scheduled" && run.status === "running"));
    assert.ok(!h.store.workflowRuns.some(run => run.workflowId.startsWith("not-")));
    const invalid = h.store.workflowRuns.filter(run => run.workflowId === "invalid-schedule");
    assert.equal(invalid.length, 1);
    assert.equal(invalid[0]?.status, "failed");
    assert.match(invalid[0]?.log[0]?.output ?? "", /Cron expressions are not supported/);
    const missing = h.store.workflowRuns.filter(run => run.workflowId === "missing-watch");
    assert.equal(missing.length, 1);
    assert.match(missing[0]?.log[0]?.output ?? "", /No watch path/);
    await h.engine.tick();
    assert.equal(h.store.workflowRuns.filter(run => run.workflowId === "invalid-schedule").length, 1);
    assert.equal(h.store.workflowRuns.filter(run => run.workflowId === "missing-watch").length, 1);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("manual and webhook starts reject overlap, and disabled workflows reject webhooks", async () => {
  const h = await harness();
  try {
    const run = await h.engine.run(h.wf.id); await h.flush();
    await assert.rejects(h.engine.run(h.wf.id), /already has an active run/);
    await assert.rejects(h.engine.triggerWebhook(h.wf.id, { request: "new" }), /external events are not queued/);
    assert.equal(h.tasks.length, 1);
    h.engine.cancel(run.id);
    h.wf.enabled = false;
    await assert.rejects(h.engine.triggerWebhook(h.wf.id, {}), /disabled/);
    const manual = await h.engine.run(h.wf.id);
    assert.equal(manual.status, "running", "explicit manual start remains possible when automatic triggers are disabled");
    h.engine.cancel(manual.id);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("workflow requests reject invalid schedules before mutating existing settings", async () => {
  const { dispatch } = await import("../../../apps/server/src/server");
  const h = await harness();
  try {
    const deps = { store: h.store, workflows: h.engine } as unknown as Parameters<typeof dispatch>[1];
    await assert.rejects(dispatch({ type: "workflow.create", input: { name: "Cron", triggerKind: "schedule", schedule: "* * * * *" } }, deps), /Cron expressions are not supported/);
    h.wf.triggerKind = "schedule"; h.wf.schedule = "@every 1h";
    await assert.rejects(dispatch({ type: "workflow.update", id: h.wf.id, patch: { schedule: "@every 0m", name: "Changed" } }, deps), /positive/);
    assert.equal(h.wf.schedule, "@every 1h");
    assert.equal(h.wf.name, "Sequential");
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("paused automatic triggers still recover interrupted runs and allow explicit manual runs", async () => {
  const h = await harness();
  try {
    h.wf.schedule = "@every 1m"; h.wf.lastRunAt = new Date(0).toISOString();
    const old = await h.engine.run(h.wf.id); await h.flush();
    const paused = new WorkflowEngine(h.store, {} as ConstructorParameters<typeof WorkflowEngine>[1], true);
    paused.startScheduler();
    assert.equal(old.status, "failed");
    await paused.tick();
    assert.equal(h.store.workflowRuns.length, 1);
    await assert.rejects(paused.triggerWebhook(h.wf.id, {}), /paused/);
    const manual = new WorkflowEngine(h.store, { ensureDm: () => ({ id: "c" }), enqueueTask: async () => new Promise(() => {}) } as unknown as ConstructorParameters<typeof WorkflowEngine>[1], true);
    assert.equal((await manual.run(h.wf.id)).status, "running");
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test("new workflow templates do not silently schedule weekly reports or enable triggers", async () => {
  const { workflowFromTemplate } = await import("../src/workflows");
  for (const name of ["morning-brief", "weekly-report", "price-watch", "review-and-ship", "research-brief"] as const) {
    assert.equal(workflowFromTemplate(name).enabled, false, name);
  }
  assert.equal(workflowFromTemplate("weekly-report").schedule, undefined);
});
