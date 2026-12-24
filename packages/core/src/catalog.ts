import type { Skill, McpServer } from "@opencrew/contracts";
import { defaultSpecializedTasksForRole } from "@opencrew/contracts";
import { id, slugify } from "./util";
import { GITHUB_REPO_SKILLS } from "./github-repo-skills";
import { OPEN_SOURCE_PRODUCT_SKILLS } from "./open-source-ecosystem-skills";

export { defaultSpecializedTasksForRole };

export const BROWSER_SKILL: Skill = {
  id: "skill_browser",
  name: "Virtual Browser",
  description: "Drive a real browser: open pages, read the DOM, click, type, take screenshots, and inspect network/console.",
  targets: ["agents", "claude", "gemini"],
  builtin: true,
  category: "automation",
  tags: ["browser", "dom", "playwright", "qa", "scraping"],
  instructions: `You have a real browser through the "Virtual Browser" MCP server.

Tools:
- browser_open(url) opens a tab and returns its tabId. A plain search query also works.
- browser_read(tabId) returns the URL, title and visible text. Read before you act.
- browser_click(tabId, selector) and browser_type(tabId, selector, text, submit) drive the page.
- browser_wait_for(tabId, selector) waits for dynamic content.
- browser_screenshot(tabId) captures a JPEG you can inspect.
- browser_evaluate(tabId, expression) runs JavaScript in the page.
- browser_network(tabId) and browser_console(tabId) expose requests and console output.
- browser_list_tabs / browser_close_tab manage tabs.
- openmeteo_forecast(latitude, longitude, forecastDays?) fetches a read-only forecast from Open-Meteo. The free/open-access service is non-commercial only; its limits are fewer than 10,000 API calls/day, 5,000/hour, and 600/minute per IP and application. Requests with many variables can count as multiple calls. Open-Meteo's privacy notice says troubleshooting logs may include geographic coordinates and are deleted after 90 days. Confirm before sending a precise/private location; never infer coordinates from profile context. The public service has no uptime guarantee, the client does not retry, and results include docs, terms, pricing and CC BY 4.0 attribution links.

Rules:
- Always read the page after navigation; do not guess selectors.
- Prefer stable selectors (id, name, aria-label, data-testid) over brittle paths.
- Never enter passwords, payment data, or secrets. Ask the user to take over instead.
- Cite the URL and what you observed for every claim. Save evidence in the workspace.`,
};

/**
 * Built-in skills. The REA skill is adapted from morluto/rea's "reverse engineer anything"
 * workflow: inspect the target, gather evidence, then build an equivalent in the workspace.
 */
