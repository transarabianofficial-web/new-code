import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, AgentTask, Message, RunResult } from "@opencrew/contracts";
import { AgentRuntime, Store, TeamOrchestrator, extractYouTubeLearningUpdates } from "../src/index.js";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(15);
  }
  assert.fail(`Timed out waiting for ${label}`);
}

test("YouTube Video Production Team persists six ordered specialists and enforces the full human-gated sequence", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-youtube-pipeline-"));
  const previousDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces") });

    class MockVideoRuntime extends AgentRuntime {
      prompts: string[] = [];

      override async executeTurn(
        agent: Agent,
        task: AgentTask,
        _reply: Message,
        _workspace: string,
      ): Promise<RunResult> {
        this.prompts.push(task.prompt);
        const stage = /OPENCREW_YOUTUBE_STAGE: stage_(\d)/.exec(task.prompt)?.[1];
        assert.ok(stage, `stage marker present for ${agent.id}`);
        const text = stage === "1"
          ? this.prompts.filter((prompt) => prompt.includes("OPENCREW_YOUTUBE_STAGE: stage_1")).length === 1
            ? "IDEA DRAFT v1 — 20 ideas and a top-three recommendation."
            : "IDEA REVISED v2 — 20 scored ideas across all six patterns."
          : stage === "2"
            ? "PACKAGING HANDOFF — 10 titles and five title-thumbnail pairs."
            : stage === "3"
              ? "RETENTION HANDOFF — proof-of-promise hook, seven beats, and research queries."
              : stage === "4"
                ? "RESEARCH HANDOFF — [CONFIRMED] source example.com/source, published 2026-01-10, scope noted."
                : stage === "5"
                  ? "SCRIPT HANDOFF — scene-by-scene script using confirmed claims only."
                  : "Performance scorecard: packaging vs content.\nPAST_LEARNINGS_UPDATE:\n- Keep the opening visual tied to the locked promise.\n- Recheck CTR and retention together after a larger sample.";
        return { text, exitCode: 0, stoppedEarly: false };
      }
    }

    const runtime = new MockVideoRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    const provisioned = await teams.ensurePrebuiltTeams();
    assert.equal(provisioned.length, 6);
    const videoTeam = store.team("team_youtube_video_production")!;
    assert.equal(videoTeam.members.length, 6);
    assert.deepEqual(videoTeam.members.map((member) => member.agentId), [
      "agent_ytp_idea_strategist",
      "agent_ytp_packaging_director",
      "agent_ytp_retention_architect",
      "agent_ytp_research_agent",
      "agent_ytp_script_production",
      "agent_ytp_performance_analyst",
    ]);

    videoTeam.channelBrief!.channel_name = "Test Channel";
    videoTeam.channelBrief!.niche = "Testing";
    store.upsertTeam(videoTeam);

    await assert.rejects(
      runtime.sendMessage({ conversationId: videoTeam.conversationId, text: "Write the whole script now." }),
      /sequential YouTube production pipeline/i,
    );
    await assert.rejects(
      runtime.createThread(videoTeam.members[0]!.agentId, "Create a direct specialist thread."),
      /sequential production pipeline/i,
    );
    const specialistMessage: Message = {
      id: "msg_yt_direct_continue_test",
      conversationId: videoTeam.conversationId,
      role: "assistant",
      authorId: videoTeam.members[0]!.agentId,
      authorName: store.agent(videoTeam.members[0]!.agentId)!.name,
      text: "Draft outside the approval flow",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: new Date().toISOString(),
      reactions: {},
    };
    store.upsertMessage(specialistMessage);
    await assert.rejects(runtime.keepWorking(specialistMessage.id), /sequential production pipeline/i);
    await assert.rejects(teams.openMemberChat(videoTeam.id, videoTeam.members[0]!.agentId), /approval gates/i);
    assert.throws(() => teams.startDiscussion({ teamId: videoTeam.id, problem: "Skip the gates" }), /stage approvals/i);

    const run = teams.startRun(videoTeam.id, "Topic seed: build a trustworthy explainer");
    await waitFor(() => store.teamRun(run.id)?.status === "waiting-approval", "Stage 1 handoff");
    let current = store.teamRun(run.id)!;
    assert.equal(current.currentStageId, "stage_1");
    assert.equal(current.entries.length, 1);
    assert.equal(runtime.prompts.length, 1, "no later specialist runs before approval");
    assert.ok(store.messages.some((message) => message.text.includes("Review checklist") && message.text.includes("Select one Idea ID")));
    assert.throws(() => teams.decideVideoStage(run.id, "approve"), /Select an Idea ID/i);

    teams.decideVideoStage(run.id, "revise", "Add exact score totals and clearer execution risks.");
    await waitFor(() => {
      const latest = store.teamRun(run.id)!;
      return latest.status === "waiting-approval" && latest.entries.filter((entry) => entry.stageId === "stage_1").length === 2;
    }, "revised Stage 1 handoff");
    current = store.teamRun(run.id)!;
    assert.equal(runtime.prompts.length, 2);
    assert.match(runtime.prompts[1]!, /Add exact score totals/);
    assert.match(runtime.prompts[1]!, /IDEA DRAFT v1/);
    assert.equal(current.entries[0]!.approvalStatus, "revision-requested");
    assert.equal(current.currentStageId, "stage_1", "revision does not advance the pipeline");

    teams.decideVideoStage(run.id, "approve", "Select Idea ID 07.");
    await waitFor(() => store.teamRun(run.id)?.currentStageId === "stage_2" && store.teamRun(run.id)?.status === "waiting-approval", "Stage 2 handoff");
    assert.match(runtime.prompts[2]!, /Test Channel/);
    assert.match(runtime.prompts[2]!, /IDEA REVISED v2/);
    assert.match(runtime.prompts[2]!, /Select Idea ID 07/);
    assert.throws(() => teams.decideVideoStage(run.id, "approve"), /title and thumbnail pair/i);

    teams.decideVideoStage(run.id, "approve", "Lock Pair 2: 'The Hidden Cost' with the split-screen comparison thumbnail.");
    await waitFor(() => store.teamRun(run.id)?.currentStageId === "stage_3" && store.teamRun(run.id)?.status === "waiting-approval", "Stage 3 handoff");
    assert.match(runtime.prompts[3]!, /The Hidden Cost/);
    assert.match(runtime.prompts[3]!, /five title-thumbnail pairs/);

    teams.decideVideoStage(run.id, "approve");
    await waitFor(() => store.teamRun(run.id)?.currentStageId === "stage_4" && store.teamRun(run.id)?.status === "waiting-approval", "Stage 4 handoff");
    assert.match(runtime.prompts[4]!, /seven beats/);
    assert.match(runtime.prompts[4]!, /research queries/);

    teams.decideVideoStage(run.id, "approve");
    await waitFor(() => store.teamRun(run.id)?.currentStageId === "stage_5" && store.teamRun(run.id)?.status === "waiting-approval", "Stage 5 handoff");
    assert.match(runtime.prompts[5]!, /\[CONFIRMED\] source example.com\/source/);
    assert.match(runtime.prompts[5]!, /Lock Pair 2/);
    assert.equal(runtime.prompts.length, 6);

    teams.decideVideoStage(run.id, "approve");
    current = store.teamRun(run.id)!;
    assert.equal(current.status, "passed");
    assert.equal(current.awaitingPerformanceData, true);
    assert.equal(current.currentStageId, "stage_6");
    assert.equal(runtime.prompts.length, 6, "performance agent stays dormant until analytics are supplied");
    assert.deepEqual(store.team(videoTeam.id)!.channelBrief!.benchmarks.past_learnings, []);
    assert.throws(() => teams.decideVideoStage(run.id, "submit-performance"), /CSV\/JSON/i);

    const analytics = JSON.stringify({ views: 8400, impressions: 92000, ctr: 4.2, avd: "05:12", retention: [{ at: "00:30", value: 0.68 }] });
    teams.decideVideoStage(run.id, "submit-performance", analytics);
    await waitFor(() => store.teamRun(run.id)?.status === "waiting-approval" && store.teamRun(run.id)?.entries.some((entry) => entry.stageId === "stage_6"), "Stage 6 handoff");
    current = store.teamRun(run.id)!;
    assert.equal(runtime.prompts.length, 7);
    assert.match(runtime.prompts[6]!, /"impressions":92000/);
    assert.match(runtime.prompts[6]!, /SCRIPT HANDOFF/);
    assert.deepEqual(current.learningUpdates, [
      "Keep the opening visual tied to the locked promise.",
      "Recheck CTR and retention together after a larger sample.",
    ]);

    teams.decideVideoStage(run.id, "approve");
    current = store.teamRun(run.id)!;
    assert.equal(current.status, "passed");
    assert.equal(current.awaitingPerformanceData, false);
    assert.deepEqual(videoTeam.channelBrief!.benchmarks.past_learnings, current.learningUpdates);
    assert.deepEqual(store.team(videoTeam.id)!.channelBrief!.benchmarks.past_learnings, current.learningUpdates);
    await store.persist();
    const restored = new Store(join(dir, "db.json"));
    await restored.ready;
    assert.deepEqual(restored.teamRun(run.id)?.stageOutputs, current.stageOutputs, "all approved handoff packets survive reload");
    assert.deepEqual(restored.team(videoTeam.id)?.channelBrief?.benchmarks.past_learnings, current.learningUpdates, "learning updates survive reload");
  } finally {
    if (previousDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = previousDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("learning update parser only accepts the explicit PAST_LEARNINGS_UPDATE section", () => {
  assert.deepEqual(
    extractYouTubeLearningUpdates("Diagnosis\nPAST_LEARNINGS_UPDATE:\n- One\n- Two\n- Three\n- Four"),
    ["One", "Two", "Three"],
  );
  assert.deepEqual(extractYouTubeLearningUpdates("Diagnosis\n- This is not a learning section"), []);
});
