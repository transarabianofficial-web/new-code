import type { Skill } from "@opencrew/contracts";

/**
 * OpenCrew-native skill templates informed by selected public examples from
 * https://github.com/anthropics/skills (reviewed at c82f95bc9d46711013adb11f692bcd915f559ce0).
 * These prompts are rewritten for OpenCrew's tools and safety model; upstream scripts,
 * fonts, brand assets, and Claude-only instructions are intentionally not bundled.
 */
const targets: Skill["targets"] = ["agents", "claude", "gemini"];
const originTag = "anthropic-skills";

function template(input: Omit<Skill, "builtin" | "targets">): Skill {
  return {
    ...input,
    targets: [...targets],
    builtin: true,
    tags: [...new Set([...(input.tags ?? []), originTag])],
  };
}

export const ANTHROPIC_INSPIRED_SKILLS: Skill[] = [
  template({
    id: "skill_webapp_testing",
    name: "Web Application Testing",
    description: "Verify web-app workflows, UI states, and regressions with the project's available test and browser tools.",
    category: "engineering",
    tags: ["webapp", "testing", "browser", "qa", "regression"],
    instructions: `Use this skill when a web application or browser workflow is the primary thing being verified.

1. Inspect the repository's test scripts, existing conventions, and current server state before choosing tools. Reuse a running app; do not start a second server unnecessarily.
2. Prefer the project's existing test runner and fixtures. When available, use OpenCrew's Virtual Browser to inspect real rendered states, interact through stable labels/selectors, and review console/network errors. Do not assume Playwright or any unlisted dependency is installed.
3. Turn the request into a short checklist of user-visible behaviors. Cover the main success path, one meaningful validation/error path, and the edge case most likely to regress.
4. Keep tests isolated from real accounts and external side effects. Use test data, avoid destructive production actions, and restore state when possible.
5. Check responsive layout and keyboard behavior when they matter to the change. Capture focused evidence (test output, screenshot, or observed state) rather than relying on source inspection alone.
6. Run the narrowest relevant test first, then broader checks when practical. Report the exact checks run and any limitation; never claim a browser or test passed if it did not.`,
  }),
  template({
    id: "skill_document_coauthoring",
    name: "Document Co-Authoring",
    description: "Collaboratively plan, draft, refine, and reader-test proposals, specifications, decision records, and other substantial documents.",
    category: "general",
    tags: ["writing", "docs", "proposal", "specification", "editing"],
    instructions: `Use for substantial documents such as proposals, product requirements, RFCs, design docs, and decision records.

1. Establish the audience, purpose, intended decision or action, source facts, constraints, and desired length. Ask only for missing details that materially change the document; otherwise state reasonable assumptions and proceed.
2. Create a concise outline that matches the document type. Keep background, evidence, recommendation, alternatives, risks, and next steps distinct where relevant.
3. Draft in the user's requested voice and format. Preserve supplied facts and terminology; cite source material when available and mark unresolved assumptions instead of inventing details.
4. Review the draft as a skeptical reader: identify ambiguous terms, missing decisions, unsupported claims, contradictions, and likely questions. Revise for clarity and scanability.
5. Before delivery, check names, dates, numbers, links, headings, and action owners. Summarize open questions and the most important editorial changes.`,
  }),
  template({
    id: "skill_internal_communications",
    name: "Internal Communications",
    description: "Write concise, factual internal status updates, leadership notes, FAQs, newsletters, project updates, and incident communications.",
    category: "general",
    tags: ["internal-comms", "status", "leadership", "incident", "newsletter"],
    instructions: `Use for internal updates, leadership communications, project/status reports, FAQs, newsletters, and incident notes.

1. Identify the audience, purpose, channel, time period, sensitivity, and the decision or action readers need to take.
2. Lead with the takeaway. For a 3P update, separate Progress, Plans, and Problems; for an incident note, separate confirmed impact, current response, next update, and owner.
3. Use concrete dates, owners, and evidence where supplied. Distinguish confirmed facts from estimates or unknowns; do not invent metrics, approvals, causes, or commitments.
4. Keep detail proportional to the audience. Explain jargon for broad audiences, preserve necessary technical detail for operators, and avoid blame or speculation in sensitive updates.
5. End with explicit asks, decisions, or next steps when applicable. Check that the subject line and opening lines communicate the most important information.`,
  }),
  template({
    id: "skill_word_documents",
    name: "Word Document Workshop",
    description: "Create, inspect, or carefully edit DOCX documents while preserving structure, styles, and user-supplied content.",
    category: "general",
    tags: ["docx", "word", "documents", "formatting", "editing"],
    instructions: `Use when a Word-compatible DOCX file is the main input or deliverable.

1. Determine whether the task is to read, create, or edit. For an existing file, inspect its headings, styles, tables, headers/footers, links, and page structure before changing it.
2. Preserve the original and its formatting conventions unless the user asks for a redesign. Make only requested edits; do not silently rewrite unrelated sections or remove comments/revisions.
3. For a new document, use semantic heading levels, readable paragraph styles, consistent spacing, meaningful table headers, and page breaks only where they improve reading.
4. Check available local libraries or command-line tools before selecting an approach. Do not assume a package is installed or install dependencies without authorization.
5. Re-open or render the result when tooling permits. Verify document integrity, key text, page flow, tables, links, and that no content was clipped. State clearly if visual rendering or tracked-change verification was unavailable.`,
  }),
  template({
    id: "skill_pdf_workbench",
    name: "PDF Workbench",
    description: "Extract, review, assemble, annotate, or create PDFs with attention to page order, forms, and visual verification.",
    category: "general",
    tags: ["pdf", "forms", "extraction", "documents", "layout"],
    instructions: `Use when a PDF is the primary input or output. First determine whether the task needs text extraction, table review, form filling, page operations, annotation, or new-document generation.

1. Preserve an untouched copy before modifying a supplied PDF. Confirm page count, order, rotation, and whether text is selectable; do not treat a failed text extraction as proof that a page is blank.
2. Use local, already-available tools where possible. Do not assume OCR, form-field, or rendering support exists; ask before installing or uploading content to a remote service.
3. For forms, inspect field names and types, fill only the requested fields, and keep user-provided signatures or attestations untouched unless explicitly instructed.
4. Verify the output opens, has the expected page count and content, and renders without clipping when a renderer is available. Review extracted text and visual layout separately when both matter.
5. Report any scanned pages, OCR uncertainty, flattened fields, inaccessible content, or visual checks you could not perform.`,
  }),
  template({
    id: "skill_presentation_design",
    name: "Presentation Design & QA",
    description: "Shape a clear slide narrative, build readable presentations, and verify the rendered deck before delivery.",
    category: "design",
    tags: ["pptx", "slides", "presentation", "storytelling", "visual-qa"],
    instructions: `Use when creating or editing a presentation or slide deck.

1. Confirm the audience, purpose, time available, main takeaway, and any supplied template or brand rules. Keep the user's template authoritative.
2. Build a narrative before styling: opening context, a logical sequence of claims/evidence, transitions, and a clear conclusion or decision. Prefer one primary message per slide.
3. Use real, sourced evidence and label estimates. Use visual hierarchy, readable type, consistent alignment, and charts that make comparisons honest; avoid dense paragraphs and decorative data.
4. Check available presentation libraries before choosing implementation. Do not assume a renderer or dependency is installed, and do not replace an existing deck without preserving a copy.
5. Render and inspect every slide when tooling permits: verify text bounds, image crops, contrast, chart labels, page size, and slide order. If visual QA is unavailable, say so and complete structural checks instead.`,
  }),
  template({
    id: "skill_spreadsheet_analysis",
    name: "Spreadsheet Analysis & Modeling",
    description: "Inspect, clean, analyze, or create spreadsheets while protecting formulas, formats, and source data.",
    category: "research",
    tags: ["xlsx", "spreadsheet", "csv", "formulas", "analysis"],
    instructions: `Use when a spreadsheet is the primary input or deliverable, including XLSX, XLSM, CSV, or TSV files.

1. Inventory sheets, headers, dimensions, hidden content, formulas, number formats, named ranges, and macros before editing. For formula-driven models, inspect formulas and cached values separately.
2. Preserve an original copy. Follow the user's exact headers, sheet names, and conventions; avoid altering unrelated formulas, hidden sheets, macros, or defined names.
3. Use formulas for derived spreadsheet values unless the user explicitly requests static values. Document assumptions and hardcoded inputs where a future reader can find them.
4. Check local tools and recalculation support before choosing a library. Never execute workbook macros as part of inspection. If formulas cannot be recalculated in the available environment, state that limitation.
5. Validate row/column counts, key totals, formula errors, date/number formats, filters, and charts. Re-open the saved workbook and verify the intended output rather than trusting a successful save call.`,
  }),
  template({
    id: "skill_skill_authoring",
    name: "Skill Authoring & Evaluation",
    description: "Turn a repeatable workflow into a focused skill, review it for clarity and overlap, and test its behavior before assigning it.",
    category: "engineering",
    tags: ["skills", "skill-factory", "prompt-design", "evaluation", "anthropic-skills"],
    instructions: `Use when designing or improving a reusable teammate skill.

1. Define the recurring task, intended user, trigger conditions, expected output, prerequisites, and boundaries. Keep one skill focused on one coherent workflow.
2. Write a short description that makes activation conditions explicit. Structure instructions around inputs, steps, checks, failure handling, and safety limits; do not bake in one-off names, dates, credentials, or customer details.
3. Search Skill Factory for overlapping skills. Prefer a targeted improvement to an existing skill when it already covers the same job.
4. Draft representative test prompts: a normal request, an edge case, and a request that should not trigger the skill. Compare the resulting behavior to explicit acceptance criteria; do not claim an automated evaluation ran unless it did.
5. Use the reviewable-draft flow when available. Save and assign only after the user approves the content; report known gaps and the intended trigger behavior.`,
  }),
  template({
    id: "skill_theme_factory",
    name: "Theme System Designer",
    description: "Create and apply coherent visual themes across presentations, reports, web pages, and other artifacts.",
    category: "design",
    tags: ["theme", "design-system", "color", "typography", "branding"],
    instructions: `Use when an artifact needs a consistent visual theme or the user asks to restyle multiple related outputs.

1. Follow the user's brand guide, template, and accessibility requirements first. Do not invent official brand colors or imply that a proposed theme is an approved identity.
2. If the user has not chosen a direction and it materially affects the result, present a few concise, meaningfully different theme directions and wait for selection. Otherwise make the smallest reasonable design choice and state it.
3. Define reusable tokens for background/surface, text, accent, semantic states, type scale, spacing, and borders. Check contrast and ensure meaning is not conveyed by color alone.
4. Apply tokens consistently while preserving content hierarchy and existing layout constraints. Use available system fonts or documented fallbacks rather than assuming bundled fonts.
5. Inspect the rendered artifact at its intended size and fix contrast, alignment, clipping, and inconsistent token use.`,
  }),
  template({
    id: "skill_canvas_design",
    name: "Canvas & Poster Design",
    description: "Plan and create original static visual compositions such as posters, covers, diagrams, and one-page graphics.",
    category: "design",
    tags: ["canvas", "poster", "visual-art", "svg", "composition"],
    instructions: `Use for a static visual artifact rather than a multi-page document or interactive application.

1. Establish the message, audience, viewing distance, output dimensions, format, and print or screen constraints. Build a clear hierarchy and composition before adding decoration.
2. Use original shapes, typography, diagrams, or assets the user supplied or has rights to use. Do not imitate a named living artist or reuse protected artwork without permission.
3. Keep text concise and legible at the final size. Respect safe margins, contrast, alignment, and export resolution; avoid relying on fonts or image tools that are not available.
4. Prefer a reproducible vector or canvas source when practical so the user can edit it later. Preserve source files alongside the requested export unless the user asks for only a final asset.
5. Render the final result and inspect it at actual size. Check spelling, crops, clipping, contrast, and intended export dimensions before delivery.`,
  }),
  template({
    id: "skill_algorithmic_art",
    name: "Algorithmic & Generative Art",
    description: "Create original, reproducible code-based art using controlled randomness, parameters, and simple generative systems.",
    category: "design",
    tags: ["generative-art", "creative-coding", "svg", "canvas", "javascript"],
    instructions: `Use when the user wants visual art generated by an algorithm or interactive creative code.

1. Translate the brief into a visual concept and a few controllable parameters such as density, scale, palette, movement, or seed. Keep the result original rather than copying a specific artist's work.
2. Choose the simplest available output format (for example SVG, Canvas, or a local HTML sketch); check the project stack before adding dependencies.
3. Use seeded randomness when reproducibility matters. Bound iteration counts, canvas dimensions, and animation work so the sketch stays responsive.
4. Separate the generative rules from tunable parameters. Include a way to reproduce the selected result, such as a seed or saved configuration.
5. Run or render the sketch, inspect the result at its final dimensions, and check for performance issues, blank output, clipping, and broken controls. Include the source with the export when useful.`,
  }),
  template({
    id: "skill_interactive_web_artifact",
    name: "Interactive Web Artifact Builder",
    description: "Build a polished, self-contained interactive web artifact using the repository's stack and available preview tools.",
    category: "engineering",
    tags: ["web-artifact", "react", "html", "interactive", "prototype"],
    instructions: `Use when the deliverable is an interactive web artifact, prototype, explainer, or small multi-component page.

1. Clarify whether the user wants a standalone file or an addition to the current application. Inspect the existing stack and reuse its components, styles, and build scripts instead of assuming a particular artifact platform.
2. Plan the information hierarchy and interactions before coding. Keep state and components understandable; make controls keyboard-accessible and provide useful empty, loading, and error states.
3. Avoid external services, remote assets, or added dependencies unless needed and authorized. Do not place secrets in client code or claim an artifact is self-contained when it relies on network resources.
4. Run the appropriate build or local preview. Test the main interactions, responsive behavior, console/network errors, and direct reload where applicable.
5. Deliver the source and the user's requested export, explain how to run it, and distinguish checks actually performed from those still needed.`,
  }),
];