export const BUILTIN_SKILLS: Skill[] = [
  BROWSER_SKILL,
  ...GITHUB_REPO_SKILLS,
  ...OPEN_SOURCE_PRODUCT_SKILLS,
  {
    id: "skill_rea_reverse_engineer",
    name: "Reverse Engineer Anything (REA)",
    description:
      "Inspect an app, website, Electron bundle or binary with REA, understand how a feature works, then build an equivalent in this workspace.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "security",
    tags: ["rea", "reverse-engineering", "bundle", "binary", "inspection"],
    instructions: `You have the REA reverse-engineering toolchain available as an MCP server (rea) and a CLI.

Use this loop:
1. OBSERVE: identify the target (URL, app bundle, ASAR, binary, .NET assembly). For websites use the browser tools; for apps use REA's analyze-javascript-application; for native binaries use REA's Hopper/Ghidra/IDA bridge.
2. EVIDENCE: every claim must carry evidence (module path, function name, string, request/response, screenshot). Record limitations.
3. EXPLAIN: write a short technical brief of how the feature works, including data flow, storage, network calls, and UI states.
4. BUILD: implement an equivalent in the current workspace. Keep it idiomatic to this repo. Do not copy proprietary assets.
5. VERIFY: run the app/tests and show the result.

CLI examples:
- npx -y rea-agents@latest analyze-javascript-application /absolute/path/to/app --json
- rea analyze-web-bundle <url> --json
- rea inspect-process <pid> --json

Never paste secrets into a REA report. Redact tokens and personal data.`,
  },
  {
    id: "skill_code_review",
    name: "Code Review",
    description: "Review the current diff for bugs, security issues and missing tests.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "engineering",
    tags: ["review", "bugs", "security", "diff", "quality"],
    instructions: `Review the working diff like a staff engineer.
- Look for correctness bugs, race conditions, security holes, and data loss.
- Check that tests cover the changed behavior.
- Report findings ordered by severity with file:line references.
- Do not change code unless asked; propose fixes instead.`,
  },
  {
    id: "skill_security_audit",
    name: "Security Audit",
    description: "Audit auth, secrets, injection surfaces, permissions, and dependency security boundaries.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "security",
    tags: ["security", "audit", "auth", "owasp", "secrets"],
    instructions: `Perform a thorough security audit of the target codebase or surface.
- Inspect authentication, session handling, input validation, path traversal, and injection boundaries.
- Flag exposed credentials, insecure defaults, missing authorization checks, and unsafe deserialization.
- Rank findings by severity with concrete reproduction steps and minimal remediation patches.`,
  },
  {
    id: "skill_write_tests",
    name: "Write Tests",
    description: "Add focused tests for the changed behavior.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "engineering",
    tags: ["testing", "unit", "integration", "ci"],
    instructions: `Write tests for the behavior that changed.
- Prefer integration tests over mocks.
- Cover the happy path, one failure path, and the edge case you are least sure about.
- Run the tests and report the actual output.`,
  },
  {
    id: "skill_frontend",
    name: "Frontend Builder",
    description: "Build polished, responsive UI with accessible components.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "design",
    tags: ["ui", "react", "css", "a11y", "responsive", "anthropic-skills"],
    instructions: `Act as the design lead as well as the implementer. Ground the interface in its actual audience, subject matter, and primary job rather than defaulting to a generic template.

Before coding, inspect the existing product, design tokens, components, and content. Choose a clear visual direction—palette, typography, density, hierarchy, and one distinctive interaction—that fits the brief. If a missing requirement would change the design substantially, ask; otherwise state your assumptions and proceed.

Build with the repository's existing stack and components. Use meaningful content, responsive layouts, semantic HTML, keyboard-accessible controls, visible focus, and adequate contrast. Respect reduced-motion preferences and do not add dependencies without need.

After implementation, critique the result against the brief: check responsive breakpoints, spacing, text hierarchy, focus states, contrast, overflow, and console errors. Use a screenshot or browser preview when available. Report the actual verification performed and any unverified visual details.`
  },
  {
    id: "skill_research",
    name: "Research Brief",
    description: "Research a topic on the web and write a sourced brief.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "research",
    tags: ["research", "analysis", "brief", "citations"],
    instructions: `Research the question using web search/fetch tools.
- Prefer primary sources and recent material.
- Write a concise brief with a source list.
- Separate confirmed facts from inference. Mark anything you could not confirm.`,
  },
  {
    id: "skill_git_pr",
    name: "Branch and PR",
    description: "Create a branch, commit the work, and open a pull request.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "engineering",
    tags: ["git", "github", "pr", "release"],
    instructions: `Ship the current change.
- Create a feature branch from the current base.
- Commit with a clear message.
- Push and open a PR that explains what changed, why, and how it was tested.`,
  },
  {
    id: "skill_mcp_builder",
    name: "MCP Server Builder",
    description: "Design and implement a Model Context Protocol server.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "automation",
    tags: ["mcp", "tools", "schema", "protocol", "evaluation", "anthropic-skills"],
    instructions: `Build or improve an MCP server for the requested integration, using the repository's current language and SDK.

1. Clarify the target users, remote service, required operations, authentication model, and transport. Read the official MCP/SDK documentation for the APIs in use instead of guessing method names.
2. Design a small set of task-oriented tools with precise names, descriptions, input schemas, and predictable structured outputs. Keep resources and prompts distinct from actions where appropriate.
3. Validate every argument at the boundary; use least-privilege credentials, bounded timeouts/payloads, safe URL and path handling, and redacted logs. Never expose credentials in tool results or examples.
4. Follow the project's existing package conventions and avoid adding dependencies unless they are needed and approved. Return actionable errors without leaking secrets or stack details.
5. Test initialization, tool discovery, a representative success, invalid input, service failure, and cancellation or timeout behavior where supported. Add a concise README with setup, configuration, permissions, and limitations; report tests actually run.`
  },
  {
    id: "skill_higgsfield_social",
    name: "Higgsfield AI & Social Studio",
    description:
      "Plan AI-assisted image/video assets and safe social handoffs; use a Higgsfield or publishing integration only when its tools, permissions, and account are verified for the current run.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "social",
    tags: ["higgsfield", "video", "image", "social", "youtube", "tiktok", "instagram"],
    instructions: `Use this skill for Higgsfield-oriented creative planning and social-video handoffs. This skill does not establish that Higgsfield, a command-line client, a model, credits, or any social account is installed, connected, or authorized.

1. CHECK CAPABILITY FIRST: Inspect the current run's actual tool inventory, connection status, exact input schemas, account permissions, and any user-provided limits. Do not assume tool names, model names, generation settings, credits, publishing access, or that a listed integration can execute. If a suitable authorized image/video tool is not present, provide a generation-ready prompt/storyboard and clearly state that no media was rendered.
2. PLAN THE ASSET: Use the approved brief and the AI-film project, story, shot-design, continuity, generation, and audio skills when relevant. Specify the target platform, aspect ratio, duration, safe areas, visual references, prompt version, and approval status. If a currently verified Higgsfield tool exposes storyboard or multi-shot, camera/lens/movement, reusable character-ID, or reference-image controls, map the approved scene/shot list and continuity bible to those exact supported fields and record the returned settings. Do not assume these features exist or that a character reference guarantees identity consistency. Do not silently crop or materially change an approved master to make variants.
3. GENERATE ONLY WHEN AUTHORIZED: Use only the verified tool and documented parameters actually exposed for this run. Get approval before spending paid credits or uploading private project files. Inspect returned media before describing it as complete; record source, prompt/version, tool-reported settings, and unresolved defects.
4. PROTECT PEOPLE AND RIGHTS: Confirm permission for reference images, likenesses, voice, creator footage, logos, music, and other source assets. Do not clone an identifiable voice without explicit consent or imitate a named living artist's signature style. AI-generated assets are not automatically rights-cleared.
5. KEEP DISTRIBUTION GATED: Prepare captions and ratio-matched social handoff packets using approved assets only. Scheduling or publishing is draft-only unless customer_publish_approved === true, the destination account and exact publishing capability are verified, and all separate platform/paid-media permissions are satisfied. A publishing approval is not campaign budget authorization.
6. REPORT HONESTLY: Distinguish a prompt or plan from a generated file and from a published post. Return only actual workspace files and platform IDs, report missing access as a blocker, and preserve the existing social-video approval and rights checks.`,

  },
];

