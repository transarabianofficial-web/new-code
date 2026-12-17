import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Skill, McpServer, RecordedSkillStep } from "@opencrew/contracts";
import { defaultSpecializedTasksForRole } from "@opencrew/contracts";
import { compileSkillEngineering } from "./skill-compiler";
import { OPENJEV_SKILL } from "./openjev";
import { SOFA_SKILL, sofaKnowledgeMcpServer, sofaRemoteMcpServer } from "./sofa";
import { id, slugify } from "./util";

export { defaultSpecializedTasksForRole };

export const LOCAL_OFFICE_DESKTOP_SKILL: Skill = {
  id: "skill_local_office_desktop",
  name: "Local PC Office & Desktop App Studio (Word, Excel, PPTX, PDF, Photoshop, Premiere Pro)",
  description:
    "Extract PDF tables (including multi-table & scanned PDFs), cross-reference & reconcile PDF/Excel/CSV datasets, create single or multi-table Excel (.xlsx) workbooks with live formulas, Word (.docx), PowerPoint (.pptx), PDF, and Photoshop (.psd), plus automate desktop apps.",
  targets: ["agents", "claude", "gemini"],
  builtin: true,
  category: "automation",
  tags: ["office", "docx", "xlsx", "pptx", "pdf", "pdf-tables", "reconciliation", "psd", "photoshop", "desktop-gui"],
  instructions: `You have native MIT/Apache-2.0 local PC Office, PDF Table Extraction, Reconciliation, and Desktop Control MCP servers across supported CLI and ACP agents:

1. **Local Office & Document Studio (\`mcp_local_office\`)**:
   - **PDF Extraction & OCR Prep (.pdf)**: \`office_read_pdf\` extracts positioned rows/columns, stacked multi-table sections, highlight colors, and detects scanned/image PDFs (capturing page preview images for vision OCR).
   - **Cross-File Join & Reconciliation**: \`office_reconcile_tables\` deterministically joins PDF/Excel/CSV datasets by primary key + normalized/fuzzy name fallback, inserts matched columns directly next to a target column in every table, preserves highlights & total formulas, and outputs Reference + Audit & Discrepancies sheets into a verified \`.xlsx\`.
   - **Excel (.xlsx)**: \`office_create_xlsx\`, \`office_create_multi_table_xlsx\` (stacked multi-section tables on one sheet with banners, borders, highlights & live \`COUNTA\`/\`SUM\` formulas), \`office_read_xlsx\`, \`office_edit_xlsx\`.
   - **Word (.docx)**: \`office_create_docx\`, \`office_read_docx\`, \`office_edit_docx\`.
   - **PowerPoint (.pptx) & PDF (.pdf)**: \`office_create_pptx\`, \`office_create_pdf\`.
   - **Adobe Photoshop (.psd)**: \`office_inspect_psd\` (reads layer hierarchy, bounds, blend modes, and text layers).

2. **Desktop Software & GUI Automation (\`mcp_desktop_control\`)**:
   - \`desktop_environment_info\`, \`desktop_open_file_in_app\`, \`desktop_run_creative_script\`, \`desktop_gui_action\`.

3. **Execution & Verification Standard**:
   - Always reconcile by unique ID/key first, fall back to normalized/fuzzy name matching, log every spelling/key discrepancy in an Audit sheet, and re-read output \`.xlsx\` counts with \`office_read_xlsx\` before reporting.`,
};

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
- browser_open(url) opens a tab and returns its tabId (and any initial challenge state). A plain search query also works.
- browser_read(tabId) returns the URL, title, visible text, and any CAPTCHA / security check status (challenge). Read before you act.
- browser_click(tabId, selector) and browser_type(tabId, selector, text, submit) drive DOM elements.
- browser_click_at(tabId, x, y), browser_drag(tabId, fromX, fromY, toX, toY), and browser_press_key(tabId, key) interact by viewport coordinates or keys (helpful for checkboxes, image grids, sliders, and shadow-DOM widgets).
- browser_wait_for(tabId, selector) waits for dynamic content.
- browser_screenshot(tabId) captures a JPEG you can inspect visually.
- browser_request_takeover(tabId, reason, message) asks the user to take over the tab only when needed.
- browser_evaluate(tabId, expression) runs JavaScript in the page.
- browser_network(tabId) and browser_console(tabId) expose requests and console output.
- browser_list_tabs / browser_close_tab manage tabs.

