import type { Skill, McpServer } from "@opencrew/contracts";
import { defaultSpecializedTasksForRole } from "@opencrew/contracts";
import { id, slugify } from "./util";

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

export const DEFAULT_MCP_SERVERS: McpServer[] = [DEFAULT_REA_MCP, DEFAULT_HIGGSFIELD_MCP];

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
    "Execution checklist:",
    "1. Inspect existing inputs, workspace files, or connected app state before modifying anything.",
    "2. Confirm scope/output paths if destructive changes would overwrite original files (save refined copies separately by default).",
    "3. Execute step-by-step via available MCP tools or CLI commands and log concise progress.",
    "4. Verify outputs (file paths, renders, API status, or screenshots) and report a clear summary.",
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
    category: inferSkillCategory(`${cleanGoal} ${detectedApps.join(" ")}`),
    tags,
    autoGenerated: true,
    createdAt: stamp,
    updatedAt: stamp,
  };
}