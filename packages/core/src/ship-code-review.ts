import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveRealPathInsideRoot } from "./path-safety";
import { mcpEnvironmentWithoutControlCredentials } from "./providers/mcp-config";

const execFileAsync = promisify(execFile);

const SHELL_META_RE = /[;&|`$<>!\n\r\0]/;
const ALLOWED_DIAGNOSTIC_BINS = new Set([
  "npm",
  "npx",
  "node",
  "tsc",
  "vitest",
  "jest",
  "eslint",
  "prettier",
  "pytest",
  "cargo",
  "go",
  "git",
]);
const ALLOWED_NPX_TOOLS = new Set(["tsc", "vitest", "jest", "eslint", "prettier", "tsx"]);

/**
 * Validates that a diagnostic check command passed to analyzeErrorsLineByLine
 * uses an allowlisted dev/test tool with safe flags (blocking RCE like `bash -c`, `node -e`, etc.).
 */
export function validateSafeDiagnosticCommand(command: string): { bin: string; args: string[]; display: string } {
  const trimmed = command.trim();
  if (!trimmed || trimmed.length > 300 || SHELL_META_RE.test(trimmed)) {
    throw new Error("Disallowed or unsafe characters in diagnostic command");
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const rawBin = parts[0] ?? "";
  const bin = path.basename(rawBin);
  if (!rawBin || rawBin.includes("/") || rawBin.includes("\\") || !ALLOWED_DIAGNOSTIC_BINS.has(bin)) {
    throw new Error(
      `Disallowed diagnostic executable "${rawBin}". Allowed tools: ${[...ALLOWED_DIAGNOSTIC_BINS].join(", ")}`,
    );
  }
  const args = parts.slice(1);
  if (bin === "node") {
    const allowedNodeFlags = new Set(["--test", "--check", "-v", "--version"]);
    if (args.length === 0 || !args.every((a) => allowedNodeFlags.has(a) || /^[^-].*\.(?:m|c)?[jt]s$/.test(a))) {
      throw new Error("`node` diagnostic commands only permit `--test`, `--check`, `--version`, or test file paths");
    }
  } else if (bin === "npm") {
    const sub = args[0] ?? "";
    if (!["test", "run"].includes(sub)) {
      throw new Error("`npm` diagnostic commands only permit `npm test` or `npm run <script>`");
    }
    if (sub === "run" && (!args[1] || !/^[a-zA-Z0-9:._-]+$/.test(args[1]))) {
      throw new Error("Invalid npm script name");
    }
  } else if (bin === "npx") {
    const tool = args[0] ?? "";
    if (!ALLOWED_NPX_TOOLS.has(tool)) {
      throw new Error(`\`npx\` diagnostic commands only permit: ${[...ALLOWED_NPX_TOOLS].join(", ")}`);
    }
  } else if (bin === "git") {
    const sub = args[0] ?? "";
    if (!["status", "diff", "log"].includes(sub)) {
      throw new Error("`git` diagnostic commands only permit read-only `status`, `diff`, or `log`");
    }
  } else if (bin === "pytest") {
    if (args.some((a) => a === "-c" || a.startsWith("--confcutdir="))) {
      throw new Error("Disallowed pytest flag");
    }
  } else if (bin === "go") {
    const sub = args[0] ?? "";
    if (!["test", "vet", "build"].includes(sub)) {
      throw new Error("`go` diagnostic commands only permit `test`, `vet`, or `build`");
    }
  } else if (bin === "cargo") {
    const sub = args[0] ?? "";
    if (!["test", "check", "clippy"].includes(sub)) {
      throw new Error("`cargo` diagnostic commands only permit `test`, `check`, or `clippy`");
    }
  }
  return { bin, args, display: [bin, ...args].join(" ") };
}

export type ReviewLevel = "quick" | "standard" | "deep";
export type ReviewSeverity = "Important" | "Pre-existing" | "Nit";
export type ReviewPass = "Bugs" | "Errors" | "Security" | "Compliance" | "Tests";

export interface LineByLineFinding {
  id: string;
  severity: ReviewSeverity;
  pass: ReviewPass;
  file: string;
  line: number;
  title: string;
  lineSnippet: string;
  evidence: string;
  verificationNote: string;
  suggestedFix: string;
  verified: boolean;
}

export interface VerifiedCodeReviewResult {
  reviewedAt: string;
  rootDir: string;
  level: ReviewLevel;
  filesReviewed: string[];
  guidanceFilesLoaded: string[];
  candidateCount: number;
  droppedFalsePositives: number;
  maxNitsCap: number;
  truncatedNitsCount: number;
  counts: {
    important: number;
    preExisting: number;
    nit: number;
    total: number;
  };
  findings: LineByLineFinding[];
  markdownSummary: string;
}

export interface ErrorLocationSlice {
  file: string;
  line: number;
  column?: number;
  message: string;
  rootCauseCategory: string;
  contextLines: { lineNumber: number; text: string; isErrorLine: boolean }[];
  fixGuidance: string;
}

export interface ErrorAnalysisResult {
  analyzedAt: string;
  rootDir: string;
  commandRan?: string;
  exitCode?: number;
  passed: boolean;
  locations: ErrorLocationSlice[];
  rawExcerpt: string;
  nextSteps: string[];
}

export interface MemoryAuditIssue {
  severity: "warning" | "error" | "info";
  file: string;
  rule: string;
  detail: string;
  recommendation: string;
}

export interface MemoryRulesAuditResult {
  auditedAt: string;
  rootDir: string;
  filesChecked: {
    file: string;
    exists: boolean;
    lines: number;
    bytes: number;
    status: "ok" | "warning" | "over-limit";
  }[];
  issues: MemoryAuditIssue[];
  passed: boolean;
}

export interface ShipApprovalResult {
  evaluatedAt: string;
  rootDir: string;
  mode: "observe" | "enforce";
  /** Local repository readiness only; no remote review/check/approval is performed. */
  scope: "local-only";
  remotePrUpdated: false;
  decision: "approved" | "changes_requested" | "requires_human_signoff";
  changedFiles: string[];
  protectedPathsTouched: string[];
  reviewSummary: VerifiedCodeReviewResult["counts"];
  reasons: string[];
  changeReviewGuidance: string;
  stewardCommentMarkdown: string;
}

export interface PlaybookPattern {
  id: string;
  stage: "Discover" | "Design" | "Build" | "Ship" | "Operate";
  domain: "software-engineering" | "data-analysis" | "accounting" | "graphic-design" | "social-media-marketing" | "all";
  title: string;
  prompt: string;
  verificationHint: string;
}

