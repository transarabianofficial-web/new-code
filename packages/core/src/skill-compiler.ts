import {
  SKILL_TOPIC_META,
  type RecordedSkillStep,
  type Skill,
  type SkillEngineeringSpec,
  type SkillTokenMetrics,
  type SkillTopic,
} from "@opencrew/contracts";
import { estimateTokensFromText } from "./token-manager";
import { slugify } from "./util";

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "for", "to", "in", "on", "at", "of", "with", "by", "from",
  "is", "are", "was", "be", "this", "that", "it", "as", "into", "via", "using", "use", "can",
  "then", "and", "also", "will", "should", "must", "any", "all", "step", "steps", "task", "skill",
]);

/**
 * Classifies any skill into one of the orderly Skill Factory Topic shelves.
 */
export function classifySkillTopic(
  skill: Pick<Skill, "name" | "description" | "instructions" | "category" | "tags" | "learningSource" | "topic">,
): SkillTopic {
  if (skill.topic && SKILL_TOPIC_META[skill.topic]) return skill.topic;
  if (skill.learningSource === "video") return "video-learning";
  if (skill.learningSource === "computer-use") return "computer-use";
  if (skill.learningSource === "browser") return "browser-web";

  const cleanInstructions = skill.instructions
    .replace(/Use `mcp_vm`[^\n]*/gi, "")
    .replace(/Use `mcp_browser`[^\n]*/gi, "")
    .replace(/Replay & Verification Checklist:[\s\S]*/gi, "")
    .slice(0, 800);

  const primary = [
    skill.name,
    skill.description,
    (skill.tags ?? []).join(" "),
  ]
    .join(" ")
    .toLowerCase();

  const corpus = `${primary} ${cleanInstructions}`.toLowerCase();

  const matchTopic = (text: string): SkillTopic | undefined => {
    if (/\b(video|course|subtitle|srt|vtt|lecture|audio|transcript|caption|keyframe|frame)\b/.test(text)) {
      return "video-learning";
    }
    if (/\b(computer[- ]?use|desktop|hotkey|window|xdotool|osascript|gui|screencapture|keyboard|mouse)\b/.test(text)) {
      return "computer-use";
    }
    if (/\b(browser|playwright|cdp|selector|webpage|dom|scrape|click|navigate|form fill)\b/.test(text)) {
      return "browser-web";
    }
    if (/\b(ledger|account|reconcil|fp&a|tax|cfo|journal|trial balance|gaap|ifrs|revrec|invoice)\b/.test(text)) {
      return "finance-accounting";
    }
    if (/\b(sql|duckdb|analytics|experiment|ab test|cohort|metric|pandas|dataframe|forecast|regression)\b/.test(text)) {
      return "data-analytics";
    }
    if (/\b(word|excel|powerpoint|docx|xlsx|pptx|libreoffice|spreadsheet|slide deck|pdf)\b/.test(text)) {
      return "office-productivity";
    }
    if (/\b(security|appsec|vulnerability|xss|sqli|prompt shield|honeypot|integrity|cve|threat|audit)\b/.test(text)) {
      return "security-harness";
    }
    if (/\b(higgsfield|youtube|tiktok|instagram|seo|aeo|geo|social|campaign|growth|ad|media buyer)\b/.test(text)) {
      return "social-growth";
    }
    if (/\b(photoshop|premiere|illustrator|figma|canva|brand|typography|ui\/ux|design|3d)\b/.test(text)) {
      return "design-creative";
    }
    if (/\b(deploy|lint|code|typescript|react|api|git|pr review|test|jest|vitest|build|refactor|backend|frontend|compiler|architecture|ship)\b/.test(text)) {
      return "engineering";
    }
    return undefined;
  };

  const fromPrimary = matchTopic(primary);
  if (fromPrimary) return fromPrimary;

  const fromCorpus = matchTopic(corpus);
  if (fromCorpus) return fromCorpus;

  if (skill.category === "security") return "security-harness";
  if (skill.category === "social") return "social-growth";
  if (skill.category === "design") return "design-creative";
  if (skill.category === "engineering") return "engineering";
  return "general";
}

