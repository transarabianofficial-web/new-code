import type { Skill } from "@opencrew/contracts";

/**
 * OpenCrew-native, provider-neutral skills informed by practical workflows in
 * https://github.com/anthropics/claude-cookbooks (reviewed at
 * 6456e20168a6041444f863c702f8b742497b27a1). The prompts are rewritten for
 * OpenCrew; cookbook notebooks, API calls, sample benchmarks, and executable
 * scripts are not bundled or assumed to be available.
 */
const targets: Skill["targets"] = ["agents", "claude", "gemini"];
const cookbookTag = "claude-cookbooks";

function cookbookSkill(input: Omit<Skill, "builtin" | "targets">): Skill {
  return {
    ...input,
    targets: [...targets],
    builtin: true,
    tags: [...new Set([...(input.tags ?? []), cookbookTag])],
  };
}

export const CLAUDE_COOKBOOK_SKILLS: Skill[] = [
  cookbookSkill({
    id: "skill_financial_statement_analysis",
    name: "Financial Statement Analysis",
    description: "Reconcile financial statements, calculate ratios, explain trends, and disclose data limitations without inventing benchmarks.",
    category: "research",
    tags: ["finance", "financial-statements", "ratios", "analysis", "accounting"],
    instructions: `Use when the task is to analyze an income statement, balance sheet, cash-flow statement, or financial KPI dataset.

1. Establish entity, reporting period, currency, units, accounting basis, and whether figures are audited, restated, or estimates. Inspect source rows/cells and preserve their provenance.
2. Check statement integrity before interpretation: balance-sheet equation, cash-flow roll-forward where possible, sign conventions, missing periods, duplicate rows, and unit mismatches. Do not silently replace missing or zero-denominator values with zero; mark a ratio N/A and explain why.
3. Calculate only requested or decision-relevant measures. Show each formula, inputs, and period. Use average balance-sheet values for period-flow ratios when the necessary opening and closing data exist; otherwise disclose the limitation.
4. Separate observed facts, calculated results, and interpretation. Compare periods and peers only when comparable source data is available. Do not present generic thresholds as authoritative industry benchmarks.
5. Tie notable conclusions to specific source figures, flag anomalies and sensitivities, and provide a concise reconciliation/check list. Treat the work as analysis, not personalized investment, tax, or legal advice.`,
  }),
  cookbookSkill({
    id: "skill_financial_modeling",
    name: "Financial Modeling & Scenario Analysis",
    description: "Build auditable financial projections, DCF valuations, sensitivities, and scenarios with traceable assumptions and validation checks.",
    category: "research",
    tags: ["finance", "financial-model", "dcf", "valuation", "sensitivity", "forecasting"],
    instructions: `Use for forecast models, discounted cash flow work, valuation sensitivities, scenario planning, and financial risk analysis.

1. Confirm the decision being supported, forecast horizon, reporting currency, source periods, model granularity, and intended audience. Separate historical actuals from assumptions and projections.
2. Create an explicit assumptions register with source, owner, unit, date, and rationale. Never invent a market input such as WACC, growth, tax, or terminal value; request it, use a clearly labeled cited source, or show a range.
3. Build a transparent base case first. Keep inputs, calculations, and outputs distinct; use formulas for derived values and preserve an auditable trail. For DCF, disclose free-cash-flow definitions, discounting convention, terminal-value method, and enterprise-to-equity bridge.
4. Add sensitivities or scenarios only for material uncertain drivers. State scenario definitions and probability assumptions. Use Monte Carlo only when distributions and dependencies are justified; do not imply simulated precision from arbitrary assumptions.
5. Validate signs, units, roll-forwards, balance checks, formula errors, base-case reconciliation, and sensitivity direction. If a spreadsheet engine cannot recalculate the file, say so and do not claim model verification.
6. Summarize key value drivers, break-even points, downside cases, assumptions, and limitations. This is decision support, not a guarantee of returns or personalized financial advice.`,
  }),
  cookbookSkill({
    id: "skill_brand_guidelines_application",
    name: "Brand Guidelines Application",
    description: "Turn user-provided brand rules into consistent document and interface styling without inventing official identity details.",
    category: "design",
    tags: ["brand", "brand-guidelines", "visual-identity", "documents", "design-system"],
    instructions: `Use when applying an organization's existing brand guide to documents, presentations, spreadsheets, web pages, or campaign assets.

1. Locate and read the user's supplied brand guide, templates, logos, and approved copy. Treat those materials as the source of truth; never apply sample-company colors, logos, taglines, or policies from another skill or repository.
2. Extract only supported rules: color values and usage, typography and fallbacks, logo placement/clear space, voice, imagery, accessibility, and format-specific layout. If a required rule is absent or contradictory, ask or mark the proposed choice as unapproved.
3. Create a concise reusable token/rules summary before applying the guide. Keep the message and factual content intact unless the user requests copy editing.
4. Apply the rules consistently using available fonts, assets, and tools. Respect licensing and do not redraw or distort a supplied logo.
5. Verify contrast, legibility, alignment, image crops, and format-specific output. Report any rule that could not be implemented or any missing asset.`,
  }),
  cookbookSkill({
    id: "skill_grounded_retrieval",
    name: "Grounded Retrieval & RAG",
    description: "Answer corpus-based questions with measured retrieval, source-grounded synthesis, and explicit handling of missing evidence.",
    category: "research",
    tags: ["rag", "retrieval", "citations", "knowledge-base", "grounded-answers"],
    instructions: `Use when answering from a collection of files, records, web pages, or other bounded knowledge sources.

1. Define the question, allowed corpus, freshness needs, and citation format. Inspect available metadata and access rules before retrieving; do not broaden the source set without permission.
2. Search with both the user's terms and likely synonyms. Use metadata filters and lexical/vector or hybrid retrieval only when those tools actually exist. Keep source identifiers, URLs, page/section, and dates attached to each result.
3. Retrieve enough context to cover the question, then rerank or open source passages when a decision depends on exact details. Do not treat a vector score or generated summary as proof.
4. Synthesize only claims supported by retrieved evidence. Cite the specific source location for each material claim, distinguish conflicting or stale evidence, and say when the corpus does not answer the question.
5. For a reusable RAG system, evaluate a small representative query set: retrieval recall/precision or reciprocal rank, answer correctness, citation support, and latency/cost. Establish a baseline before changing chunking, embeddings, hybrid search, or reranking; measure each change rather than assuming it helps.`,
  }),
  cookbookSkill({
    id: "skill_agent_evaluation_optimization",
    name: "Agent Evaluation & Optimization",
    description: "Measure agent quality, reliability, cost, and latency on representative tasks before changing prompts, models, tools, or orchestration.",
    category: "engineering",
    tags: ["agent-evaluation", "evals", "cost", "latency", "benchmarking"],
    instructions: `Use when comparing agent prompts, models, tools, workflows, or performance/cost trade-offs.

1. Define the user-facing success criteria first. Build a representative set containing routine, difficult, edge, and failure cases; avoid tuning to a single demonstration.
2. Capture a baseline with the same inputs and environment. Track task success and critical-error rate alongside latency, retries/tool calls, token or monetary cost, and any human-review burden.
3. Choose grading that matches the task: deterministic checks for schemas, calculations, tests, or exact requirements; blinded human review for subjective quality; model-assisted grading only with a rubric and spot-checked examples. Treat grader output as evidence, not truth.
4. Change one major factor at a time (prompt, model, tool set, context, or parallelism). Re-run the full set, inspect regressions and subgroup failures, and compare quality-cost-latency together. Do not trade away required safety or accuracy for speed.
5. Report sample size, scoring method, variance/uncertainty, and known blind spots. Keep the winning configuration and test cases reproducible; do not claim statistical significance without an appropriate analysis.`,
  }),
  cookbookSkill({
    id: "skill_structured_data_extraction",
    name: "Structured Data Extraction",
    description: "Extract entities, classifications, and records into validated schemas while preserving evidence and uncertainty.",
    category: "automation",
    tags: ["structured-data", "json", "extraction", "classification", "schema-validation"],
    instructions: `Use when converting unstructured text or documents into JSON, tables, entities, classifications, or other machine-readable records.

1. Define the output schema before extraction, including required fields, types, allowed values, normalization rules, and how missing, ambiguous, or not-applicable values are represented.
2. Extract only facts supported by the source. Keep a source span, page, row, or quote for important values when traceability matters; do not infer absent fields to make a complete-looking record.
3. Return exactly the requested structure. Use constrained structured-output features only when the selected provider supports them; otherwise parse defensively and validate against the schema in application code.
4. On validation failure, repair only the invalid structure or request a targeted retry. Do not silently coerce invalid dates, units, enums, or identifiers. Preserve the original value when normalization is uncertain.
5. Test representative normal, missing-field, malformed, conflicting, and long-input cases. Report confidence and unresolved fields separately from the data itself.`,
  }),
  cookbookSkill({
    id: "skill_visual_evidence_analysis",
    name: "Visual Evidence & Chart Analysis",
    description: "Inspect screenshots, charts, scanned pages, and slide visuals methodically while separating visible evidence from inference.",
    category: "research",
    tags: ["vision", "charts", "images", "documents", "visual-analysis"],
    instructions: `Use when an image, chart, screenshot, scanned page, or slide is a primary source of information.

1. Clarify the question and inspect the full image first. Check orientation, resolution, cropping, labels, units, legend, time range, and any visible source notes.
2. For dense or small details, zoom/crop the relevant region if an available local tool supports it. Keep the crop tied to the original page or image so context is not lost.
3. Describe what is visibly present before interpreting it. Read axes and scales carefully; distinguish observed labels/values from estimates, inferred trends, and uncertain OCR. Never invent an exact value from an unreadable mark.
4. Cross-check chart claims against associated tables or source text when available. For comparisons, name the series, unit, baseline, and time period; note truncated axes, missing data, or misleading encodings.
5. Cite the page, figure, or region and state any uncertainty. Avoid uploading private visuals to remote services unless the user has authorized that processing.`,
  }),
];
