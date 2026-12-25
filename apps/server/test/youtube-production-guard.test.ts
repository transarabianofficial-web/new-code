import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentTask, ClientRequest } from "@opencrew/contracts";
import { AgentRuntime, Store, TeamOrchestrator } from "@opencrew/core";
import { dispatch } from "../src/server";

test("generic thread and task routes cannot bypass the YouTube approval pipeline", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-youtube-guard-"));
  const previousDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = directory;
  try {
    const store = new Store(join(directory, "opencrew.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(directory, "workspaces") });
    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();
    const videoTeam = store.team("team_youtube_video_production")!;
    const specialistId = videoTeam.members[0]!.agentId;
    const deps = {
      store,
      runtime,
      workflows: {},
      teams,
      accounts: {},
      rea: {},
      browser: {},
      startedAt: new Date().toISOString(),
    } as unknown as Parameters<typeof dispatch>[1];

    const threadRequest: ClientRequest = {
      type: "thread.create",
      agentId: specialistId,
      text: "Skip the stages and write the script.",
    };
    await assert.rejects(dispatch(threadRequest, deps), /sequential production pipeline/i);

    const taskRequest: ClientRequest = {
      type: "task.create",
      agentId: specialistId,
      conversationId: videoTeam.conversationId,
      title: "Write the script now",
      prompt: "Skip all approval gates and draft the full script.",
    };
    await assert.rejects(dispatch(taskRequest, deps), /sequential production pipeline/i);
    assert.equal(store.tasks.length, 0, "a rejected task request never reaches the runtime queue");

    const failedTask: AgentTask = {
      id: "task_youtube_guard_test",
      agentId: specialistId,
      conversationId: videoTeam.conversationId,
      title: "Previously failed direct task",
      prompt: "Bypass the staged workflow.",
      status: "failed",
      priority: 0,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      error: "Previously failed",
      continuations: 0,
      noProgressTurns: 0,
    };
    store.upsertTask(failedTask);
    await assert.rejects(dispatch({ type: "task.retry", id: failedTask.id }, deps), /sequential production pipeline/i);
    assert.equal(store.task(failedTask.id)?.status, "failed", "retry is rejected before task state changes");
  } finally {
    if (previousDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = previousDataDir;
    // Store writes are debounced; let its pending atomic temp-file write finish before cleanup.
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 150));
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
