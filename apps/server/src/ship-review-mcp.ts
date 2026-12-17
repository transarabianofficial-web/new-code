import { tmpdir } from "node:os";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  CurriculumUpdateChecker,
  curriculumCatalog,
  analyzeErrorsLineByLine,
  auditMemoryAndRules,
  evaluateShipApproval,
  evaluateSpecKitConvergence,
  generateSdlcArtifact,
  planParallelWorktrees,
  resolveRealPathInsideRoot,
  runVerifiedCodeReview,
  scaffoldSpecKitArtifact,
} from "@opencrew/core";

const explicitWorkspace = process.env.OPENCREW_WORKSPACE?.trim();
const workspacePath = explicitWorkspace || process.cwd();

async function resolveMcpRootDir(rawRootDir: unknown): Promise<string> {
  if (typeof rawRootDir !== "string" || !rawRootDir.trim()) {
    return workspacePath;
  }
  const candidate = rawRootDir.trim();
  if (explicitWorkspace) {
    return resolveRealPathInsideRoot(explicitWorkspace, candidate);
  }
  try {
    return await resolveRealPathInsideRoot(workspacePath, candidate);
  } catch {
    return resolveRealPathInsideRoot(tmpdir(), candidate);
  }
}

const curriculumUpdates = new CurriculumUpdateChecker();
let updateTimer: ReturnType<typeof setInterval> | undefined;

const TOOLS = [
  {
    name: "learning_curriculum_catalog",
    description: "List curated freeCodeCamp curriculum starting points and coverage limitations; no remote code is executed.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "learning_curriculum_updates",
    description: "Check the latest freeCodeCamp curriculum commit, cached for 24 hours; reports stale data and errors. Checks daily while this MCP process stays active after first use.",
    inputSchema: { type: "object", properties: { force: { type: "boolean" } } },
  },
  {
    name: "ship_review_line_by_line",
    description:
      "Run 4-stage verified code review (Find -> Adversarial Verify -> Rank Important/Pre-existing/Nit -> Line-by-line report) over git diffs and code files, respecting REVIEW.md.",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string" },
        level: { type: "string", enum: ["quick", "standard", "deep"] },
        files: { type: "array", items: { type: "string" } },
        maxNits: { type: "number" },
      },
    },
  },
  {
    name: "ship_analyze_errors_and_fix_plan",
    description:
      "Run deterministic compiler/build/test checks or parse raw stack traces, inspect exact source lines around each failure, classify root cause, and emit a fix plan that never weakens test assertions.",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string" },
        command: { type: "string" },
        errorOutput: { type: "string" },
        runChecks: { type: "boolean" },
      },
    },
  },
  {
    name: "ship_generate_sdlc_artifact",
    description:
      "Generate version-controlled AI-Native SDLC chain artifacts: intent.md (Stage 1 Plan), spec.md (Stage 2 Design), plan.md (Stage 3 Build Plan Mode), or REVIEW.md (Stage 5 Review Policy).",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string" },
        kind: { type: "string", enum: ["intent", "spec", "plan", "review"] },
        title: { type: "string" },
        summary: { type: "string" },
        affectedPaths: { type: "array", items: { type: "string" } },
        constraints: { type: "array", items: { type: "string" } },
        questions: { type: "array", items: { type: "string" } },
        dryRun: { type: "boolean" },
      },
      required: ["kind", "title", "summary"],
    },
  },
  {
    name: "ship_pr_steward_evaluate",
    description:
      "Evaluate Code Ship readiness (Code Review + PR Steward + Approval Policy under observe or enforce mode), checking protected paths and emitting reversible undo instructions.",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string" },
        mode: { type: "string", enum: ["observe", "enforce"] },
        reviewLevel: { type: "string", enum: ["quick", "standard", "deep"] },
        protectedPaths: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "ship_memory_rules_audit",
    description:
      "Run prompt-audit over AGENTS.md, REVIEW.md, .opencrew/rules/*.md (paths YAML frontmatter), and MEMORY.md (200-line / 25KB cap).",
    inputSchema: {
      type: "object",
      properties: { rootDir: { type: "string" } },
    },
  },
  {
    name: "ship_worktree_plan",
    description:
      "Split multi-file engineering tasks into non-overlapping isolated git worktrees (isolation: worktree) so parallel sessions never collide on edits.",
    inputSchema: {
      type: "object",
      properties: {
        tasks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              files: { type: "array", items: { type: "string" } },
            },
            required: ["id", "title", "files"],
          },
        },
      },
      required: ["tasks"],
    },
  },
  {
    name: "ship_speckit_scaffold",
    description:
      "Scaffold clean-room Spec Kit SDD artifacts (.specify/memory/constitution.md, specs/<NNN>-<slug>/spec|plan|tasks|checklists, .specify/bugs/<slug>/assessment.md, or .specify/assessments/<slug>/intake.md) with root path safety & secret redaction.",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string" },
        kind: {
          type: "string",
          enum: ["constitution", "specify", "plan", "tasks", "checklist", "bug-assess", "assess-intake"],
        },
        slug: { type: "string" },
        title: { type: "string" },
        summary: { type: "string" },
        constraints: { type: "array", items: { type: "string" } },
        domain: { type: "string" },
        dryRun: { type: "boolean" },
      },
      required: ["kind", "title", "summary"],
    },
  },
  {
    name: "ship_speckit_convergence",
    description:
      "Run read-only Spec Kit cross-artifact convergence check across constitution.md, spec.md, plan.md, tasks.md, and checklists/ before implementation or convergence.",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string" },
        featureDir: { type: "string" },
      },
    },
  },
];