export const PLAYBOOK_PATTERNS: PlaybookPattern[] = [
  {
    id: "play_ship_pr",
    stage: "Ship",
    domain: "software-engineering",
    title: "Code Ship: Review, Fix & Policy Gate (/ship)",
    prompt:
      "Review all uncommitted/branch changes line-by-line across Bugs, Security & Compliance, fix any verified Important defects without modifying test assertions, verify build + tests pass cleanly, and generate a local PR Steward summary with safe rollback guidance only when the affected change is identifiable. Never suggest destructive reset commands.",
    verificationHint: "Important findings == 0, typecheck + unit tests exit 0; report changed files and safe rollback guidance only when identifiable.",
  },
  {
    id: "play_verified_code_review",
    stage: "Build",
    domain: "software-engineering",
    title: "4-Stage Verified Code Review (Find -> Verify -> Rank -> Post)",
    prompt:
      "Run a Deep line-by-line review of the current diff and surrounding code for logic bugs, race conditions, null/bounds defects, and security issues. Adversarially verify every candidate finding to eliminate false positives and rank findings as Important, Pre-existing, or Nit (max 5 Nits).",
    verificationHint: "Each finding cites file:line, verification proof, and exact patch hint.",
  },
  {
    id: "play_bug_reproduce_fix",
    stage: "Operate",
    domain: "software-engineering",
    title: "Reproduce Failing Test -> Line-by-Line Root Cause -> Fix",
    prompt:
      "Reproduce the reported error as a failing test first, run it to confirm the expected failure, inspect the failing file line-by-line to isolate root cause, fix the production code (leaving test assertions intact), and verify all tests pass.",
    verificationHint: "Failing test fails before patch and passes after patch with zero test skips.",
  },
  {
    id: "play_sdlc_spec_plan",
    stage: "Design",
    domain: "software-engineering",
    title: "AI-Native SDLC: intent.md -> spec.md -> plan.md",
    prompt:
      "Produce or refine intent.md (problem, outcome, constraints), synthesize spec.md with flagged policy/architecture concerns, and write plan.md listing exact files to touch, order of work, risks, and binary verification checks before modifying application code.",
    verificationHint: "intent.md, spec.md, and plan.md exist with unambiguous proof criteria.",
  },
  {
    id: "play_worktree_split",
    stage: "Build",
    domain: "software-engineering",
    title: "Parallel Subagents & Git Worktree Isolation Plan",
    prompt:
      "Decompose the feature into independent file-disjoint workstreams suitable for parallel git worktrees (isolation: worktree) plus a fresh-context Verifier subagent pass after implementation.",
    verificationHint: "Zero overlapping files across parallel worktrees + verifier check defined.",
  },
  {
    id: "play_incident_postmortem",
    stage: "Operate",
    domain: "software-engineering",
    title: "On-Call Incident Triage -> Rollback Check -> intent.md Loop",
    prompt:
      "Compare error signatures against recent deploy diffs and logs, identify the root cause, verify the rehearsed rollback or minimal fix, write lessons learned, and capture any systemic follow-up in intent.md.",
    verificationHint: "Root cause backed by log/diff evidence + permanent regression eval added.",
  },
  {
    id: "play_data_csv_dashboard",
    stage: "Operate",
    domain: "data-analysis",
    title: "Profile Data File -> Verify Totals -> Interactive HTML Report",
    prompt:
      "Profile the dataset schemas/nulls/denominators in DuckDB/SQL, tie out every KPI total back to raw source rows to eliminate fan-out errors, and generate an interactive HTML report with charts verified in Virtual Browser.",
    verificationHint: "Zero fan-out discrepancy; sample sizes, medians & caveats stated.",
  },
  {
    id: "play_acc_line_audit",
    stage: "Operate",
    domain: "accounting",
    title: "Line-by-Line Ledger, Formula & Trial Balance Verification",
    prompt:
      "Audit every journal entry and Excel workbook formula line-by-line (`Trace Precedents`, `ROUND` checks, double-entry balance), verify `Assets - Liabilities - Equity - NetIncome === 0`, and emit an Important/Nit close report before sign-off.",
    verificationHint: "Trial balance residual == 0.00 across all currencies.",
  },
  {
    id: "play_design_screenshot_loop",
    stage: "Design",
    domain: "graphic-design",
    title: "Mockup-to-Prototype + Browser Screenshot Self-Check Diff",
    prompt:
      "Implement the visual design using semantic tokens, take real desktop & mobile screenshots via Virtual Browser, inspect contrast (>= 4.5:1) and layout alignment against the target spec line-by-line, and iterate until zero P0/P1 defects remain.",
    verificationHint: "WCAG contrast >= 4.5:1, zero horizontal overflow, screenshot verified.",
  },
  {
    id: "play_smm_variations_audit",
    stage: "Operate",
    domain: "social-media-marketing",
    title: "Data-Driven Hook Variations + Legal/Attribution Pre-Flight Review",
    prompt:
      "Analyze campaign performance CSV, generate 20 new headline/hook variations strictly under 90 characters, and run pre-publish review checking FTC #ad disclosures, lowercase UTMs, Pixel/CAPI deduplication, and zero unsupported claims.",
    verificationHint: "All 20 variations < 90 chars; UTM & disclosure checks pass.",
  },
  {
    id: "play_cross_memory_audit",
    stage: "Build",
    domain: "all",
    title: "Prompt & Memory Audit (prompt-audit + Rules Hygiene)",
    prompt:
      "Audit AGENTS.md, REVIEW.md, .opencrew/rules/*.md, and MEMORY.md against 200-line/25KB limits, valid YAML paths: frontmatter, non-contradictory rules, and stale file references; propose minimal trims and deterministic hooks.",
    verificationHint: "auditMemoryAndRules passes with zero over-limit or malformed rules.",
  },
];

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".venv",
  "__pycache__",
  ".demo-data",
  "Unselected files",
]);

const CODE_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".rb",
  ".php",
  ".sh",
  ".css",
  ".scss",
  ".sql",
  ".json",
  ".yml",
  ".yaml",
]);

function isCodeFile(filePath: string): boolean {
  return CODE_EXTS.has(path.extname(filePath).toLowerCase());
}

