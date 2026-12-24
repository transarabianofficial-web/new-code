import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentTask, ClientRequest } from "@opencrew/contracts";
import { Store } from "@opencrew/core";
import { dispatch } from "../src/server";

test("retry creates a new queued attempt and preserves the completed task record", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-task-retry-"));
  try {
    const store = new Store(join(directory, "opencrew.json"));
    await store.ready;
    const task: AgentTask = {
      id: "task_retry_source",
      agentId: "agent_retry_source",
      conversationId: "conversation_retry_source",
      title: "Scheduled report",
      prompt: "Review the daily queue.",
      status: "failed",
      priority: 0,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      error: "Provider timed out",
      freshContext: true,
      continuations: 2,
      noProgressTurns: 1,
    };
    store.upsertTask(task);

    const enqueued: { agentId: string; conversationId: string; title: string; prompt: string; freshContext?: boolean }[] = [];
    const runtime = {
      enqueueTask: async (input: (typeof enqueued)[number]) => {
        enqueued.push(input);
        return {
          ...task,
          id: "task_retry_attempt",
          status: "queued",
          freshContext: input.freshContext,
          error: undefined,
          continuations: 0,
          noProgressTurns: 0,
          finishedAt: undefined,
        };
      },
    };
    const deps = {
      store,
      runtime,
      workflows: {},
      teams: {},
      accounts: {},
      rea: {},
      browser: {},
      startedAt: new Date().toISOString(),
    } as unknown as Parameters<typeof dispatch>[1];

    const result = await dispatch({ type: "task.retry", id: task.id } satisfies ClientRequest, deps) as AgentTask;
    assert.equal(task.status, "failed");
    assert.equal(task.error, "Provider timed out");
    assert.equal(task.continuations, 2);
    assert.equal(result.id, "task_retry_attempt");
    assert.equal(result.status, "queued");
    assert.equal(result.freshContext, true);
    assert.equal(enqueued.length, 1);
    assert.equal(enqueued[0]?.freshContext, true);
    assert.equal(store.tasks.filter((entry) => entry.id === task.id).length, 1);
    await store.persist();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
