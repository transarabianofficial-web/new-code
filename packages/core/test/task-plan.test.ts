import assert from "node:assert/strict";
import test from "node:test";
import { extractTextPlans, normalizeAcpPlan } from "../src/task-plan";

test("ACP plan snapshots map only valid, bounded statuses and preserve order", () => {
  assert.deepEqual(normalizeAcpPlan([{ content: "Inspect files", status: "in_progress" }, { content: "Verify results", status: "pending" }]), [
    { title: "Inspect files", status: "in_progress" }, { title: "Verify results", status: "pending" },
  ]);
  assert.equal(normalizeAcpPlan([{ content: "Done?", status: "unknown" }]), null);
  assert.equal(normalizeAcpPlan(Array.from({ length: 13 }, () => ({ content: "x", status: "completed" }))), null);
});

test("text snapshots update plan without hiding incomplete or malformed content", () => {
  const result = extractTextPlans('<task_plan>\n- [in_progress] Inspect files\n- [pending] Verify results\n</task_plan>\nProgress.\n<task_plan>\n- [completed] Inspect files\n- [in_progress] Verify results\n</task_plan>\nFinal.');
  assert.equal(result.entries?.[0]?.status, "completed");
  assert.equal(result.entries?.[1]?.status, "in_progress");
  assert.equal(result.text, "Progress.\n\nFinal.");
  const incomplete = '<task_plan>\n- [pending] Inspect files';
  assert.equal(extractTextPlans(incomplete).text, incomplete);
  const malformed = '<task_plan>\n- [done] Invented\n</task_plan>';
  assert.equal(extractTextPlans(malformed).text, malformed);
});