async function listTargetFiles(rootDir: string, maxFiles = 250): Promise<string[]> {
  const out: string[] = [];
  const queue = [path.resolve(rootDir)];
  while (queue.length > 0 && out.length < maxFiles) {
    const dir = queue.shift()!;
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) queue.push(path.join(dir, entry.name));
      } else if (entry.isFile() && isCodeFile(entry.name)) {
        out.push(path.join(dir, entry.name));
      }
    }
  }
  return out;
}

async function readReviewPolicyGuidance(rootDir: string): Promise<{
  guidanceFiles: string[];
  maxNits: number;
  excludeGlobs: string[];
}> {
  const candidates = ["REVIEW.md", "CLAUDE.md", "AGENTS.md", ".claude/CLAUDE.md"];
  const guidanceFiles: string[] = [];
  let maxNits = 5;
  const excludeGlobs: string[] = [];

  for (const rel of candidates) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    guidanceFiles.push(rel);
    if (rel === "REVIEW.md") {
      const txt = await fsp.readFile(full, "utf8").catch(() => "");
      const capMatch = /(?:at\s+most|cap|max)\s+(\d+)\s+nits/i.exec(txt);
      if (capMatch) {
        maxNits = Math.max(1, Math.min(25, Number(capMatch[1])));
      }
      const doNotReportSection = /##\s*Do not report([\s\S]*?)(?:\n##|$)/i.exec(txt);
      if (doNotReportSection?.[1]) {
        for (const m of doNotReportSection[1].matchAll(/`([^`]+)`|under\s+([A-Za-z0-9_./*-]+)/gi)) {
          const val = (m[1] ?? m[2] ?? "").trim();
          if (val) excludeGlobs.push(val);
        }
      }
    }
  }
  return { guidanceFiles, maxNits, excludeGlobs };
}

function isExcludedByReviewPolicy(relPath: string, excludeGlobs: string[]): boolean {
  const norm = relPath.replace(/\\/g, "/");
  for (const pat of excludeGlobs) {
    const clean = pat.replace(/^\.?\//, "").replace(/\/\*+$/, "").replace(/\*+$/, "");
    if (clean && norm.startsWith(clean)) return true;
  }
  return false;
}

async function getChangedLinesFromGit(rootDir: string): Promise<{
  isGitRepo: boolean;
  changedFiles: string[];
  changedLineNumbers: Map<string, Set<number>>;
}> {
  const changedLineNumbers = new Map<string, Set<number>>();
  try {
    const { stdout: statusOut } = await execFileAsync("git", ["status", "--porcelain"], {
      cwd: rootDir,
      timeout: 5_000,
      env: mcpEnvironmentWithoutControlCredentials(process.env),
    });
    const statusFiles = statusOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => l.slice(3).trim().replace(/^"(.*)"$/, "$1"))
      .map((p) => (p.includes(" -> ") ? p.split(" -> ").pop()!.trim() : p));

    for (const args of [
      ["diff", "-U0", "--no-color"],
      ["diff", "--cached", "-U0", "--no-color"],
    ]) {
      const { stdout: diffOut } = await execFileAsync("git", args, {
        cwd: rootDir,
        timeout: 6_000,
        env: mcpEnvironmentWithoutControlCredentials(process.env),
      }).catch(() => ({ stdout: "" }));
      let currentFile = "";
      for (const line of diffOut.split(/\r?\n/)) {
        if (line.startsWith("+++ b/")) {
          currentFile = line.slice(6).trim();
          if (!changedLineNumbers.has(currentFile)) changedLineNumbers.set(currentFile, new Set<number>());
        } else if (line.startsWith("@@ ") && currentFile) {
          const m = /\+(\d+)(?:,(\d+))?/.exec(line);
          if (m) {
            const start = Number(m[1]);
            const count = m[2] !== undefined ? Number(m[2]) : 1;
            const set = changedLineNumbers.get(currentFile)!;
            for (let k = 0; k < Math.max(1, count); k += 1) {
              set.add(start + k);
            }
          }
        }
      }
    }
    const allChanged = Array.from(new Set([...statusFiles, ...changedLineNumbers.keys()]));
    return { isGitRepo: true, changedFiles: allChanged, changedLineNumbers };
  } catch {
    return { isGitRepo: false, changedFiles: [], changedLineNumbers };
  }
}

interface CandidateFinding extends Omit<LineByLineFinding, "verified" | "verificationNote"> {
  lineWindow: string[];
  changedLine: boolean;
}

/**
 * 4-Stage Verified Code Review Engine (OpenCrew Code Ship):
 *   Stage 1: Find   (Multi-lens pass: Bugs, Errors, Security, Compliance, Tests)
 *   Stage 2: Verify (Adversarial check against surrounding code to drop false positives)
 *   Stage 3: Rank   (Deduplicate + rank Important > Pre-existing > Nit + cap Nits per REVIEW.md)
 *   Stage 4: Report (Line-by-line inline report with file:line + suggested fix)
 */
export async function runVerifiedCodeReview(options: {
  rootDir: string;
  level?: ReviewLevel;
  files?: string[];
  maxNits?: number;
  includeGitDiff?: boolean;
}): Promise<VerifiedCodeReviewResult> {
  const rootDir = path.resolve(options.rootDir);
  const level: ReviewLevel = options.level ?? "standard";
  const policy = await readReviewPolicyGuidance(rootDir);
  const maxNitsCap = options.maxNits ?? policy.maxNits;

  const gitState = options.includeGitDiff === false
    ? { isGitRepo: false, changedFiles: [], changedLineNumbers: new Map<string, Set<number>>() }
    : await getChangedLinesFromGit(rootDir);

  let targetPaths: string[] = [];
  if (options.files && options.files.length > 0) {
    const resolvedFiles: string[] = [];
    for (const f of options.files) {
      const checked = await resolveRealPathInsideRoot(rootDir, f).catch(() => null);
      if (checked && fs.existsSync(checked)) resolvedFiles.push(checked);
    }
    targetPaths = resolvedFiles;
  } else if (gitState.changedFiles.length > 0 && level !== "deep") {
    targetPaths = gitState.changedFiles
      .map((rel) => path.resolve(rootDir, rel))
      .filter((p) => fs.existsSync(p) && isCodeFile(p));
  }
  if (targetPaths.length === 0 || level === "deep") {
    const discovered = await listTargetFiles(rootDir, level === "deep" ? 300 : level === "standard" ? 120 : 40);
    const merged = new Set([...targetPaths, ...discovered]);
    targetPaths = Array.from(merged);
  }

  const candidates: CandidateFinding[] = [];
  const reviewedRelFiles: string[] = [];

  // Stage 1: Multi-lens parallel line-by-line scan
  for (const absPath of targetPaths) {
    const rel = path.relative(rootDir, absPath).replace(/\\/g, "/");
    if (!rel || isExcludedByReviewPolicy(rel, policy.excludeGlobs)) continue;
    // Skip internal review rules themselves when scanning for bug patterns
    if (rel.endsWith("ship-code-review.ts") || rel.endsWith("security-guard.ts")) continue;

    const raw = await fsp.readFile(absPath, "utf8").catch(() => "");
    if (!raw || raw.length > 600_000) continue;
    reviewedRelFiles.push(rel);

    const lines = raw.split(/\r?\n/);
    const changedSet = gitState.changedLineNumbers.get(rel);
    const isTestFile = /(?:^|\/)(?:test|tests|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(rel);
    const isCodeExt = /\.(?:[cm]?[jt]sx?|py|go|rs|java|rb|php|sh)$/i.test(rel);

    // JSON parse check for .json files
    if (path.extname(rel).toLowerCase() === ".json") {
      try {
        JSON.parse(raw);
      } catch (err) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: "Important",
          pass: "Errors",
          file: rel,
          line: 1,
          title: "Invalid JSON syntax",
          lineSnippet: lines[0]?.slice(0, 120) ?? "",
          evidence: err instanceof Error ? err.message : "JSON parse error",
          suggestedFix: "Fix syntax error (trailing comma, missing quote, or unclosed brace) and re-parse JSON.",
          lineWindow: lines.slice(0, 6),
          changedLine: Boolean(changedSet?.size),
        });
      }
      continue;
    }

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      const trimmed = line.trim();
      const changedLine = changedSet ? changedSet.has(lineNo) : false;
      const severityForChange = (base: ReviewSeverity): ReviewSeverity =>
        changedSet && changedSet.size > 0 && !changedLine && base === "Important" ? "Pre-existing" : base;
      const windowLines = lines.slice(Math.max(0, idx - 4), Math.min(lines.length, idx + 6));

      // Merge conflict markers
      if (/^(?:<{7}\s|={7}$|>{7}\s)/.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: "Important",
          pass: "Errors",
          file: rel,
          line: lineNo,
          title: "Unresolved git merge conflict marker",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Conflict delimiter left in source file breaks compilation/runtime.",
          suggestedFix: "Resolve both conflict sides cleanly and remove `<<<<<<<` / `=======` / `>>>>>>>` markers.",
          lineWindow: windowLines,
          changedLine,
        });
        return;
      }

      if (!isCodeExt) return;

      // Test integrity check (Stage 4: never weaken/skip tests to pass)
      if (isTestFile && /\b(?:test|it|describe)\.skip\s*\(|\b(?:xit|xdescribe|xtest)\s*\(/i.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Tests",
          file: rel,
          line: lineNo,
          title: "Skipped test weakens verification gate",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Skipping tests hides failing assertions instead of fixing the underlying code.",
          suggestedFix: "Re-enable the test and fix the production defect causing it to fail.",
          lineWindow: windowLines,
          changedLine,
        });
      }

      // Bug: NaN equality comparison
      if (/[!=]==?\s*NaN\b|\bNaN\s*[!=]==?/.test(trimmed) && !/^\s*(?:\/\/|\*|#)/.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Bugs",
          file: rel,
          line: lineNo,
          title: "Direct comparison with NaN always evaluates false",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "In JS/TS/Python/C-style semantics, `x === NaN` is always false.",
          suggestedFix: "Use `Number.isNaN(x)` (or `math.isnan(x)` in Python).",
          lineWindow: windowLines,
          changedLine,
        });
      }

      // Bug: Off-by-one loop bound (<= .length)
      if (/;\s*[a-zA-Z_$][\w$]*\s*<=\s*[a-zA-Z_$][\w$.]*\.length\s*;/.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Bugs",
          file: rel,
          line: lineNo,
          title: "Potential off-by-one loop bound (`<= .length`)",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Iterating up to `arr.length` inclusive yields `undefined` at index `arr.length`.",
          suggestedFix: "Use strict `< array.length` unless inclusive index semantics are explicitly bounded.",
          lineWindow: windowLines,
          changedLine,
        });
      }

      // Bug: Swallowed exception in catch block on single line `catch (...) {}`
      if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(trimmed) && !/ignore|intentional|optional/i.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Nit"),
          pass: "Bugs",
          file: rel,
          line: lineNo,
          title: "Empty catch block silently swallows errors",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Swallowing errors hides failures during debugging and incident triage.",
          suggestedFix: "Log or handle the error explicitly, or document why fallback is safe.",
          lineWindow: windowLines,
          changedLine,
        });
      }

      // Bug / Reliability: Division by literal zero
      if (/\/\s*0(?:\s|[;),}]|$)/.test(trimmed) && !/^\s*(?:\/\/|\*|#)/.test(trimmed) && !/https?:\/\//.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Bugs",
          file: rel,
          line: lineNo,
          title: "Literal division by zero",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Dividing by `0` produces `Infinity`/`NaN` in JS or raises `ZeroDivisionError`.",
          suggestedFix: "Guard the denominator (`denom === 0 ? 0 : ...`).",
          lineWindow: windowLines,
          changedLine,
        });
      }

      // Security: Path traversal via path.resolve/join without boundary check
      if (!isTestFile && /\bpath\.(?:resolve|join)\s*\([^)]*(?:req\.|params\.|query\.|body\.|user|input|url\.searchParams)/i.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Security",
          file: rel,
          line: lineNo,
          title: "Unvalidated user-controlled path join/resolve",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Untrusted file path parameters can traverse outside the root directory (`../../etc/passwd`).",
          suggestedFix: "Verify `resolved === root || resolved.startsWith(root + path.sep)` before file I/O.",
          lineWindow: windowLines,
          changedLine,
        });
      }

      // Security: SQL interpolation / eval / innerHTML
      if (!isTestFile && /\b(?:eval|new Function)\s*\(/.test(trimmed) && !/^\s*(?:\/\/|\*)/.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Security",
          file: rel,
          line: lineNo,
          title: "Dynamic code execution (`eval` / `new Function`)",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Evaluating dynamic code strings creates RCE and injection risk.",
          suggestedFix: "Replace dynamic evaluation with structured parsers or explicit dispatch maps.",
          lineWindow: windowLines,
          changedLine,
        });
      }

      if (!isTestFile && /\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^`"'#\n]*\$\{/.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: severityForChange("Important"),
          pass: "Security",
          file: rel,
          line: lineNo,
          title: "Potential SQL injection via template interpolation",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Interpolating variables directly into SQL text bypasses parameterization.",
          suggestedFix: "Use bound query parameters (`?` or `$1`) instead of `${...}`.",
          lineWindow: windowLines,
          changedLine,
        });
      }

      if (level !== "quick" && /\bdebugger\b;?/.test(trimmed) && !/^\s*(?:\/\/|\*)/.test(trimmed)) {
        candidates.push({
          id: `rev_${candidates.length + 1}`,
          severity: "Nit",
          pass: "Compliance",
          file: rel,
          line: lineNo,
          title: "Leftover `debugger` statement",
          lineSnippet: trimmed.slice(0, 120),
          evidence: "Debugger breakpoints pause dev tools and should not ship.",
          suggestedFix: "Remove the `debugger` statement.",
          lineWindow: windowLines,
          changedLine,
        });
      }
    });
  }

  // Stage 2: Adversarial Verification (filter out false positives against surrounding lines)
  const verifiedFindings: LineByLineFinding[] = [];
  let droppedFalsePositives = 0;

  for (const cand of candidates) {
    const windowBlob = cand.lineWindow.join("\n");

    // Verify path traversal finding: if boundary guard is present nearby, drop!
    if (cand.title.includes("Unvalidated user-controlled path")) {
      if (/startsWith\s*\([^)]*(?:sep|path\.sep|root)/.test(windowBlob)) {
        droppedFalsePositives += 1;
        continue;
      }
    }
    // Verify off-by-one loop bound: if loop explicitly checks `arr[i]` guard or `i <` with slice/comment, check
    if (cand.title.includes("off-by-one") && /i\s*<\s*[^=]+\.length/.test(cand.lineSnippet)) {
      droppedFalsePositives += 1;
      continue;
    }
    // Verify SQL interpolation: skip if inside error/log message rather than db.query/execute
    if (cand.title.includes("SQL injection") && /console\.|throw new Error|logger\.|message:/i.test(cand.lineSnippet)) {
      droppedFalsePositives += 1;
      continue;
    }

    verifiedFindings.push({
      id: cand.id,
      severity: cand.severity,
      pass: cand.pass,
      file: cand.file,
      line: cand.line,
      title: cand.title,
      lineSnippet: cand.lineSnippet,
      evidence: cand.evidence,
      verificationNote: cand.changedLine
        ? "Verified directly against changed diff line and surrounding context."
        : "Verified against surrounding file context.",
      suggestedFix: cand.suggestedFix,
      verified: true,
    });
  }

  // Stage 3: Deduplicate & Rank (Important -> Pre-existing -> Nit), cap Nits per REVIEW.md
  const seenKey = new Set<string>();
  const deduped = verifiedFindings.filter((f) => {
    const k = `${f.file}:${f.line}:${f.title}`;
    if (seenKey.has(k)) return false;
    seenKey.add(k);
    return true;
  });

  const severityOrder: Record<ReviewSeverity, number> = {
    Important: 0,
    "Pre-existing": 1,
    Nit: 2,
  };
  deduped.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || a.file.localeCompare(b.file) || a.line - b.line);

  const nonNits = deduped.filter((f) => f.severity !== "Nit");
  const allNits = deduped.filter((f) => f.severity === "Nit");
  const keptNits = allNits.slice(0, maxNitsCap);
  const truncatedNitsCount = Math.max(0, allNits.length - keptNits.length);
  const finalFindings = [...nonNits, ...keptNits];

  const counts = {
    important: finalFindings.filter((f) => f.severity === "Important").length,
    preExisting: finalFindings.filter((f) => f.severity === "Pre-existing").length,
    nit: finalFindings.filter((f) => f.severity === "Nit").length,
    total: finalFindings.length,
  };

  // Stage 4: Inline Summary Markdown
  const summaryLines: string[] = [
    `# Code Review Report (${level.toUpperCase()})`,
    `- Files inspected: **${reviewedRelFiles.length}** | Candidate checks filtered as false positives: **${droppedFalsePositives}**`,
    `- Guidance loaded: ${policy.guidanceFiles.length > 0 ? policy.guidanceFiles.join(", ") : "default rules"}`,
    `- Findings: **${counts.important} Important**, **${counts.preExisting} Pre-existing**, **${counts.nit} Nit**${truncatedNitsCount > 0 ? ` (+${truncatedNitsCount} capped nits)` : ""}`,
    "- Scope: bounded local static heuristics only; this scan does not build/run code or post a PR check/comment. No findings is not proof that code is correct or secure.",
    "",
  ];
  if (finalFindings.length === 0) {
    summaryLines.push("Code review found no blocking bugs, security issues, or compliance violations.");
  } else {
    for (const f of finalFindings) {
      summaryLines.push(
        `### [${f.severity}] ${f.pass} — \`${f.file}:${f.line}\` · ${f.title}`,
        `- **Line**: \`${f.lineSnippet}\``,
        `- **Why**: ${f.evidence} (${f.verificationNote})`,
        `- **Suggested Fix**: ${f.suggestedFix}`,
        "",
      );
    }
  }

  return {
    reviewedAt: new Date().toISOString(),
    rootDir,
    level,
    filesReviewed: reviewedRelFiles,
    guidanceFilesLoaded: policy.guidanceFiles,
    candidateCount: candidates.length,
    droppedFalsePositives,
    maxNitsCap,
    truncatedNitsCount,
    counts,
    findings: finalFindings,
    markdownSummary: summaryLines.join("\n"),
  };
}

