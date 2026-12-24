import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, Workflow, WorkflowRun } from "@opencrew/contracts";
import { AgentRuntime } from "../src/runtime";
import { Store } from "../src/store";
import { isScheduleDue, WorkflowEngine } from "../src/workflows";

test("daily workflow schedules become due in their configured minute", () => {
  const atNine = new Date(2026, 11, 2, 9, 0, 0);
  assert.equal(isScheduleDue("09:00", undefined, atNine), true);
  assert.equal(isScheduleDue("09:00", new Date(2026, 11, 2, 8, 59).toISOString(), atNine), false);
  assert.equal(isScheduleDue("09:00", new Date(2026, 11, 2, 7, 59).toISOString(), atNine), true);
});

test("interval schedules honor elapsed time and reject malformed intervals", () => {
  const now = new Date("2026-12-02T09:00:00.000Z");
  assert.equal(isScheduleDue("@every 30m", undefined, now), true);
  assert.equal(isScheduleDue("@every 30m", "2026-12-02T08:29:59.000Z", now), true);
  assert.equal(isScheduleDue("@every 30m", "2026-12-02T08:30:00.000Z", now), true);
  assert.equal(isScheduleDue("@every 30m", "2026-12-02T08:30:01.000Z", now), false);
  assert.equal(isScheduleDue("@every 0h", undefined, now), false);
  assert.equal(isScheduleDue("not a schedule", undefined, now), false);
  assert.equal(isScheduleDue("25:00", undefined, now), false);
});