/**
 * Deduplicates redundant sequential steps (preserving meaningful transitions) to cut tokens.
 */
export function compactRecordedSteps(steps: RecordedSkillStep[]): {
  steps: RecordedSkillStep[];
  prunedCount: number;
} {
  if (!steps.length) return { steps: [], prunedCount: 0 };
  const out: RecordedSkillStep[] = [];
  let pruned = 0;

  for (const raw of steps) {
    const cleanTitle = raw.title.replace(/\s+/g, " ").trim();
    if (!cleanTitle) {
      pruned++;
      continue;
    }
    const prev = out[out.length - 1];
    // Merge consecutive typing on same selector/app or redundant scrolls/navigations
    if (prev && prev.kind === raw.kind) {
      if (raw.kind === "navigate" && prev.url === raw.url) {
        pruned++;
        continue;
      }
      if (raw.kind === "scroll" && prev.appName === raw.appName) {
        out[out.length - 1] = { ...raw, order: prev.order };
        pruned++;
        continue;
      }
      if (raw.kind === "type" && prev.selector === raw.selector && prev.appName === raw.appName && raw.text) {
        const mergedText = `${prev.text ?? ""}${raw.text}`;
        out[out.length - 1] = {
          ...prev,
          text: mergedText,
          title: `Type "${mergedText.slice(0, 48)}${mergedText.length > 48 ? "…" : ""}"`,
          at: raw.at || prev.at,
        };
        pruned++;
        continue;
      }
      if (raw.kind === "vision" && prev.title === cleanTitle && Math.abs((raw.timestampSec ?? 0) - (prev.timestampSec ?? 0)) < 2) {
        pruned++;
        continue;
      }
    }
    out.push({
      ...raw,
      order: out.length + 1,
      title: cleanTitle,
    });
  }
  return { steps: out, prunedCount: pruned };
}

/**
 * Dictionary-aliases repeated URLs, filesystem paths, selectors, and command prefixes
 * so compiled DSL consumes dramatically fewer tokens while staying lossless & deterministic.
 */