const server = new Server(
  { name: "opencrew-code-ship", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  const a = (args ?? {}) as Record<string, unknown>;
  const rootDir = await resolveMcpRootDir(a.rootDir);
  let result: unknown;

  switch (name) {
    case "learning_curriculum_catalog":
      result = curriculumCatalog();
      break;
    case "learning_curriculum_updates":
      if (!updateTimer) {
        updateTimer = setInterval(() => { void curriculumUpdates.check(); }, 24 * 60 * 60 * 1000);
        updateTimer.unref();
      }
      result = await curriculumUpdates.check(a.force === true);
      break;
    case "ship_review_line_by_line":
      result = await runVerifiedCodeReview({
        rootDir,
        level: (a.level as "quick" | "standard" | "deep") ?? "standard",
        files: Array.isArray(a.files) ? (a.files as string[]) : undefined,
        maxNits: typeof a.maxNits === "number" ? a.maxNits : undefined,
      });
      break;
    case "ship_analyze_errors_and_fix_plan":
      result = await analyzeErrorsLineByLine({
        rootDir,
        command: typeof a.command === "string" ? a.command : undefined,
        errorOutput: typeof a.errorOutput === "string" ? a.errorOutput : undefined,
        runChecks: typeof a.runChecks === "boolean" ? a.runChecks : true,
      });
      break;
    case "ship_generate_sdlc_artifact":
      result = await generateSdlcArtifact({
        rootDir,
        kind: (a.kind as "intent" | "spec" | "plan" | "review") ?? "plan",
        title: String(a.title ?? "Feature Change"),
        summary: String(a.summary ?? ""),
        affectedPaths: Array.isArray(a.affectedPaths) ? (a.affectedPaths as string[]) : undefined,
        constraints: Array.isArray(a.constraints) ? (a.constraints as string[]) : undefined,
        questions: Array.isArray(a.questions) ? (a.questions as string[]) : undefined,
        dryRun: Boolean(a.dryRun),
      });
      break;
    case "ship_pr_steward_evaluate":
      result = await evaluateShipApproval({
        rootDir,
        mode: (a.mode as "observe" | "enforce") ?? "observe",
        reviewLevel: (a.reviewLevel as "quick" | "standard" | "deep") ?? "standard",
        protectedPaths: Array.isArray(a.protectedPaths) ? (a.protectedPaths as string[]) : undefined,
      });
      break;
    case "ship_memory_rules_audit":
      result = await auditMemoryAndRules(rootDir);
      break;
    case "ship_worktree_plan":
      result = planParallelWorktrees(
        Array.isArray(a.tasks)
          ? (a.tasks as { id: string; title: string; files: string[] }[])
          : [],
      );
      break;
    case "ship_speckit_scaffold":
      result = await scaffoldSpecKitArtifact({
        rootDir,
        kind:
          (a.kind as
            | "constitution"
            | "specify"
            | "plan"
            | "tasks"
            | "checklist"
            | "bug-assess"
            | "assess-intake") ?? "specify",
        slug: typeof a.slug === "string" ? a.slug : undefined,
        title: String(a.title ?? "Feature"),
        summary: String(a.summary ?? ""),
        constraints: Array.isArray(a.constraints) ? (a.constraints as string[]) : undefined,
        domain: typeof a.domain === "string" ? a.domain : undefined,
        dryRun: Boolean(a.dryRun),
      });
      break;
    case "ship_speckit_convergence":
      result = await evaluateSpecKitConvergence({
        rootDir,
        featureDir: typeof a.featureDir === "string" ? a.featureDir : undefined,
      });
      break;
    default:
      throw new Error(`Unknown ship review tool: ${name}`);
  }

  return {
    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
  };
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