test("workflow agent nodes wait for their result before evaluating the next condition node", async () => {
  const store = {
    workflows: [] as Workflow[],
    workflowRuns: [] as WorkflowRun[],
    agents: [{ id: "agent_test", teamOnly: false }],
    teams: [],
    bus: { emit: () => undefined },
    agent: (agentId: string) => store.agents.find((agent) => agent.id === agentId),
    workflow: (workflowId: string) => store.workflows.find((workflow) => workflow.id === workflowId),
    workflowRun: (runId: string) => store.workflowRuns.find((run) => run.id === runId),
    upsertWorkflowRun: (run: WorkflowRun) => {
      const index = store.workflowRuns.findIndex((current) => current.id === run.id);
      if (index >= 0) store.workflowRuns[index] = run;
      else store.workflowRuns.push(run);
      return run;
    },
    upsertWorkflow: (workflow: Workflow) => {
      const index = store.workflows.findIndex((current) => current.id === workflow.id);
      if (index >= 0) store.workflows[index] = workflow;
      else store.workflows.push(workflow);
      return workflow;
    },
  } as unknown as Store;
  const workflow: Workflow = {
    id: "workflow_result_condition_test",
    name: "Price watcher",
    description: "",
    icon: "🏷️",
    steps: [
      { id: "check", kind: "agent", title: "Check price", agentId: "agent_test", prompt: "Read the current price.", next: "condition" },
      { id: "condition", kind: "condition", title: "Below target?", condition: "below", next: "approval" },
      { id: "approval", kind: "approval", title: "Review price alert", next: null },
    ],
    enabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.upsertWorkflow(workflow);
  const run: WorkflowRun = {
    id: "workflow_run_result_condition_test",
    workflowId: workflow.id,
    status: "running",
    currentStepId: "check",
    log: [],
    startedAt: new Date().toISOString(),
  };
  store.upsertWorkflowRun(run);
  let waitedForAgentResult = false;
  let runConversationId = "";
  const fakeRuntime = {
    ensureRunConversation: (agentId: string, runId: string) => {
      runConversationId = `run_${agentId}_${runId}`;
      return { id: runConversationId };
    },
    enqueueTaskAndWait: async () => {
      waitedForAgentResult = true;
      return { task: { id: "task_price_check", status: "done" }, replyText: "The price is below the target limit." };
    },
  } as unknown as AgentRuntime;

  const engine = new WorkflowEngine(store, fakeRuntime);
  await engine.advance(run.id);
  const result = store.workflowRun(run.id)!;
  assert.equal(waitedForAgentResult, true);
  assert.equal(runConversationId, `run_agent_test_${run.id}`);
  assert.equal(result.status, "waiting-approval", result.log[0]?.output);
  assert.equal(result.log[0]?.output, "The price is below the target limit.");
  assert.equal(result.log[1]?.output, "condition true");
  assert.equal(result.log[2]?.status, "waiting");
});

test("generic workflows cannot invoke a YouTube specialist outside the staged pipeline", async () => {
  const agent = { id: "agent_ytp_workflow_guard", teamOnly: false } as Agent;
  const workflow: Workflow = {
    id: "workflow_ytp_guard",
    name: "Bypass attempt",
    description: "",
    icon: "🎬",
    steps: [{ id: "stage", kind: "agent", title: "Draft script", agentId: agent.id, prompt: "Write the script now." }],
    enabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const run: WorkflowRun = {
    id: "workflow_run_ytp_guard",
    workflowId: workflow.id,
    status: "running",
    currentStepId: "stage",
    log: [],
    startedAt: new Date().toISOString(),
  };
  const fakeStore = {
    workflows: [workflow],
    workflowRuns: [run],
    agents: [agent],
    teams: [{ domain: "video-production", members: [{ agentId: agent.id }] }],
    workflow: (workflowId: string) => workflowId === workflow.id ? workflow : undefined,
    workflowRun: (runId: string) => runId === run.id ? run : undefined,
    agent: (agentId: string) => agentId === agent.id ? agent : undefined,
    upsertWorkflowRun: (updated: WorkflowRun) => Object.assign(run, updated),
  } as unknown as Store;
  let invoked = false;
  const fakeRuntime = {
    ensureDm: () => ({ id: "dm_ytp_workflow_guard" }),
    enqueueTaskAndWait: async () => {
      invoked = true;
      return { task: { id: "task_ytp_workflow_guard", status: "done" }, replyText: "Script" };
    },
  } as unknown as AgentRuntime;

  const engine = new WorkflowEngine(fakeStore, fakeRuntime);
  await engine.advance(run.id);
  assert.equal(invoked, false);
  assert.equal(run.status, "failed");
  assert.match(run.log[0]?.output ?? "", /sequential production pipeline/i);
});

test("YouTube specialists with saved recurring work schedules remain dormant outside the pipeline", async () => {
  const agent = {
    id: "agent_ytp_scheduled_guard",
    name: "Scheduled YouTube specialist",
    workSchedule: { schedule: "@every 1h", prompt: "Draft the next script." },
  } as Agent;
  const fakeStore = {
    workflows: [],
    agents: [agent],
    teams: [{ domain: "video-production", members: [{ agentId: agent.id }] }],
    upsertAgent: (updated: Agent) => Object.assign(agent, updated),
  } as unknown as Store;
  let queued = false;
  const fakeRuntime = {
    ensureDm: () => ({ id: "dm_ytp_scheduled_guard" }),
    enqueueTask: async () => { queued = true; return {}; },
  } as unknown as AgentRuntime;

  await new WorkflowEngine(fakeStore, fakeRuntime).tick();
  assert.equal(queued, false);
  assert.equal(agent.lastScheduledWorkAt, undefined);
});

test("new agents keep their configured recurring work schedule", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-agent-schedule-create-"));
  try {
    const store = new Store(join(directory, "opencrew.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(directory, "workspaces") });
    const runtime = new AgentRuntime(store);
    const workSchedule = { schedule: "@every 2h", prompt: "Review the latest work queue." };
    const agent = await runtime.createAgent({ name: "Scheduled Teammate", workSchedule });
    assert.deepEqual(agent.workSchedule, workSchedule);
    assert.deepEqual(store.agent(agent.id)?.workSchedule, workSchedule);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("agent work schedules enqueue one fresh-context task in the agent's visible conversation", async () => {
  const agent = {
    id: "agent_scheduled",
    name: "Scheduled Agent",
    workSchedule: { schedule: "@every 1h", prompt: "Review the new work queue." },
  } as Agent;
  const queued: { agentId: string; conversationId: string; title: string; prompt: string; freshContext?: boolean }[] = [];
  const fakeStore = {
    workflows: [],
    agents: [agent],
    teams: [],
    upsertAgent: (updated: Agent) => Object.assign(agent, updated),
  } as unknown as Store;
  const fakeRuntime = {
    ensureDm: (agentId: string) => ({ id: `dm_${agentId}` }),
    enqueueTask: async (task: (typeof queued)[number]) => { queued.push(task); return {}; },
  } as unknown as AgentRuntime;

  const engine = new WorkflowEngine(fakeStore, fakeRuntime);
  await engine.tick();
  assert.equal(queued.length, 1);
  assert.equal(queued[0]?.conversationId, "dm_agent_scheduled");
  assert.equal(queued[0]?.prompt, "Review the new work queue.");
  assert.equal(queued[0]?.freshContext, true);
  assert.ok(agent.lastScheduledWorkAt);
  await engine.tick();
  assert.equal(queued.length, 1);
});