/**
 * Error & Stack-Trace Line-by-Line Analyzer:
 * Runs optional build/typecheck/test check or parses raw error logs,
 * loads surrounding source lines around each error location, and classifies root cause.
 */
export async function analyzeErrorsLineByLine(options: {
  rootDir: string;
  command?: string;
  errorOutput?: string;
  runChecks?: boolean;
}): Promise<ErrorAnalysisResult> {
  const rootDir = path.resolve(options.rootDir);
  if (options.command?.trim()) {
    validateSafeDiagnosticCommand(options.command.trim());
  }
  let rawOutput = options.errorOutput ?? "";
  let commandRan: string | undefined;
  let exitCode = 0;

  if (!rawOutput && options.runChecks !== false) {
    const pkgPath = path.join(rootDir, "package.json");
    if (fs.existsSync(pkgPath)) {
      const cmd = options.command?.trim() || "npx tsc --noEmit";
      const validated = validateSafeDiagnosticCommand(cmd);
      commandRan = validated.display;
      try {
        const { stdout, stderr } = await execFileAsync(validated.bin, validated.args, {
          cwd: rootDir,
          timeout: 45_000,
          maxBuffer: 4 * 1024 * 1024,
          env: mcpEnvironmentWithoutControlCredentials(process.env),
        });
        rawOutput = [stdout, stderr].filter(Boolean).join("\n");
        exitCode = 0;
      } catch (err: unknown) {
        const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
        exitCode = typeof e.code === "number" ? e.code : 1;
        rawOutput = [e.stdout, e.stderr, e.message].filter(Boolean).join("\n");
      }
    }
  }

  const locations: ErrorLocationSlice[] = [];
  const seenLoc = new Set<string>();
  const lines = rawOutput.split(/\r?\n/);
  // Match TS `path(line,col): error TSxxxx: msg`, JS/Node stack `(/path/file.ts:line:col)`, or generic `file.ts:line:col - error ...`
  const locPatterns = [
    /^([^\s(][^(]*?\.[a-zA-Z0-9]+)\((\d+),(\d+)\):\s*(error\s+[^:]+:\s*.*)$/i,
    /(?:at\s+[^\s(]+\s+\()?([A-Za-z0-9_./\\-]+\.[cm]?[jt]sx?|[^\s:()]+\.py):(\d+)(?::(\d+))?\)?\s*(.*)$/,
  ];

  for (const line of lines) {
    for (const rx of locPatterns) {
      const m = rx.exec(line.trim());
      if (!m) continue;
      const rawFile = m[1]!;
      const lineNum = Number(m[2]);
      const colNum = m[3] ? Number(m[3]) : undefined;
      const msg = (m[4] || line.trim()).trim();
      if (!Number.isFinite(lineNum) || lineNum <= 0) continue;

      const absPath = path.isAbsolute(rawFile) ? path.resolve(rawFile) : path.resolve(rootDir, rawFile);
      if (!absPath.startsWith(rootDir + path.sep) && absPath !== rootDir) continue;
      if (!fs.existsSync(absPath)) continue;

      const rel = path.relative(rootDir, absPath).replace(/\\/g, "/");
      const key = `${rel}:${lineNum}`;
      if (seenLoc.has(key)) break;
      seenLoc.add(key);

      const src = await fsp.readFile(absPath, "utf8").catch(() => "");
      const srcLines = src.split(/\r?\n/);
      const startIdx = Math.max(0, lineNum - 5);
      const endIdx = Math.min(srcLines.length, lineNum + 4);
      const contextLines: ErrorLocationSlice["contextLines"] = [];
      for (let i = startIdx; i < endIdx; i += 1) {
        contextLines.push({
          lineNumber: i + 1,
          text: srcLines[i] ?? "",
          isErrorLine: i + 1 === lineNum,
        });
      }

      const category =
        /TS\d+|type\s+'.*?'\s+is not assignable|cannot find name|property\s+'.*?'\s+does not exist/i.test(msg)
          ? "Type / Contract Mismatch"
          : /syntaxerror|unexpected token|unterminated/i.test(msg)
            ? "Syntax Error"
            : /cannot find module|enoent|module not found/i.test(msg)
              ? "Missing Import / Path Resolution"
              : /assertionerror|expected .* actual|failed/i.test(msg)
                ? "Failing Assertion / Logic Bug"
                : "Runtime / Execution Error";

      const fixGuidance =
        category === "Failing Assertion / Logic Bug"
          ? "Keep the failing test assertion intact; fix the production function under test and re-run."
          : category === "Type / Contract Mismatch"
            ? "Align shared interface/schema definitions before adjusting call sites."
            : category === "Missing Import / Path Resolution"
              ? "Verify file path, workspace export, and relative import extension."
              : "Inspect surrounding lines at the exact failure line and verify inputs/null guards.";

      locations.push({
        file: rel,
        line: lineNum,
        column: colNum,
        message: msg.slice(0, 260),
        rootCauseCategory: category,
        contextLines,
        fixGuidance,
      });
      break;
    }
    if (locations.length >= 25) break;
  }

  return {
    analyzedAt: new Date().toISOString(),
    rootDir,
    commandRan,
    exitCode,
    passed: exitCode === 0 && locations.length === 0,
    locations,
    rawExcerpt: rawOutput.slice(0, 4_000),
    nextSteps:
      locations.length > 0
        ? [
            "Inspect each flagged file around the highlighted line numbers.",
            "Write or preserve a failing test reproducing the exact error before patching production code.",
            "Apply minimal targeted edits and re-run typecheck + tests + review.",
          ]
        : ["No failing source locations detected. Proceed to 4-stage line-by-line review and verification."],
  };
}

/**
 * Generates or updates AI-Native SDLC chain artifacts:
 *   intent.md -> spec.md -> plan.md -> REVIEW.md
 */
export async function generateSdlcArtifact(options: {
  rootDir: string;
  kind: "intent" | "spec" | "plan" | "review";
  title: string;
  summary: string;
  affectedPaths?: string[];
  constraints?: string[];
  questions?: string[];
  author?: string;
  dryRun?: boolean;
}): Promise<{ fileName: string; filePath: string; content: string; written: boolean }> {
  const rootDir = path.resolve(options.rootDir);
  const stamp = new Date().toISOString().slice(0, 10);
  const author = options.author || "OpenCrew Team";
  const pathsList = (options.affectedPaths ?? []).length > 0 ? options.affectedPaths! : ["src/"];
  const constraints = (options.constraints ?? []).length > 0 ? options.constraints! : ["Preserve existing API compatibility and tests"];
  const questions = options.questions ?? [];

  let fileName = "intent.md";
  let content = "";

  if (options.kind === "intent") {
    fileName = "intent.md";
    content = [
      `# Intent: ${options.title}`,
      `Author: ${author}. Date: ${stamp}. Status: draft.`,
      "",
      "## Problem & Origin",
      options.summary,
      "",
      "## Proposed Outcome",
      `Deliver ${options.title} cleanly with automated test verification.`,
      "",
      "## Affected Users & Systems",
      ...pathsList.map((p) => `- \`${p}\``),
      "",
      "## Constraints",
      ...constraints.map((c) => `- ${c}`),
      "",
      "## Open Questions",
      ...(questions.length > 0 ? questions.map((q) => `- ${q}`) : ["- None blocking start of spec pass."]),
    ].join("\n");
  } else if (options.kind === "spec") {
    fileName = "spec.md";
    content = [
      `# Requirements & Design Spec: ${options.title}`,
      `Derived from \`intent.md\` (${stamp}) · Owner: ${author}`,
      "",
      "## Architecture & Integration Summary",
      options.summary,
      "",
      "## Policy & Security Compliance",
      ...constraints.map((c) => `- [Policy] ${c}`),
      "",
      "## Affected Modules",
      ...pathsList.map((p) => `- \`${p}\``),
      "",
      "## Flagged Areas of Concern",
      ...(questions.length > 0 ? questions.map((q) => `- ⚠️ ${q}`) : ["- Verify backward compatibility, auth guards, and zero regressions."]),
    ].join("\n");
  } else if (options.kind === "plan") {
    fileName = "plan.md";
    content = [
      `# Implementation Plan: ${options.title}`,
      `Date: ${stamp} · Ready for Plan Mode sign-off before editing code`,
      "",
      "## Files That Change",
      ...pathsList.map((p) => `- \`${p}\``),
      "",
      "## Order of Work",
      `1. Confirm \`intent.md\` / \`spec.md\` requirements: ${options.summary}`,
      "2. Add or verify reproduction test cases (never weaken tests during bug fixes).",
      "3. Implement minimal targeted code changes cleanly per module.",
      "4. Run verified line-by-line Code Review + typecheck + test suite (`/verify`).",
      "",
      "## Risks & Rollback",
      ...constraints.map((c) => `- ${c}`),
      "",
      "## Verification Proof",
      "- `npm run typecheck`, `npm test`, and `ship_review_line_by_line` pass with zero Important findings.",
    ].join("\n");
  } else {
    fileName = "REVIEW.md";
    content = [
      "# Review Instructions",
      "",
      "## Passes",
      "Run four passes and tag each finding with its pass:",
      "- Bugs: logic errors, null/bounds defects, race conditions, subtle regressions",
      "- Errors: type mismatches, syntax defects, unresolved merge conflict markers",
      "- Security: injection risks, path traversal, auth gaps, secret exposure",
      "- Compliance: change matches `intent.md`, `spec.md`, `plan.md`, and keeps test assertions intact",
      "",
      "## Severity Definitions",
      "- **Important**: would break production behavior, fail tests, leak data, or breach policy.",
      "- **Pre-existing**: defect already present outside changed diff lines.",
      "- **Nit**: minor readability or style refinement.",
      "",
      "## Cap the nits",
      "Report at most 5 nits per review; summarize the rest as a count.",
      "",
      "## Do not report",
      "Generated artifacts under `dist/`, `build/`, `node_modules/`, and anything CI already enforces.",
    ].join("\n");
  }

  const filePath = await resolveRealPathInsideRoot(rootDir, fileName, { allowMissingLeaf: true });
  if (!options.dryRun) {
    await fsp.mkdir(rootDir, { recursive: true });
    await fsp.writeFile(filePath, content, "utf8");
  }
  return { fileName, filePath, content, written: !options.dryRun };
}

/**
 * Local Code Ship readiness assessment:
 * Evaluates local review findings and protected paths under observe/enforce policy.
 * It does not update or authorize a remote pull request.
 */
export async function evaluateShipApproval(options: {
  rootDir: string;
  mode?: "observe" | "enforce";
  reviewLevel?: ReviewLevel;
  protectedPaths?: string[];
}): Promise<ShipApprovalResult> {
  const rootDir = path.resolve(options.rootDir);
  const mode = options.mode ?? "observe";
  const protectedPatterns = options.protectedPaths ?? [
    ".env",
    "package-lock.json",
    "migrations/",
    ".git/",
  ];

  const gitState = await getChangedLinesFromGit(rootDir);
  const review = await runVerifiedCodeReview({ rootDir, level: options.reviewLevel ?? "standard" });

  const protectedPathsTouched = gitState.changedFiles.filter((f) =>
    protectedPatterns.some((pat) => f.includes(pat) || path.basename(f).startsWith(pat)),
  );

  const reasons: string[] = [];
  if (review.counts.important > 0) {
    reasons.push(`${review.counts.important} Important finding(s) need verified local remediation before a human considers remote approval.`);
  }
  if (protectedPathsTouched.length > 0) {
    reasons.push(`Protected paths touched (${protectedPathsTouched.join(", ")}) — requires human code owner sign-off.`);
  }

  let decision: ShipApprovalResult["decision"] = "approved";
  if (review.counts.important > 0) {
    decision = mode === "enforce" ? "changes_requested" : "requires_human_signoff";
  } else if (protectedPathsTouched.length > 0) {
    decision = "requires_human_signoff";
  } else {
    reasons.push("No Important findings were produced by the local bounded scan; this is not proof of correctness or security.");
  }
  reasons.push("Local assessment only: no GitHub status/check, review comment, approval, push, or merge action was performed.");

  // Never generate a destructive reset command: the working tree may contain edits
  // that predate this assessment and the evaluator cannot safely identify their owner.
  const changeReviewGuidance =
    gitState.changedFiles.length > 0
      ? "Review only—not an undo command: inspect git status --short and git diff HEAD --; untracked files need separate review."
      : "No local changes found by git status --short.";
  const displayedDecision = decision === "approved" ? "local-ready" : decision;

  const stewardCommentMarkdown = [
    `## Local Code Ship Readiness Assessment (${mode.toUpperCase()})`,
    `- **Decision**: \`${displayedDecision}\``,
    `- **Review Level**: \`${review.level}\` (${review.counts.important} Important · ${review.counts.preExisting} Pre-existing · ${review.counts.nit} Nit)`,
    `- **Changed Files (${gitState.changedFiles.length})**: ${gitState.changedFiles.slice(0, 12).join(", ") || "clean working tree"}`,
    `- **Protected Paths**: ${protectedPathsTouched.length > 0 ? protectedPathsTouched.join(", ") : "none"}`,
    `- **Change review guidance**: \`${changeReviewGuidance}\``,
    "",
    ...reasons.map((r) => `- ${r}`),
  ].join("\n");

  return {
    evaluatedAt: new Date().toISOString(),
    rootDir,
    mode,
    scope: "local-only",
    remotePrUpdated: false,
    decision,
    changedFiles: gitState.changedFiles,
    protectedPathsTouched,
    reviewSummary: review.counts,
    reasons,
    changeReviewGuidance,
    stewardCommentMarkdown,
  };
}

/**
 * Audits workspace instruction files (AGENTS.md / REVIEW.md), layered rules (*.md) & MEMORY.md
 * (Layered Project Memory & Prompt Hygiene Audit).
 */
export async function auditMemoryAndRules(rootDir: string): Promise<MemoryRulesAuditResult> {
  const root = path.resolve(rootDir);
  const issues: MemoryAuditIssue[] = [];
  const filesChecked: MemoryRulesAuditResult["filesChecked"] = [];

  const checkDoc = async (relPath: string, opts: { maxLines: number; maxBytes: number; isRule?: boolean; isMemoryIndex?: boolean }) => {
    const full = path.join(root, relPath);
    if (!fs.existsSync(full)) return;
    const raw = await fsp.readFile(full, "utf8").catch(() => "");
    const lines = raw.split(/\r?\n/).length;
    const bytes = Buffer.byteLength(raw, "utf8");
    const overLimit = lines > opts.maxLines || bytes > opts.maxBytes;

    filesChecked.push({
      file: relPath,
      exists: true,
      lines,
      bytes,
      status: overLimit ? "over-limit" : lines > opts.maxLines * 0.85 ? "warning" : "ok",
    });

    if (lines > opts.maxLines) {
      issues.push({
        severity: opts.isMemoryIndex ? "error" : "warning",
        file: relPath,
        rule: "line-limit",
        detail: `${relPath} has ${lines} lines (target <= ${opts.maxLines} lines).`,
        recommendation: opts.isMemoryIndex
          ? "Keep MEMORY.md as a concise <=200-line index and move detailed notes into topic .md files."
          : "Move directory/file-specific instructions into `.opencrew/rules/*.md` with `paths:` frontmatter or on-demand Skills.",
      });
    }
    if (bytes > opts.maxBytes) {
      issues.push({
        severity: "error",
        file: relPath,
        rule: "byte-limit",
        detail: `${relPath} is ${bytes} bytes (limit ${opts.maxBytes} bytes); trailing instructions get truncated.`,
        recommendation: "Trim or split into topic files / path-scoped rules.",
      });
    }

    // Validate layered rules/*.md YAML frontmatter
    if (opts.isRule && raw.startsWith("---")) {
      const endFence = raw.indexOf("\n---", 3);
      if (endFence === -1) {
        issues.push({
          severity: "error",
          file: relPath,
          rule: "rule-frontmatter",
          detail: "Malformed YAML frontmatter (missing closing `---`). The runtime loads the rule unconditionally.",
          recommendation: "Add closing `---` after `paths:` frontmatter.",
        });
      } else {
        const fm = raw.slice(3, endFence);
        if (/paths\s*:/.test(fm)) {
          // Check unquoted or unclosed '[' inside `paths:` globs (Next.js `[id]`, literal `[2024]`, or YAML flow `[` syntax trap)
          for (const line of fm.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("-")) continue;
            const val = trimmed.slice(1).trim();
            const isQuoted =
              (val.startsWith("'") && val.endsWith("'")) ||
              (val.startsWith('"') && val.endsWith('"'));
            if (/\[[^\]]*$/.test(val) || (!isQuoted && val.includes("["))) {
              issues.push({
                severity: "warning",
                file: relPath,
                rule: "rule-glob-bracket",
                detail: `Glob pattern "${trimmed}" uses unquoted or unclosed '['; quote paths containing literal brackets (e.g. '${val.replace(/'/g, "")}').`,
                recommendation: "Wrap bracketed path globs in quotes or balance/escape literal '[' characters.",
              });
            }
          }
        }
      }
    }
  };

  await checkDoc("AGENTS.md", { maxLines: 200, maxBytes: 40_000 });
  await checkDoc("GEMINI.md", { maxLines: 200, maxBytes: 40_000 });
  await checkDoc("CLAUDE.md", { maxLines: 200, maxBytes: 40_000 });
  await checkDoc("REVIEW.md", { maxLines: 200, maxBytes: 40_000 });
  await checkDoc(".opencrew/memory/MEMORY.md", { maxLines: 200, maxBytes: 25 * 1024, isMemoryIndex: true });

  for (const relRulesBase of [path.join(root, ".opencrew", "rules"), path.join(root, ".claude", "rules")]) {
    if (!fs.existsSync(relRulesBase)) continue;
    const queue = [relRulesBase];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const entries = await fsp.readdir(cur, { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        const full = path.join(cur, e.name);
        if (e.isDirectory()) queue.push(full);
        else if (e.isFile() && e.name.endsWith(".md")) {
          const rel = path.relative(root, full).replace(/\\/g, "/");
          await checkDoc(rel, { maxLines: 180, maxBytes: 40_000, isRule: true });
        }
      }
    }
  }

  return {
    auditedAt: new Date().toISOString(),
    rootDir: root,
    filesChecked,
    issues,
    passed: issues.every((i) => i.severity !== "error"),
  };
}

/**
 * Parallel Worktree Isolation Planner (Stage 3 Build):
 * Groups overlapping-file tasks into sequential lanes and disjoint tasks into isolated git worktrees.
 */
export function planParallelWorktrees(
  tasks: { id: string; title: string; files: string[] }[],
): {
  worktreeLanes: {
    worktreeName: string;
    branchName: string;
    tasks: { id: string; title: string; files: string[] }[];
  }[];
  collisionsPrevented: number;
} {
  const lanes: {
    worktreeName: string;
    branchName: string;
    fileSet: Set<string>;
    tasks: { id: string; title: string; files: string[] }[];
  }[] = [];
  let collisionsPrevented = 0;

  for (const task of tasks) {
    const normalizedFiles = task.files.map((f) => f.replace(/^\.?\//, "").toLowerCase()).filter(Boolean);
    const conflictingLane = lanes.find((l) => normalizedFiles.some((f) => l.fileSet.has(f)));
    if (conflictingLane) {
      conflictingLane.tasks.push(task);
      for (const f of normalizedFiles) conflictingLane.fileSet.add(f);
      collisionsPrevented += 1;
    } else {
      const slug = task.id.replace(/[^a-zA-Z0-9_-]/g, "-").toLowerCase().slice(0, 24) || `lane-${lanes.length + 1}`;
      lanes.push({
        worktreeName: slug,
        branchName: `worktree-${slug}`,
        fileSet: new Set(normalizedFiles),
        tasks: [task],
      });
    }
  }

  return {
    worktreeLanes: lanes.map(({ worktreeName, branchName, tasks: laneTasks }) => ({
      worktreeName,
      branchName,
      tasks: laneTasks,
    })),
    collisionsPrevented,
  };
}