export const DEFAULT_REA_MCP: McpServer = {
  id: "mcp_rea",
  name: "REA (Reverse Engineer Anything)",
  transport: "stdio",
  command: "npx",
  args: ["-y", "rea-agents@latest", "mcp"],
  env: {},
  enabled: false,
};

export const DEFAULT_HIGGSFIELD_MCP: McpServer = {
  id: "mcp_higgsfield",
  name: "Higgsfield AI MCP",
  transport: "http",
  args: [],
  url: "https://mcp.higgsfield.ai/mcp",
  headers: {},
  env: {},
  enabled: true,
};

/**
 * Built-in virtual browser MCP server. The command is resolved at runtime because it
 * points at the OpenCrew server's own browser bridge, not a downloaded package.
 */
export function browserMcpServer(input: { command: string; args: string[]; env: Record<string, string> }): McpServer {
  return {
    id: "mcp_browser",
    name: "Virtual Browser",
    transport: "stdio",
    command: input.command,
    args: input.args,
    env: input.env,
    enabled: true,
  };
}

export const DEFAULT_MCP_SERVERS: McpServer[] = [DEFAULT_REA_MCP, DEFAULT_HIGGSFIELD_MCP];

export function inferSkillCategory(text: string): NonNullable<Skill["category"]> {
  const lower = text.toLowerCase();
  if (/video edit|video editor|post[- ]production|timeline edit|motion graphics|color grad|audio mix|remotion|hyperframes|ffmpeg|subtitle|caption workflow/.test(lower)) return "media";
  if (/canva|photoshop|figma|graphic design|art direction|design system|visual design|ui|frontend|css|layout|poster|thumbnail|brand|infographic/.test(lower)) return "design";
  if (/reverse|rea|security|audit|vulnerability|exploit|pentest|binary|ghidra/.test(lower)) return "security";
  if (/research|brief|compare|sources|citation|competitor|market|scrape/.test(lower)) return "research";
  if (/higgsfield|youtube|tiktok|instagram|reels|social|twitter|linkedin|threads|bluesky|campaign|video/.test(lower)) return "social";
  if (/browser|mcp|workflow|schedule|automate|webhook|slack|gmail|notion|sheets|drive/.test(lower)) return "automation";
  if (/code|test|pr|git|api|backend|build|debug|refactor|deploy|sql|typescript/.test(lower)) return "engineering";
  return "general";
}

/**
 * Automatically generates a structured OpenCrew Skill from a plain-English goal and
 * optional connected app/MCP names (e.g. Canva, Adobe Photoshop, Virtual Browser, Gmail).
 */
