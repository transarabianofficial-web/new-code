import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, ClientRequest, Workflow } from "@opencrew/contracts";
import { Store } from "@opencrew/core";
import { dispatch } from "../src/server";

function makeScheduledAgent(): Agent {
  const stamp = new Date().toISOString();
  return {
    id: "agent_schedule_clear_test",
    name: "Scheduled Agent",
    role: "Assistant",
    avatar: "🤖",
    color: "#6366f1",
    provider: "opencode",
    model: "opencode/big-pickle",
    instructions: "",
    workspacePath: "",
    instructionFile: "AGENTS.md",
    extraArgs: [],
    env: {},
    skills: [],
    mcpServers: [],
    autoApprove: true,
    status: "idle",
    pinned: false,
    workSchedule: { schedule: "09:00", prompt: "Review the inbox." },
    createdAt: stamp,
    updatedAt: stamp,
  };
}

test("agent.update clears a persisted schedule through JSON request serialization", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-agent-schedule-"));
  const file = join(directory, "opencrew.json");
  try {
    const store = new Store(file);
    await store.ready;
    const agent = makeScheduledAgent();
    store.upsertAgent(agent);
    await store.persist();

    const wirePayload = JSON.stringify({
      type: "agent.update",
      id: agent.id,
      patch: { workSchedule: null },
    });
    const decoded = JSON.parse(wirePayload) as ClientRequest;
    assert.equal((decoded as Extract<ClientRequest, { type: "agent.update" }>).patch.workSchedule, null);

    const deps = {
      store,
      runtime: {},
      workflows: {},
      teams: {},
      accounts: {},
      rea: {},
      browser: {},
      startedAt: new Date().toISOString(),
    } as unknown as Parameters<typeof dispatch>[1];
    await dispatch(decoded, deps);
    await store.persist();

    assert.equal(store.agent(agent.id)?.workSchedule, undefined);
    const persisted = JSON.parse(await readFile(file, "utf8")) as { agents: Agent[] };
    assert.equal(persisted.agents.find((item) => item.id === agent.id)?.workSchedule, undefined);
  } finally {
    // Store writes are debounced; allow the final atomic write to finish before removing its directory.
    await new Promise((resolve) => setTimeout(resolve, 180));
    await rm(directory, { recursive: true, force: true });
  }
});

test("workflow.update clears a saved schedule through JSON request serialization", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-workflow-schedule-"));
  const file = join(directory, "opencrew.json");
  try {
    const store = new Store(file);
    await store.ready;
    const stamp = new Date().toISOString();
    const workflow: Workflow = {
      id: "workflow_schedule_clear_test",
      name: "Daily report",
      description: "",
      icon: "📊",
      steps: [],
      schedule: "09:00",
      enabled: true,
      createdAt: stamp,
      updatedAt: stamp,
    };
    store.upsertWorkflow(workflow);
    await store.persist();

    const wirePayload = JSON.stringify({
      type: "workflow.update",
      id: workflow.id,
      patch: { schedule: null },
    });
    const decoded = JSON.parse(wirePayload) as ClientRequest;
    assert.equal((decoded as Extract<ClientRequest, { type: "workflow.update" }>).patch.schedule, null);
    const deps = {
      store,
      runtime: {},
      workflows: {},
      teams: {},
      accounts: {},
      rea: {},
      browser: {},
      startedAt: new Date().toISOString(),
    } as unknown as Parameters<typeof dispatch>[1];
    await dispatch(decoded, deps);
    await store.persist();

    assert.equal(store.workflow(workflow.id)?.schedule, undefined);
    const persisted = JSON.parse(await readFile(file, "utf8")) as { workflows: Workflow[] };
    assert.equal(persisted.workflows.find((item) => item.id === workflow.id)?.schedule, undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
