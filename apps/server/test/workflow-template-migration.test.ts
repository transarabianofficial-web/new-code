import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Workflow } from "@opencrew/contracts";
import { Store } from "@opencrew/core";
import { removeLegacySeededWorkflows } from "../src/server";

const CREATED_AT = "2025-02-01T12:00:00.000Z";
type LegacyWorkflowDefinition = Omit<Workflow, "id" | "createdAt" | "updatedAt" | "lastRunAt">;

const LEGACY_WORKFLOWS: LegacyWorkflowDefinition[] = [
  {
    name: "Weekly report",
    description: "Every Friday at 16:00, sum up the week. You approve it before it is sent.",
    icon: "📊",
    schedule: "16:00",
    enabled: true,
    steps: [
      { id: "weekly_0", kind: "agent", title: "Summarize last week's activity", prompt: "Summarize what this crew shipped last week from git logs and task history. Write weekly-report.md.", next: "weekly_1" },
      { id: "weekly_1", kind: "agent", title: "Collect usage numbers", prompt: "Collect token usage and task counts per agent and append them to weekly-report.md.", next: "weekly_2" },
      { id: "weekly_2", kind: "approval", title: "Approve weekly report before sending?", next: "weekly_3" },
      { id: "weekly_3", kind: "agent", title: "Send the weekly report", prompt: "Finalize weekly-report.md into a crisp executive report and publish it.", next: null },
    ],
  },
  {
    name: "Review and ship",
    description: "Implement, review, approve, then open a PR.",
    icon: "🚢",
    enabled: true,
    steps: [
      { id: "review_0", kind: "agent", title: "Implement the change", prompt: "Implement the requested change in the workspace and run the tests.", next: "review_1" },
      { id: "review_1", kind: "agent", title: "Review the diff", prompt: "Review the current git diff for bugs and security issues. Report findings.", next: "review_2" },
      { id: "review_2", kind: "approval", title: "Open the pull request?", next: null },
    ],
  },
  {
    name: "Research brief",
    description: "Research with sources, then write a brief.",
    icon: "🔎",
    enabled: true,
    steps: [
      { id: "research_0", kind: "agent", title: "Research the topic", prompt: "Research the topic using web search. Save sources to research.md.", next: "research_1" },
      { id: "research_1", kind: "agent", title: "Write the brief", prompt: "Write a concise sourced brief from research.md.", next: null },
    ],
  },
];

function createLegacyWorkflow(index: number, id: string, updatedAt = CREATED_AT): Workflow {
  const definition = LEGACY_WORKFLOWS[index]!;
  const stepIds = definition.steps.map((_, stepIndex) => `${id}_step_${stepIndex}`);
  return {
    ...definition,
    id,
    createdAt: CREATED_AT,
    updatedAt,
    steps: definition.steps.map((step, stepIndex) => ({
      ...step,
      id: stepIds[stepIndex]!,
      next: stepIds[stepIndex + 1] ?? null,
    })),
  };
}

test("startup retires only untouched, unrun first-run workflow examples", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-workflow-template-migration-"));
  try {
    const store = new Store(join(directory, "opencrew.json"));
    await store.ready;
    LEGACY_WORKFLOWS.forEach((_, index) => store.upsertWorkflow(createLegacyWorkflow(index, `wf_legacy_${index}`)));

    const editedPrompt = createLegacyWorkflow(0, "wf_legacy_prompt_edited");
    editedPrompt.steps[0]!.prompt = `${editedPrompt.steps[0]!.prompt} Include the team's project links.`;
    store.upsertWorkflow(editedPrompt);

    const editedIcon = createLegacyWorkflow(1, "wf_legacy_icon_edited");
    editedIcon.icon = "🚀";
    store.upsertWorkflow(editedIcon);

    const timestampEdited = createLegacyWorkflow(0, "wf_legacy_timestamp_edited", "2025-02-01T12:05:00.000Z");
    store.upsertWorkflow(timestampEdited);

    const workflowWithRun = createLegacyWorkflow(2, "wf_legacy_ran");
    store.upsertWorkflow(workflowWithRun);
    store.upsertWorkflowRun({
      id: "wfrun_legacy_ran",
      workflowId: workflowWithRun.id,
      status: "done",
      currentStepId: null,
      log: [],
      startedAt: CREATED_AT,
      finishedAt: CREATED_AT,
    });

    const userWorkflow: Workflow = {
      id: "wf_user_custom",
      name: "Weekly report",
      description: "A user-owned workflow with its own content.",
      icon: "📌",
      steps: [{ id: "user_step", kind: "agent", title: "Prepare custom report", prompt: "Use the team's configured sources.", next: null }],
      enabled: true,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    };
    store.upsertWorkflow(userWorkflow);

    removeLegacySeededWorkflows(store);
    assert.deepEqual(
      store.workflows.map((workflow) => workflow.id).sort(),
      ["wf_legacy_icon_edited", "wf_legacy_prompt_edited", "wf_legacy_ran", "wf_legacy_timestamp_edited", "wf_user_custom"].sort(),
    );
    assert.equal(store.workflowRuns[0]?.workflowId, "wf_legacy_ran");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
