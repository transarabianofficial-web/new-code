import type { TaskPlanEntry } from "@opencrew/contracts";

/** Parse bounded provider-reported ACP plan snapshots; never infer completion. */
export function normalizeAcpPlan(input: unknown): TaskPlanEntry[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 12) return null;
  const result: TaskPlanEntry[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== "object") return null;
    const { content, status } = entry as Record<string, unknown>;
    if (typeof content !== "string" || !content.trim() || content.length > 240 ||
        (status !== "pending" && status !== "in_progress" && status !== "completed")) return null;
    result.push({ title: content.trim(), status });
  }
  return result;
}

/** Read explicit, complete plan snapshots from agent text. Malformed blocks remain visible. */
export function extractTextPlans(text: string): { text: string; entries?: TaskPlanEntry[] } {
  let entries: TaskPlanEntry[] | undefined;
  const cleaned = text.replace(/^<task_plan>\s*\r?\n([\s\S]*?)^<\/task_plan>\s*$/gm, (full, body: string) => {
    const lines = body.trim().split(/\r?\n/);
    if (!lines.length || lines.length > 12) return full;
    const parsed: TaskPlanEntry[] = [];
    for (const line of lines) {
      const m = /^- \[(pending|in_progress|completed)\] (\S.{0,239})$/.exec(line.trim());
      if (!m) return full;
      parsed.push({ status: m[1] as TaskPlanEntry["status"], title: m[2]!.trim() });
    }
    entries = parsed;
    return "";
  });
  return { text: cleaned.trim(), entries };
}

export const TASK_PLAN_DIRECTIVE = `For each assigned task, briefly break the actual request into concrete, ordered steps, then carry them out using available tools and permissions. Keep the plan appropriate to the task; simple requests can have one step. Report blockers and ask for input instead of inventing access or results. Never mark an unperformed step completed. Completion is your report, not independent verification.
Use your native plan update mechanism when available. Otherwise, emit a complete snapshot before work and again whenever progress changes, in this exact format (one to twelve concise lines):
<task_plan>
- [in_progress] Inspect the relevant inputs
- [pending] Perform the requested work
- [pending] Check and report the outcome
</task_plan>
Use only pending, in_progress, or completed. Replace the example with task-specific steps. Continue executing after reporting the plan; do not stop at planning unless input or approval is needed.`;