Rules:
- Always read the page after navigation; do not guess selectors.
- Prefer stable selectors (id, name, aria-label, data-testid) over brittle paths.
- CAPTCHAs and security checks — always try solving them yourself before asking the user to take over:
  1. If challenge.status is "checking", follow challenge.next and call browser_read(tabId) without reloading or clicking.
  2. If challenge.status is "click-once", call browser_click_at(tabId, x, y) on challenge.target once, then call browser_read(tabId).
  3. If challenge.status is "needs-user", take a screenshot with browser_screenshot(tabId) and try to solve it yourself up to 3 attempts (click matching tiles or checkbox with browser_click_at, move slider puzzles with browser_drag, or type distorted text with browser_type / browser_press_key), checking browser_read(tabId) after each try.
  4. Never reload a check, never use third-party CAPTCHA solving services, and never guess or enter passwords, payment details, or secrets.
  5. Only call browser_request_takeover(tabId, reason, message) after 3 failed self-solve attempts, if screenshots are blocked/unreadable, if challenge.status is "blocked", or for a login/2FA/payment gate.
- Cite the URL and what you observed for every claim. Save evidence in the workspace.`,
};

export const VIRTUAL_MACHINE_SKILL: Skill = {
  id: "skill_virtual_machine",
  name: "Dedicated Virtual Machine",
  description: "Run isolated commands, inspect files, take/restore snapshots, and manage your dedicated sandboxed Linux VM.",
  targets: ["agents", "claude", "gemini"],
  builtin: true,
  category: "automation",
  tags: ["vm", "sandbox", "terminal", "isolation", "snapshots"],
  instructions: `You have your own dedicated, isolated Virtual Machine through the "Virtual Machine" (mcp_vm) server.

Tools:
- vm_status() returns your VM hostname, isolation mode, CPU/RAM/disk allocation, status, and active Virtual Browser tabs.
- vm_boot() boots your dedicated VM sandbox.
- vm_exec(command, cwd) executes shell commands inside your isolated VM namespace/sandbox (automatically boots if stopped).
- vm_list_files(path), vm_read_file(path), vm_write_file(path, content) manage files inside your VM workspace.
- vm_snapshot_create(label) and vm_snapshot_restore(snapshotId) create and restore checkpoint snapshots.
- vm_reset() resets ephemeral VM temp/log state.

Rules:
- Use vm_exec for code execution, tests, builds, and environment verification inside your VM.
- Take a snapshot via vm_snapshot_create before risky refactors or migrations.
- Each agent owns only its own VM and isolated Virtual Browser profile.`,
};

/**
 * Built-in skills. The REA skill is adapted from morluto/rea's "reverse engineer anything"
 * workflow: inspect the target, gather evidence, then build an equivalent in the workspace.
 */
export const BUILTIN_SKILLS: Skill[] = [
  BROWSER_SKILL,
  VIRTUAL_MACHINE_SKILL,
  LOCAL_OFFICE_DESKTOP_SKILL,
  SOFA_SKILL,
  OPENJEV_SKILL,
  {
    id: "skill_rea_reverse_engineer",
    name: "Reverse Engineer Anything (REA)",
    description:
      "Inspect an app, website, Electron bundle or binary with REA, understand how a feature works, then build an equivalent in this workspace.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "security",
    tags: ["rea", "craft-anything", "reverse-engineering", "clean-room", "bundle", "binary", "inspection"],
    instructions: `You have both OpenCrew's built-in Craft & REA Studio MCP (\`mcp_craft_rea\`) and the external REA toolchain (\`mcp_rea\`).