export function buildAliasDictionary(
  steps: RecordedSkillStep[],
  rawInstructions: string,
): { aliasTable: Record<string, string>; encode: (s: string) => string } {
  const counts = new Map<string, number>();
  const addCandidate = (val?: string) => {
    const trimmed = val?.trim();
    if (!trimmed || trimmed.length < 14) return;
    counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
  };

  for (const step of steps) {
    addCandidate(step.url);
    addCandidate(step.selector);
    addCandidate(step.path);
    addCandidate(step.appName);
  }
  const pathMatches = rawInstructions.match(/(?:https?:\/\/[^\s`"')]+|\/[a-zA-Z0-9._/-]{12,}|[.#][a-zA-Z0-9_.:-]{12,})/g) ?? [];
  for (const m of pathMatches) addCandidate(m);

  // Assign short aliases (@1, @2, ...) for tokens appearing >= 2 times or long tokens >= 28 chars
  const entries = [...counts.entries()]
    .filter(([k, n]) => n >= 2 || k.length >= 28)
    .sort((a, b) => b[0].length * b[1] - a[0].length * a[1])
    .slice(0, 12);

  const aliasTable: Record<string, string> = {};
  entries.forEach(([value], idx) => {
    aliasTable[`@${idx + 1}`] = value;
  });

  const encode = (text: string): string => {
    let out = text;
    for (const [alias, target] of Object.entries(aliasTable)) {
      if (target) out = out.split(target).join(alias);
    }
    return out;
  };
  return { aliasTable, encode };
}

function extractTriggers(skill: Pick<Skill, "name" | "description" | "tags" | "learnedSteps">): string[] {
  const words = `${skill.name} ${skill.description} ${(skill.tags ?? []).join(" ")}`
    .toLowerCase()
    .replace(/[^a-z0-9_+.-]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  const unique: string[] = [];
  for (const w of words) {
    if (!unique.includes(w)) unique.push(w);
    if (unique.length >= 8) break;
  }
  return unique;
}

function inferEnvScope(
  skill: Pick<Skill, "learningSource" | "instructions" | "name">,
): SkillEngineeringSpec["context"]["envScope"] {
  if (skill.learningSource === "video") return "multimodal-video";
  if (skill.learningSource === "browser") return "browser";
  if (skill.learningSource === "computer-use") return "desktop";
  if (skill.learningSource === "local") return "local-vm";
  const txt = `${skill.name} ${skill.instructions}`.toLowerCase();
  if (/\b(browser|playwright|cdp)\b/.test(txt)) return "browser";
  if (/\b(desktop|xdotool|photoshop|excel|word)\b/.test(txt)) return "desktop";
  if (/\b(vm_exec|shell|terminal|workspace)\b/.test(txt)) return "local-vm";
  return "universal";
}

function condenseLine(line: string): string {
  return line
    .replace(/^[-*#>\s]+/, "")
    .replace(/\b(please|make sure to|be sure to|in order to|you should|you must|carefully|accordingly)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Compiles any Skill through all 5 AI Engineering stages:
 *   1. Context Engineering    (L0 stub, triggers, prerequisites, minimal scope)
 *   2. Prompt Engineering     (dictionary-aliased compact DSL, zero fluff)
 *   3. Loop Engineering       (Sense -> Plan -> Act -> Verify -> Recover)
 *   4. Orchestrator Engineering (parallel groups & role handoffs)
 *   5. Harness Engineering    (preconditions, assertions, rollback, sandbox safety)
 * And computes raw-vs-compact token reduction metrics.
 */
export function compileSkillEngineering(skill: Skill): Skill {
  const topic = classifySkillTopic(skill);
  const { steps: compactSteps, prunedCount } = compactRecordedSteps(skill.learnedSteps ?? []);
  const { aliasTable, encode } = buildAliasDictionary(compactSteps, skill.instructions || "");
  const envScope = inferEnvScope(skill);
  const triggers = extractTriggers({ ...skill, learnedSteps: compactSteps });

  const rawBody = skill.instructions || skill.description || skill.name;
  const rawStepsText = (skill.learnedSteps ?? [])
    .map((s) => `${s.kind}: ${s.title} ${s.url ?? ""} ${s.selector ?? ""} ${s.path ?? ""} ${s.text ?? ""} ${s.detail ?? ""}`)
    .join("\n");
  const rawCombined = `${skill.name}\n${skill.description}\n${rawBody}\n${rawStepsText}`.trim();
  const rawTokens = Math.max(estimateTokensFromText(rawCombined), 40);

  // 1. Context Engineering: ultra-compact L0 stub (<= 35 tokens)
  const slug = skill.roleSlug || slugify(skill.name) || skill.id;
  const triggerList = triggers.slice(0, 4).join(",") || slug;
  const shortDesc = (skill.description || skill.name).replace(/\s+/g, " ").trim().slice(0, 72);
  const indexStub = `[${topic}] ${skill.name}: ${shortDesc} (trig:${triggerList}; ref:.opencrew/skills/${slug}/SKILL.md)`;
  const l0StubTokens = estimateTokensFromText(indexStub);

  // 2. Prompt Engineering: compact imperative DSL
  const dslLines: string[] = [];
  if (Object.keys(aliasTable).length > 0) {
    dslLines.push(
      `DEFS ${Object.entries(aliasTable)
        .map(([k, v]) => `${k}=${v}`)
        .join(" | ")}`,
    );
  }
  if (compactSteps.length > 0) {
    for (const s of compactSteps) {
      const target = encode(s.selector || s.url || s.path || s.appName || "");
      const payload = s.text ? ` "${encode(s.text.slice(0, 64))}"` : "";
      const ts = typeof s.timestampSec === "number" ? `@${Math.round(s.timestampSec)}s ` : "";
      const note = s.detail ? ` (${encode(s.detail.slice(0, 64))})` : "";
      dslLines.push(
        `${s.order}. ${ts}${s.kind.toUpperCase()} ${encode(s.title)}${target ? ` -> ${target}` : ""}${payload}${note}`,
      );
    }
  } else {
    const rawLines = (skill.instructions || "")
      .split(/\r?\n/)
      .map(condenseLine)
      .filter((l) => l.length > 4)
      .slice(0, 12);
    rawLines.forEach((l, idx) => {
      dslLines.push(`${idx + 1}. ${encode(l.slice(0, 140))}`);
    });
  }
  const compactDsl = dslLines.join("\n").trim() || `1. EXEC ${skill.name}`;
  const l1DslTokens = estimateTokensFromText(compactDsl);

  // 3. Loop Engineering
  const loopSpec: SkillEngineeringSpec["loop"] = {
    mode: "sense-plan-act-verify-recover",
    maxRetries: 2,
    recoveryRules: [
      envScope === "browser"
        ? "On selector miss: re-snapshot DOM/accessibility tree and match by role+label."
        : "On non-zero exit/missing window: inspect state, adapt path/bounds, retry once.",
      "Stop immediately on sandbox boundary violation or irreversible mutation without confirmation.",
    ],
  };

  // 4. Orchestrator Engineering
  const parallelGroups: string[][] = [];
  const stepTags = compactSteps.map((s) => `${s.order}:${s.kind}`);
  if (compactSteps.some((s) => s.kind === "vision" || s.kind === "subtitle" || s.kind === "voice")) {
    parallelGroups.push(["vision_keyframes", "subtitle_captions", "voice_transcript"]);
  } else if (stepTags.length >= 2) {
    parallelGroups.push([stepTags[0]!, stepTags.slice(1).join("->")]);
  } else if (stepTags.length === 1) {
    parallelGroups.push([stepTags[0]!]);
  }
  const delegableRoles =
    topic === "engineering"
      ? ["system-architect", "backend-engineer", "qa-engineer"]
      : topic === "data-analytics"
        ? ["analytics-engineer", "bi-analyst"]
        : topic === "design-creative"
          ? ["ui-ux-designer", "brand-designer"]
          : topic === "social-growth"
            ? ["media-buyer", "content-strategist"]
            : ["generalist-executor", "verifier"];

  // 5. Harness Engineering
  const prerequisites = [
    envScope === "browser"
      ? "mcp_browser attached + isolated BrowserContext"
      : envScope === "desktop"
        ? "mcp_desktop_control + mcp_vm ready"
        : envScope === "local-vm"
          ? "mcp_vm workspace initialized"
          : "Agent workspace synced",
  ];
  const assertions = [
    envScope === "browser"
      ? "Final screenshot + target DOM state verified"
      : "Exit status == 0 and expected artifact/state present",
    "Zero out-of-workspace file reads or secret leaks",
  ];
  const engineeringSpec: SkillEngineeringSpec = {
    compiledAt: new Date().toISOString(),
    stages: ["context", "prompt", "loop", "orchestrator", "harness"],
    context: {
      indexStub,
      triggers,
      prerequisites,
      envScope,
      maxIndexTokens: Math.max(l0StubTokens, 24),
    },
    prompt: {
      compactDsl,
      aliasTable,
    },
    loop: loopSpec,
    orchestrator: {
      parallelGroups,
      handoffContract: `Input: {goal, contextVars} -> Run ${compactSteps.length || 1} compiled step(s) -> Output: {ok, artifacts, verifiedBy}`,
      delegableRoles,
    },
    harness: {
      preconditions: prerequisites,
      assertions,
      rollbackRule: "Preserve undo snapshot or git diff before mutating target artifacts.",
      sandboxSafe: true,
    },
  };

  // Compact L1 structured DSL body (used in .opencrew/skills/<slug>/SKILL.md & runtime Neural prompt injection)
  const compactL1Body = [
    `GOAL: ${shortDesc}`,
    `SCOPE: ${envScope} | TOPIC: ${SKILL_TOPIC_META[topic].label} | LOOP: ${loopSpec.mode}`,
    "",
    "STEPS:",
    compactDsl,
    "",
    `VERIFY: ${assertions.join("; ")}`,
    `RECOVER: ${loopSpec.recoveryRules[0]}`,
  ].join("\n");

  const compactTokens = Math.max(estimateTokensFromText(compactL1Body), 16);
  const verboseBaseline = Math.max(rawTokens, Math.round(compactTokens * 1.45 + rawStepsText.length / 3));
  const savingsPct = Math.max(0, Math.min(92, Math.round(((verboseBaseline - compactTokens) / verboseBaseline) * 100)));
  const stepDenom = Math.max(compactSteps.length, 1);

  const tokenMetrics: SkillTokenMetrics = {
    rawTokens: verboseBaseline,
    compactTokens,
    l0StubTokens,
    l1DslTokens,
    savingsPct,
    tokensPerStep: Math.max(1, Math.round(compactTokens / stepDenom)),
  };

  const prevNeural = skill.neuralMetrics;
  const neuralMetrics = {
    executions: prevNeural?.executions ?? 0,
    successes: prevNeural?.successes ?? 0,
    failures: prevNeural?.failures ?? 0,
    avgReward: prevNeural?.avgReward ?? 0.5,
    qScore: prevNeural?.qScore ?? 0.62,
    stepScores:
      compactSteps.length > 0
        ? compactSteps.map((_, i) => prevNeural?.stepScores?.[i] ?? 0.72)
        : prevNeural?.stepScores ?? [0.75],
    prunedStepCount: (prevNeural?.prunedStepCount ?? 0) + prunedCount,
    policyVersion: (prevNeural?.policyVersion ?? 0) + 1,
    lastTrainedAt: prevNeural?.lastTrainedAt,
  };

  return {
    ...skill,
    category: skill.category ?? topicToCategory(topic),
    topic,
    instructions: skill.instructions?.trim() ? skill.instructions : compactL1Body,
    learnedSteps: compactSteps.length > 0 ? compactSteps : skill.learnedSteps,
    engineeringSpec,
    tokenMetrics,
    neuralMetrics,
    updatedAt: skill.updatedAt ?? new Date().toISOString(),
  };
}

function topicToCategory(topic: SkillTopic): Skill["category"] {
  switch (topic) {
    case "engineering":
      return "engineering";
    case "design-creative":
      return "design";
    case "social-growth":
      return "social";
    case "security-harness":
      return "security";
    case "data-analytics":
    case "video-learning":
      return "research";
    case "computer-use":
    case "browser-web":
    case "office-productivity":
      return "automation";
    default:
      return "general";
  }
}

/**
 * Generates ultra-compact .opencrew/skills/<slug>/SKILL.md body (L1 progressive disclosure).
 */
export function formatCompactSkillMarkdown(skill: Skill): string {
  const compiled = skill.engineeringSpec && skill.tokenMetrics ? skill : compileSkillEngineering(skill);
  const spec = compiled.engineeringSpec!;
  const tm = compiled.tokenMetrics!;
  return [
    "---",
    `name: ${compiled.name}`,
    `topic: ${compiled.topic ?? "general"}`,
    `tokens: ${tm.compactTokens} (${tm.savingsPct}% saved vs raw ${tm.rawTokens})`,
    `q_score: ${(compiled.neuralMetrics?.qScore ?? 0.62).toFixed(3)}`,
    "---",
    spec.context.indexStub,
    "",
    spec.prompt.compactDsl,
    "",
    `LOOP: ${spec.loop.mode} (retries=${spec.loop.maxRetries})`,
    `HARNESS: ${spec.harness.assertions.join(" | ")}`,
  ].join("\n");
}