export function generateSkillFromGoal(goal: string, targetApps: string[] = []): Skill {
  const cleanGoal = goal.trim() || "Custom automated workflow";
  const lower = `${cleanGoal} ${targetApps.join(" ")}`.toLowerCase();
  const category = inferSkillCategory(`${cleanGoal} ${targetApps.join(" ")}`);

  const detectedApps: string[] = [...targetApps];
  const keywords: [RegExp, string][] = [
    [/higgsfield|seedance|kling|cinema studio|soul id/i, "Higgsfield AI MCP"],
    [/youtube|shorts/i, "YouTube (Composio)"],
    [/tiktok/i, "TikTok (Composio)"],
    [/instagram|reels/i, "Instagram (Composio)"],
    [/social|twitter|\bx\b|linkedin|threads|bluesky|facebook|pinterest|reddit|snapchat|twitch/i, "Social Media Suite (Composio)"],
    [/canva/i, "Canva (Composio)"],
    [/photoshop|adobe/i, "Adobe / Photoshop MCP"],
    [/figma/i, "Figma (Composio)"],
    [/browser|web|scrape|site|page/i, "Virtual Browser MCP"],
    [/gmail|email|mail/i, "Gmail (Composio)"],
    [/slack/i, "Slack (Composio)"],
    [/notion/i, "Notion (Composio)"],
    [/github|pr|repo|git/i, "GitHub (Composio)"],
    [/sheets|excel|csv|spreadsheet/i, "Google Sheets (Composio)"],
    [/drive/i, "Google Drive (Composio)"],
  ];
  for (const [rx, label] of keywords) {
    if (rx.test(lower) && !detectedApps.includes(label)) detectedApps.push(label);
  }

  const titleWords = cleanGoal
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  const name = titleWords.join(" ") || "Auto-Generated Skill";
  const slug = slugify(name).slice(0, 32) || "custom";

  const toolLines =
    detectedApps.length > 0
      ? `Tools or services named/requested (availability and authorization are unverified): ${detectedApps.join(", ")}. Inspect the current run's tool inventory and permissions before relying on any of them.`
      : "Inspect the current run's workspace tools, connected MCP servers, and permissions before choosing a tool; do not assume access.";

  const specializedWorkflow =
    category === "media"
      ? [
          "",
          "Video/media-specific requirements:",
          "- Identify source files, rights/consent, timecodes, duration, dimensions, frame rate, target platforms/aspect ratios, caption languages, audio/color targets, and approval owner. Mark unknown fields explicitly.",
          "- Preserve source media; create a timecoded edit plan and a deliverable matrix before changing footage. Do not invent timestamps or describe unseen frames.",
          "- If the authorized editor/renderer is unavailable, return a production-ready plan instead of claiming an edit or render. Verify actual output metadata and inspect representative frames/audio when rendering is available.",
        ]
      : category === "design"
        ? [
            "",
            "Graphic/design-specific requirements:",
            "- State the audience, job-to-be-done, visual thesis, required copy, brand tokens, asset rights, target dimensions, and editable source format before production.",
            "- Review the work at intended and narrow sizes; check hierarchy, legibility, contrast, keyboard/focus and reduced-motion requirements where applicable, and preserved behavior for redesigns.",
            "- Separate a prompt/spec/mockup from a rendered asset. Record source/export paths and unresolved rights or approval issues.",
          ]
        : [];

  const instructions = [
    "Use case:",
    `- ${cleanGoal}`,
    "",
    "Inputs:",
    "- The user's brief, relevant source files or assets, constraints, and expected output.",
    "- The tools and permissions actually available for this run; ask before assuming external access.",
    "",
    toolLines,
    ...specializedWorkflow,
    "",
    "Method:",
    "1. Inspect the available inputs and current state before making changes.",
    "2. Confirm scope and output location; preserve originals and ask before destructive or external writes.",
    "3. Follow a repeatable, step-by-step process using only verified tools and workspace commands.",
    "4. Keep a concise record of important decisions, handoffs, source evidence, and assumptions that need confirmation.",
    "",
    "Checks:",
    "- Verify the requested outputs exist and match the agreed scope (for example, file paths, renders, API status, or screenshots).",
    "- Report gaps, failures, and any check that could not be completed; do not claim unverified results.",
    "",
    "Reusable boundaries:",
    "- Keep this skill focused on a repeatable method. Do not bake in one-off names, IDs, customer details, dates, or project-specific facts.",
  ].join("\n");

  const tags = Array.from(
    new Set(
      [
        ...detectedApps.map((app) => slugify(app.split(" ")[0] ?? "")),
        ...cleanGoal
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length >= 4 && !["with", "that", "this", "from", "into", "when", "then", "your", "each"].includes(w)),
      ]
        .filter(Boolean)
        .slice(0, 6),
    ),
  );
  const stamp = new Date().toISOString();

  return {
    id: id(`skill_${slug}`),
    name,
    description: cleanGoal.length > 140 ? `${cleanGoal.slice(0, 137)}...` : cleanGoal,
    instructions,
    targets: ["agents", "claude", "gemini"],
    builtin: false,
    category,
    tags,
    autoGenerated: true,
    createdAt: stamp,
    updatedAt: stamp,
  };
}