Use the 4-stage Clean-Room / Deep pipeline:
1. STUDY (Evidence-First):
   - Call \`craft_inspect_target\` first (Clean-Room mode for observable UI/DOM/3-viewport/network/OpenAPI; Deep mode for ELF/PE/Mach-O/WASM/ASAR/ZIP/SQLite).
   - For external deep bundles, optionally run \`npx -y rea-agents@latest analyze-javascript-application <path> --json\`.
   - Record every finding with concrete paths, endpoints, headers, screenshots, and explicit unknowns/limitations in \`craft-rea/<project>/EVIDENCE.md\`.
2. BUILD (Clean Equivalent):
   - Implement an idiomatic equivalent inside the workspace. Never copy proprietary source code, branding, or secrets.
3. CHECK (Rebuild Parity):
   - Run tests and call \`craft_check_parity\` for a preliminary checklist; it does not compare the rebuild to the target.
4. HANDOFF:
   - Report evidence files, actual test results, remaining unknowns, and any independently verified comparisons. Do not claim parity or readiness without evidence.

Never paste secrets into any REA or Craft report. Redact tokens and personal data.`,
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
    tags: ["ui", "react", "css", "a11y", "responsive"],
    instructions: `Build the UI in the workspace.
- Match the existing design tokens and component library.
- Responsive from 360px to 1440px.
- Keyboard accessible, visible focus, semantic HTML.
- Verify with a screenshot or a build before reporting done.`,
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
    tags: ["mcp", "tools", "schema", "protocol"],
    instructions: `Build an MCP server for the requested integration.
- Expose tools with precise JSON schemas and clear descriptions.
- Validate inputs at the boundary and return structured errors.
- Include a README with install and client-config snippets.`,
  },
  {
    id: "skill_higgsfield_social",
    name: "Higgsfield AI & Social Studio",
    description:
      "Generate AI videos & images with Higgsfield MCP (Seedance 2.5, Kling 3.0, Veo 3.1, Soul V2, FLUX.2 Pro) and publish across YouTube, TikTok, Instagram, X, and all social media apps.",
    targets: ["agents", "claude", "gemini"],
    builtin: true,
    category: "social",
    tags: ["higgsfield", "video", "image", "social", "youtube", "tiktok", "instagram"],
    instructions: `You have Higgsfield AI MCP (https://mcp.higgsfield.ai/mcp) and Composio Social Media apps (YouTube, YouTube Studio, TikTok, TikTok Studio, Instagram, Reels, X Twitter, LinkedIn, Threads, Bluesky, Facebook, Pinterest, Reddit, Snapchat, Twitch, Discord) attached via MCP.

Workflow:
1. GENERATE MEDIA: Use Higgsfield MCP tools (higgsfield_generate_image, higgsfield_generate_video, higgsfield_cinema_studio, higgsfield_soul_character, higgsfield_remove_background) or CLI (@higgsfield/cli) to create tailored 16:9 widescreen, 9:16 Reels/Shorts/TikTok vertical clips, thumbnails, and product assets.
2. POLL & VERIFY: Poll job status via higgsfield_get_job and download/inspect outputs in the workspace.
3. DISTRIBUTE ACROSS SOCIALS: Use Composio Hosted MCP (COMPOSIO_SEARCH_TOOLS + COMPOSIO_MULTI_EXECUTE_TOOL) to schedule, upload, caption, and analyze posts on YouTube, YouTube Shorts, TikTok, Instagram Reels, Facebook, X Twitter, LinkedIn, Threads, Pinterest, Reddit, and Twitch.`,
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

export function vmMcpServer(input: { command: string; args: string[]; env: Record<string, string> }): McpServer {
  return {
    id: "mcp_vm",
    name: "Virtual Machine",
    transport: "stdio",
    command: input.command,
    args: input.args,
    env: input.env,
    enabled: true,
  };
}

function resolveServerMcpScript(fileName: string, fallbackJsName: string): { command: string; args: string[] } {
  const here = dirname(fileURLToPath(import.meta.url));
  const repoBridge = resolve(here, "../../../apps/server/src", fileName);
  if (existsSync(repoBridge)) {
    return { command: process.execPath, args: ["--import", "tsx", repoBridge] };
  }
  return { command: process.execPath, args: [join(here, fallbackJsName)] };
}

export function localOfficeMcpConfig(workspacePath?: string, dataDir?: string, serverUrl?: string): McpServer {
  const bridge = resolveServerMcpScript("office-mcp.ts", "office-mcp.js");
  const env: Record<string, string> = {};
  if (workspacePath) env.OPENCREW_WORKSPACE = workspacePath;
  if (dataDir) env.OPENCREW_DATA_DIR = dataDir;
  if (serverUrl) env.OPENCREW_BROWSER_URL = serverUrl;
  return {
    id: "mcp_local_office",
    name: "Local PC Office & Document Studio (PDF, Excel, Word, PPTX, PSD)",
    transport: "stdio",
    command: bridge.command,
    args: bridge.args,
    env,
    enabled: true,
    description:
      "Read/extract PDF tables & scanned page previews, reconcile multi-table Excel/PDF datasets, and build/edit multi-table .xlsx, .docx, .pptx, .pdf & .psd files.",
  };
}

export function desktopControlMcpConfig(workspacePath?: string, serverUrl?: string): McpServer {
  const bridge = resolveServerMcpScript("desktop-mcp.ts", "desktop-mcp.js");
  return {
    id: "mcp_desktop_control",
    name: "Desktop Software & GUI Control (Photoshop / Premiere / Office)",
    transport: "stdio",
    command: bridge.command,
    args: bridge.args,
    env: {
      ...(workspacePath ? { OPENCREW_WORKSPACE: workspacePath } : {}),
      ...(serverUrl ? { OPENCREW_DESKTOP_URL: serverUrl } : {}),
    },
    enabled: true,
  };
}

export function securityGuardMcpConfig(workspacePath?: string): McpServer {
  const bridge = resolveServerMcpScript("security-mcp.ts", "security-mcp.js");
  return {
    id: "mcp_security_guard",
    name: "AppSec Watchdog & AI Security Guard MCP",
    transport: "stdio",
    command: bridge.command,
    args: bridge.args,
    env: {
      ...(workspacePath ? { OPENCREW_WORKSPACE: workspacePath } : {}),
      OPENCREW_BROWSER_TOKEN: "",
    },
    enabled: true,
  };
}

export function evidenceToolsMcpConfig(): McpServer {
  const bridge = resolveServerMcpScript("evidence-mcp.ts", "evidence-mcp.js");
  return { id: "mcp_evidence_tools", name: "Source Evidence & Evaluation", transport: "stdio", command: bridge.command, args: bridge.args, env: {}, enabled: true };
}

export function programmingBooksMcpConfig(): McpServer {
  const bridge = resolveServerMcpScript("programming-books-mcp.ts", "programming-books-mcp.js");
  return { id: "mcp_programming_books", name: "Programming Books Research", transport: "stdio", command: bridge.command, args: bridge.args, env: {}, enabled: true };
}

export function codeShipMcpConfig(workspacePath?: string): McpServer {
  const bridge = resolveServerMcpScript("ship-review-mcp.ts", "ship-review-mcp.js");
  return {
    id: "mcp_code_ship",
    name: "Code Ship, Line-by-Line Review & Memory Audit MCP",
    transport: "stdio",
    command: bridge.command,
    args: bridge.args,
    env: workspacePath ? { OPENCREW_WORKSPACE: workspacePath } : {},
    enabled: true,
  };
}

export function sofaKnowledgeMcpConfig(env: Record<string, string> = {}): McpServer {
  const bridge = resolveServerMcpScript("sofa-mcp.ts", "sofa-mcp.js");
  return sofaKnowledgeMcpServer({
    command: bridge.command,
    args: bridge.args,
    env: { ...env, OPENCREW_BROWSER_TOKEN: "" },
  });
}

export const DEFAULT_MCP_SERVERS: McpServer[] = [
  DEFAULT_REA_MCP,
  DEFAULT_HIGGSFIELD_MCP,
  sofaRemoteMcpServer({ enabled: true }),
];

export function inferSkillCategory(text: string): NonNullable<Skill["category"]> {
  const lower = text.toLowerCase();
  if (/higgsfield|youtube|tiktok|instagram|reels|social|twitter|linkedin|threads|bluesky|campaign|video/.test(lower)) return "social";
  if (/canva|photoshop|figma|design|ui|frontend|css|layout|poster|thumbnail|brand/.test(lower)) return "design";
  if (/reverse|rea|security|audit|vulnerability|exploit|pentest|binary|ghidra/.test(lower)) return "security";
  if (/research|brief|compare|sources|citation|competitor|market|scrape/.test(lower)) return "research";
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
    [/stack\s*overflow|sofa/i, "Stack Overflow for Agents (SOFA) MCP"],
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
      ? `Connected tools to prefer: ${detectedApps.join(", ")}.`
      : "Use workspace tools, connected MCP servers, and Virtual Browser as needed.";

  const instructions = [
    `Objective: ${cleanGoal}`,
    "",
    toolLines,
    "",
    "Execution checklist (Outcome + /verify + Reversible):",
    "1. Inspect existing inputs, `@reference` patterns, schemas, or workspace files before editing.",
    "2. Protect sensitive files (`.env`, lockfiles, test assertions during bug fixes) and preserve clean reversible diffs.",
    "3. Execute step-by-step via available MCP tools or CLI commands and isolate any errors line-by-line.",
    "4. Run `/verify` (tests, build, schema tie-out, or browser screenshot) against measurable targets and report exact changes plus safe rollback guidance only when the affected change is identifiable.",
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

  return compileSkillEngineering({
    id: id(`skill_${slug}`),
    name,
    description: cleanGoal.length > 140 ? `${cleanGoal.slice(0, 137)}...` : cleanGoal,
    instructions,
    targets: ["agents", "claude", "gemini"],
    builtin: false,
    category: inferSkillCategory(`${cleanGoal} ${detectedApps.join(" ")}`),
    tags,
    autoGenerated: true,
    learningSource: "prompt",
    createdAt: stamp,
    updatedAt: stamp,
  });
}

/**
 * Compiles recorded browser, computer-use, local, or multimodal video workflow steps into an executable, reusable OpenCrew Skill.
 */
export function buildSkillFromRecordedSteps(input: {
  name: string;
  description?: string;
  source: "browser" | "local" | "computer-use" | "video";
  steps: RecordedSkillStep[];
  targetApps?: string[];
}): Skill {
  const defaultTitle =
    input.source === "browser"
      ? "Recorded Browser Skill"
      : input.source === "computer-use"
        ? "Recorded Computer-Use Skill"
        : input.source === "video"
          ? "Learned Video Skill"
          : "Recorded Local Skill";
  const cleanName = input.name.trim() || defaultTitle;
  const cleanDescription =
    input.description?.trim() ||
    (input.source === "browser"
      ? `Learned ${input.steps.length} browser automation step(s) from live page demonstration.`
      : input.source === "computer-use"
        ? `Learned ${input.steps.length} live desktop computer-use step(s) from demonstration.`
        : input.source === "video"
          ? `Learned ${input.steps.length} multimodal step(s) from parallel video, subtitle & voice streams.`
          : `Learned ${input.steps.length} local workflow step(s) from demonstration.`);

  const normalizedSteps: RecordedSkillStep[] = (input.steps ?? []).map((s, idx) => ({
    ...s,
    id: s.id || id("rstep"),
    order: idx + 1,
    at: s.at || new Date().toISOString(),
  }));

  const stepLines = normalizedSteps.map((step, idx) => {
    const parts: string[] = [`${idx + 1}. **${step.kind.toUpperCase()}**: ${step.title}`];
    if (step.url) parts.push(`   - URL: \`${step.url}\``);
    if (step.selector) parts.push(`   - Target selector: \`${step.selector}\``);
    if (step.text) parts.push(`   - Input text: \`${step.text}\``);
    if (step.path) parts.push(`   - Path: \`${step.path}\``);
    if (step.appName) parts.push(`   - App: \`${step.appName}\``);
    if (step.detail) parts.push(`   - Detail: ${step.detail}`);
    return parts.join("\n");
  });

  const preferredToolHint =
    input.source === "browser"
      ? "Use `mcp_browser` (`browser_open`, `browser_navigate`, `browser_click`, `browser_type`, `browser_screenshot`) inside this agent's isolated BrowserContext to replay these steps deterministically."
      : "Use `mcp_vm` (`vm_exec`, `vm_read_file`, `vm_write_file`), `mcp_local_office`, `mcp_desktop_control`, and workspace CLI tools to execute these local workflow steps reproducibly.";

  const targetAppsLine =
    input.targetApps && input.targetApps.length > 0
      ? `Preferred tools/apps: ${input.targetApps.join(", ")}.`
      : preferredToolHint;

  const modeLabel =
    input.source === "browser"
      ? "Virtual Browser Recording"
      : input.source === "computer-use"
        ? "Live Computer-Use Recording"
        : input.source === "video"
          ? "Parallel Multimodal Video Learning"
          : "Local Workflow Recording";

  const instructions = [
    `Objective: ${cleanDescription}`,
    `Learning mode: ${modeLabel} (${normalizedSteps.length} captured steps)`,
    "",
    targetAppsLine,
    "",
    "Recorded Step-by-Step Procedure:",
    ...(stepLines.length > 0
      ? stepLines
      : ["1. Follow the objective description carefully using workspace / browser tools."]),
    "",
    "Replay & Verification Checklist:",
    "- Confirm each step succeeds before advancing (wait for selectors/navigation or verify file/command exit status).",
    "- Adapt selectors gracefully if layout shifts slightly while preserving exact user intent.",
    "- Run `/verify` (take a final screenshot for browser/desktop skills, or verify file output/diff for local skills) and report exact results.",
  ].join("\n");

  const slug = slugify(cleanName).slice(0, 32) || (input.source === "browser" ? "browser-skill" : "local-skill");
  const stamp = new Date().toISOString();
  const baseTags =
    input.source === "browser"
      ? ["recorded", "browser", "learned"]
      : input.source === "computer-use"
        ? ["recorded", "computer-use", "desktop", "learned"]
        : input.source === "video"
          ? ["video", "multimodal", "learned"]
          : ["recorded", "local", "learned"];
  const extraTags = (input.targetApps ?? []).map((app) => slugify(app.split(" ")[0] ?? "")).filter(Boolean);

  return compileSkillEngineering({
    id: id(`skill_${slug}`),
    name: cleanName,
    description: cleanDescription.length > 160 ? `${cleanDescription.slice(0, 157)}...` : cleanDescription,
    instructions,
    targets: ["agents", "claude", "gemini"],
    builtin: false,
    category: input.source === "browser" || input.source === "computer-use" ? "automation" : inferSkillCategory(`${cleanName} ${cleanDescription}`),
    tags: Array.from(new Set([...baseTags, ...extraTags])).slice(0, 6),
    autoGenerated: true,
    learningSource: input.source,
    learnedSteps: normalizedSteps,
    createdAt: stamp,
    updatedAt: stamp,
  });
}