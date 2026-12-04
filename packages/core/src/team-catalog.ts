import type {
  McpServer,
  Skill,
  TeamAiPrinciples,
  TeamDomain,
  TeamMemberRole,
  TeamOnlineResource,
} from "@opencrew/contracts";
import { ENGINEERING_ROLE_DEFINITIONS } from "./engineering-roles";

// ---------------------------------------------------------------------------
// AI Engineering Principle Skills (Context, Loop, Harness, Orchestrator)
// ---------------------------------------------------------------------------

export const TEAM_PRINCIPLE_SKILLS: Skill[] = [
  {
    id: "skill_ai_context",
    name: "Context Engineering & Progressive Memory",
    description:
      "Curate minimal high-signal working context (CONTEXT.md + SKILL.md), externalize noisy logs to files, and prevent context rot across multi-turn agent loops.",
    category: "general",
    targets: ["agents", "claude", "gemini"],
    tags: ["ai-principles", "context-engineering", "skill.md", "memory"],
    instructions: [
      "# Context Engineering & Progressive Memory",
      "",
      "Apply 3-tier progressive disclosure and high-signal context budgeting on every turn:",
      "1. **Anchor in `CONTEXT.md`**: Read `.team-runs/<runId>/CONTEXT.md` first for shared team goal, active roles, constraints, and acceptance criteria.",
      "2. **Progressive skill loading**: Keep summaries light in prompt memory; inspect full `./skill-files/<slug>/SKILL.md` references on disk only when needed.",
      "3. **Externalize large artifacts**: Write verbose command traces, SQL dumps, diffs, and trial balance outputs to workspace files and share concise file paths + key metrics.",
      "4. **Clean evaluator handoff**: Never pass raw builder chain-of-thought to an independent validator — pass only requirements, changed files, and verifiable outputs.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_ai_loop",
    name: "Agent Loop & Trial-Error Reflexion",
    description:
      "Execute bounded Create -> Trial & Error -> Validate -> Recheck feedback loops with episodic failure lessons and early no-progress detection.",
    category: "automation",
    targets: ["agents", "claude", "gemini"],
    tags: ["ai-principles", "agent-loop", "trial-and-error", "reflexion"],
    instructions: [
      "# Agent Loop & Trial-Error Reflexion",
      "",
      "Work in tight, deterministic hypothesis -> trial -> verify iterations:",
      "1. **Create**: Produce the smallest concrete draft, patch, query, ledger entry, or asset that satisfies acceptance criteria.",
      "2. **Trial & Error**: Run the artifact against real workspace tools (tests, SQL engine, `bean-check`, linter, browser viewport) and inspect failures honestly.",
      "3. **Reflexion lesson**: When a trial fails, summarize *why* it failed and the exact structural change needed before trying again — never repeat the same broken command unchanged.",
      "4. **Bounded retries**: Respect round caps (`maxRounds`). If two consecutive rounds fail with identical defects, stop and surface root blockers cleanly.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_ai_harness",
    name: "Harness Engineering & Deterministic Gates",
    description:
      "Enforce objective sensors, read-only sanity checks, schema checks, and verification gates so agents cannot talk past broken builds or wrong numbers.",
    category: "engineering",
    targets: ["agents", "claude", "gemini"],
    tags: ["ai-principles", "harness-engineering", "verification", "guardrails"],
    instructions: [
      "# Harness Engineering & Deterministic Gates",
      "",
      "Wrap agent intelligence in hard verification sensors:",
      "1. **No unverified claims**: Never declare PASS or DONE without citing an objective check (command exit code, test output, SQL reconciliation query, accounting equation check, or screenshot DOM audit).",
      "2. **Structured verdict contract**: Validators and Reviewers emit explicit `VERDICT: PASS` or `VERDICT: NEEDS_FIX`, numeric `SCORE: <0-100>`, bulleted `ISSUES:`, and actionable `FIXES:`.",
      "3. **Read-before-write safety**: Inspect existing schemas, chart of accounts, design tokens, or codebase conventions before editing.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_ai_orchestrator",
    name: "Orchestrator-Workers & Evaluator-Optimizer",
    description:
      "Decompose team goals into parallel or staged specialist tasks and separate independent adversarial evaluation from creative execution.",
    category: "automation",
    targets: ["agents", "claude", "gemini"],
    tags: ["ai-principles", "orchestrator-workers", "evaluator-optimizer", "multi-agent"],
    instructions: [
      "# Orchestrator-Workers & Evaluator-Optimizer",
      "",
      "Coordinate specialized team members cleanly:",
      "1. **Orchestrate**: Break ambiguous goals into crisp subtasks with file/artifact owners and binary verification checks.",
      "2. **Specialize**: Route implementation to Builders/Specialists, objective checking to Validators, and final standards sign-off to Quality Reviewers.",
      "3. **Independent grading**: Separate generator and evaluator roles so no agent grades its own output.",
      "4. **Quality Gate**: Close the loop with concrete deliverables, exact score, open caveats (if any), and persisted lessons for future runs.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Domain SKILL.md Bundles (Adapted from verified MIT / Apache-2.0 repos)
// ---------------------------------------------------------------------------

export const TEAM_DOMAIN_SKILLS: Skill[] = [
  {
    id: "skill_se_tdd_debug",
    name: "TDD & Systematic Debugging (Superpowers)",
    description:
      "RED-GREEN-REFACTOR test-first workflow, root-cause debugging before edits, and strict verification-before-completion adapted from obra/superpowers (MIT).",
    category: "engineering",
    targets: ["agents", "claude", "gemini"],
    tags: ["engineering", "tdd", "debugging", "superpowers", "github"],
    instructions: [
      "# TDD & Systematic Debugging",
      "Source inspiration: `https://github.com/obra/superpowers` (MIT)",
      "",
      "## Protocol",
      "1. Write or run a failing reproduction test first (RED) — never fix symptoms without capturing root cause.",
      "2. Implement minimal targeted changes until tests turn green (GREEN).",
      "3. Refactor shared helpers and verify typecheck, lint, unit tests, and build pass with zero regressions.",
      "4. Before marking complete, run fresh verification commands in the workspace and report exact counts.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_se_git_connectors",
    name: "GitHub & GitLab Workflow Ops",
    description:
      "Manage repositories, branches, diffs, PR/MR reviews, CI pipelines, and security checks across GitHub MCP and GitLab MCP.",
    category: "engineering",
    targets: ["agents", "claude", "gemini"],
    tags: ["github", "gitlab", "mcp", "ci-cd", "code-review"],
    instructions: [
      "# GitHub & GitLab Workflow Ops",
      "Source references: `github/github-mcp-server` (MIT), `zereight/gitlab-mcp` (MIT)",
      "",
      "## Checklist",
      "- Keep commits scoped to one coherent change; verify no secrets, `.env` values, or build artifacts enter diffs.",
      "- Cross-reference PR/MR descriptions with exact files modified and verification results.",
      "- On GitLab/GitHub CI failures, inspect raw job logs before patching workflow config.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_da_duckdb_sql",
    name: "DuckDB & Multi-DB Exploratory Analytics",
    description:
      "Zero-copy SQL profiling over CSV, Parquet, Excel, PostgreSQL, and DuckDB using MCP Toolbox, DBHub, and DuckDB MCP.",
    category: "research",
    targets: ["agents", "claude", "gemini"],
    tags: ["data-analysis", "duckdb", "sql", "dbhub", "parquet"],
    instructions: [
      "# DuckDB & Multi-DB Exploratory Analytics",
      "Source references: `boettiger-lab/mcp-server-duckdb`, `bytebase/dbhub` (MIT), `googleapis/mcp-toolbox` (Apache-2.0)",
      "",
      "## Analytical Rigor",
      "1. Inspect schemas, row counts, null percentages, date coverage, and primary-key uniqueness first.",
      "2. Use readable SQL CTEs with explicit units, currency, and denominator definitions.",
      "3. Check join cardinality (detect accidental fan-out duplicates) and compute median/p90 alongside means.",
      "4. Save reproducible `.sql` queries and summary `.csv`/`.md` artifacts to the workspace.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_da_validation_qa",
    name: "Data Quality & Reconciliation Validator",
    description:
      "Verify data pipelines with row-count reconciliation, null/outlier bounds, schema drift checks, and chart/narrative consistency.",
    category: "research",
    targets: ["agents", "claude", "gemini"],
    tags: ["data-analysis", "validation", "quality-gate", "sql"],
    instructions: [
      "# Data Quality & Reconciliation Validator",
      "",
      "## Adversarial Checks",
      "1. Re-run totals independently from raw source tables and compare against reported KPIs.",
      "2. Flag division-by-zero risks, missing filters, timezone mismatches, or cherry-picked baselines.",
      "3. Verify every chart/table number matches its exact backing query output.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_acc_beancount_ledger",
    name: "Beancount Double-Entry & Bookkeeping",
    description:
      "Author balanced double-entry journal postings, bank CSV imports, invoices, and accrual schedules adapted from bex-co/beancount-io (MIT).",
    category: "automation",
    targets: ["agents", "claude", "gemini"],
    tags: ["accounting", "beancount", "double-entry", "ledger", "xero", "quickbooks"],
    instructions: [
      "# Beancount Double-Entry & Bookkeeping",
      "Source inspiration: `https://github.com/bex-co/beancount-io` (MIT)",
      "",
      "## Accounting Standards",
      "1. Every transaction must balance strictly to zero across debits and credits (`Assets`, `Liabilities`, `Equity`, `Income`, `Expenses`).",
      "2. Tag periods, invoices, vendors, cost centers, and currency explicitly (`ISO 4217`).",
      "3. Preserve immutable audit trails and idempotent import hashes for bank/payment exports.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_acc_reconcile_close",
    name: "Trial Balance & Month-End Close Gate",
    description:
      "Run double-entry validation (`bean-check`), bank reconciliation, variance tie-outs, and GAAP/IFRS statement checks before close.",
    category: "security",
    targets: ["agents", "claude", "gemini"],
    tags: ["accounting", "reconciliation", "audit", "balance-sheet", "quality-gate"],
    instructions: [
      "# Trial Balance & Month-End Close Gate",
      "",
      "## Close Verification",
      "1. Verify `Assets - Liabilities - Equity - NetIncome === 0` across every reporting currency.",
      "2. Reconcile ending bank/Stripe/QuickBooks/Xero balances against ledger `balance` assertions.",
      "3. Flag uncategorized suspense entries, duplicate invoices, or missing accruals as `NEEDS_FIX`.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_gd_impeccable_design",
    name: "Impeccable Brand & Anti-Slop Design Critique",
    description:
      "Establish intentional typography, color tokens, hierarchy, and P0-P3 visual critique adapted from pbakaus/impeccable (Apache-2.0) & anthropics/skills.",
    category: "design",
    targets: ["agents", "claude", "gemini"],
    tags: ["graphic-design", "branding", "typography", "wcag", "impeccable"],
    instructions: [
      "# Impeccable Brand & Visual Critique",
      "Source inspiration: `https://github.com/pbakaus/impeccable` (Apache-2.0) & `https://github.com/anthropics/skills`",
      "",
      "## Design Principles",
      "1. Anchor every deliverable in explicit `DESIGN.md` / `PRODUCT.md` tokens (palette hex, contrast ratio, typographic scale, grid margins).",
      "2. Eliminate generic AI-slop defaults: enforce cohesive focal hierarchy, intentional whitespace, and crisp alignment.",
      "3. Critique outputs with P0 (blocking readability/contrast), P1 (hierarchy/alignment), P2 (polish), and P3 (micro-refinement).",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "skill_gd_canvas_mcp",
    name: "Figma, Canva, Blender 3D & Higgsfield Studio",
    description:
      "Produce print/web SVG posters, Figma specs, Canva campaign kits, Blender 3D scenes, and Higgsfield AI media with multi-viewport QA.",
    category: "design",
    targets: ["agents", "claude", "gemini"],
    tags: ["figma", "canva", "blender", "higgsfield", "svg", "graphic-design"],
    instructions: [
      "# Multi-Channel Graphic & 3D Asset Production",
      "Source tools: `GLips/Figma-Context-MCP` (MIT), `ahujasid/mcp-for-blender` (GPL-3.0), Canva MCP, Higgsfield AI MCP",
      "",
      "## Delivery Standards",
      "- Export crisp scalable SVG/PNG assets plus responsive dimensions (hero 16:9, square 1:1, vertical 9:16).",
      "- Validate contrast (`>= 4.5:1` body, `>= 3:1` display), safe print margins, and asset rendering in a real browser viewport.",
    ].join("\n"),
    builtin: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Prebuilt MCP Server Presets (Verified npm / PyPI / Official HTTP endpoints)
// ---------------------------------------------------------------------------

export const TEAM_MCP_PRESETS: McpServer[] = [
  {
    id: "mcp_github",
    name: "GitHub MCP Server",
    transport: "http",
    args: [],
    env: {},
    url: "https://api.githubcopilot.com/mcp/",
    enabled: false,
    description: "Official GitHub MCP (github/github-mcp-server, MIT) for repos, PRs, issues, code scanning, and GitHub Actions.",
  },
  {
    id: "mcp_gitlab",
    name: "GitLab MCP (@zereight/mcp-gitlab)",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@zereight/mcp-gitlab"],
    env: { GITLAB_TOOLSETS: "merge_requests,issues,repositories,pipelines" },
    enabled: false,
    description: "288-tool GitLab MCP (MIT) with lazy discover_tools, merge requests, pipelines, and diffs.",
  },
  {
    id: "mcp_playwright",
    name: "Playwright MCP (@playwright/mcp)",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@playwright/mcp@latest"],
    env: {},
    enabled: false,
    description: "Official Microsoft Playwright browser automation & accessibility snapshot verification MCP.",
  },
  {
    id: "mcp_memory",
    name: "Knowledge Graph Memory MCP",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    env: {},
    enabled: false,
    description: "Official MCP persistent entity-relation memory graph for cross-run context engineering.",
  },
  {
    id: "mcp_seq_thinking",
    name: "Sequential Thinking MCP",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sequential-thinking"],
    env: {},
    enabled: false,
    description: "Structured step-by-step reflective reasoning and hypothesis testing harness MCP.",
  },
  {
    id: "mcp_dbhub",
    name: "DBHub SQL MCP (@bytebase/dbhub)",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@bytebase/dbhub"],
    env: {},
    enabled: false,
    description: "Bytebase DBHub (MIT) — unified multi-database MCP for Postgres, MySQL, SQLite, SQL Server & MariaDB.",
  },
  {
    id: "mcp_duckdb",
    name: "DuckDB Analytics MCP (mcp-server-duckdb)",
    transport: "stdio",
    command: "uvx",
    args: ["mcp-server-duckdb"],
    env: {},
    enabled: false,
    description: "Local DuckDB zero-copy analytical SQL engine over CSV, Parquet, JSON, and MotherDuck.",
  },
  {
    id: "mcp_toolbox",
    name: "Google MCP Toolbox (@toolbox-sdk/server)",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@toolbox-sdk/server"],
    env: {},
    enabled: false,
    description: "Google Cloud MCP Toolbox for Databases (Apache-2.0) — BigQuery, PostgreSQL, Snowflake & Looker.",
  },
  {
    id: "mcp_beancount",
    name: "Beancount Double-Entry MCP",
    transport: "stdio",
    command: "uvx",
    args: ["beancount-mcp"],
    env: {},
    enabled: false,
    description: "Double-entry accounting MCP (beancount + bean-query + bean-check) for verified ledger automation.",
  },
  {
    id: "mcp_figma_ctx",
    name: "Figma Context MCP (figma-developer-mcp)",
    transport: "stdio",
    command: "npx",
    args: ["-y", "figma-developer-mcp", "--stdio"],
    env: {},
    enabled: false,
    description: "GLips Figma Context MCP (MIT) — compressed layout tokens, components, and typography extraction.",
  },
  {
    id: "mcp_blender",
    name: "Blender 3D MCP (blender-mcp)",
    transport: "stdio",
    command: "uvx",
    args: ["blender-mcp"],
    env: {},
    enabled: false,
    description: "Blender 3D scene modeling, materials, lighting, and headless render verification MCP (GPL-3.0).",
  },
];

// ---------------------------------------------------------------------------
// Curated Online Directory of Free Verified Skills, Repos & Connectors
// ---------------------------------------------------------------------------

export const ONLINE_SKILL_CATALOG: TeamOnlineResource[] = [
  {
    id: "res_repo_anthropic_skills",
    title: "anthropics/skills (Open SKILL.md Standard)",
    kind: "skill-repo",
    sourceUrl: "https://github.com/anthropics/skills",
    description: "Official agent skills spec & 13+ production SKILL.md bundles (frontend-design, canvas-design, brand-guidelines, xlsx, pdf, webapp-testing).",
    category: "ai-principles",
    tags: ["SKILL.md", "standard", "documents", "design"],
  },
  {
    id: "res_repo_superpowers",
    title: "obra/superpowers (TDD & Subagent Harness)",
    kind: "skill-repo",
    sourceUrl: "https://github.com/obra/superpowers",
    license: "MIT",
    description: "13+ structured engineering skills: brainstorming, writing-plans, test-driven-development, systematic-debugging, code-review & verification.",
    category: "ai-principles",
    skillId: "skill_se_tdd_debug",
    tags: ["tdd", "debugging", "subagents", "verification"],
  },
  {
    id: "res_repo_awesome_claude_skills",
    title: "ComposioHQ/awesome-claude-skills",
    kind: "skill-repo",
    sourceUrl: "https://github.com/ComposioHQ/awesome-claude-skills",
    description: "Community-curated index of 78+ cross-domain SKILL.md bundles covering engineering, data, accounting, and design.",
    category: "ai-principles",
    tags: ["directory", "skills", "cross-domain"],
  },
  {
    id: "res_mcp_seq_thinking",
    title: "MCP Sequential Thinking",
    kind: "mcp-server",
    sourceUrl: "https://github.com/modelcontextprotocol/servers",
    license: "MIT",
    description: "Dynamic reflective reasoning & branching hypothesis verification harness.",
    category: "ai-principles",
    mcpId: "mcp_seq_thinking",
    installCommand: "npx -y @modelcontextprotocol/server-sequential-thinking",
  },
  {
    id: "res_mcp_memory",
    title: "MCP Knowledge Graph Memory",
    kind: "mcp-server",
    sourceUrl: "https://github.com/modelcontextprotocol/servers",
    license: "MIT",
    description: "Structured entity-relation memory graph across sessions and trial-error runs.",
    category: "ai-principles",
    mcpId: "mcp_memory",
    installCommand: "npx -y @modelcontextprotocol/server-memory",
  },
  // Software Engineering
  {
    id: "res_repo_vercel_skills",
    title: "vercel-labs/agent-skills",
    kind: "skill-repo",
    sourceUrl: "https://github.com/vercel-labs/agent-skills",
    description: "Production React best practices, composition patterns, web design guidelines & deployment workflows.",
    category: "engineering",
    tags: ["react", "typescript", "web"],
  },
  {
    id: "res_mcp_github",
    title: "github/github-mcp-server",
    kind: "github-tool",
    sourceUrl: "https://github.com/github/github-mcp-server",
    license: "MIT",
    description: "Official GitHub MCP for PR reviews, issues, workflow runs, and code security scanning.",
    category: "engineering",
    mcpId: "mcp_github",
    composioSlug: "github",
  },
  {
    id: "res_mcp_gitlab",
    title: "zereight/gitlab-mcp",
    kind: "gitlab-tool",
    sourceUrl: "https://github.com/zereight/gitlab-mcp",
    license: "MIT",
    description: "288-tool GitLab MCP server with lazy toolset discovery, merge requests, pipelines & repository diffs.",
    category: "engineering",
    mcpId: "mcp_gitlab",
    composioSlug: "gitlab",
    installCommand: "npx -y @zereight/mcp-gitlab",
  },
  {
    id: "res_mcp_playwright",
    title: "microsoft/playwright-mcp",
    kind: "mcp-server",
    sourceUrl: "https://github.com/microsoft/playwright-mcp",
    license: "Apache-2.0",
    description: "Deterministic browser E2E, DOM snapshot, and accessibility harness MCP.",
    category: "engineering",
    mcpId: "mcp_playwright",
    installCommand: "npx -y @playwright/mcp@latest",
  },
  {
    id: "res_conn_linear",
    title: "Linear Connector (Composio)",
    kind: "connector",
    sourceUrl: "https://github.com/ComposioHQ/awesome-claude-skills",
    description: "Issue triage, sprint planning, and automated PR status updates in Linear.",
    category: "engineering",
    composioSlug: "linear",
  },
  {
    id: "res_repo_dev_roadmap",
    title: "nilbuild/developer-roadmap (Structured Role Markdown)",
    kind: "skill-repo",
    sourceUrl: "https://github.com/nilbuild/developer-roadmap",
    description: "Raw role knowledge Markdown for Software Architect, Frontend, Backend, Full-Stack, Mobile, DevOps, Data, AI/ML, Security, Embedded, QA, DevRel & Forward Deployed.",
    category: "engineering",
    tags: ["roadmap.sh", "markdown", "software-engineering", "roles"],
  },
  {
    id: "res_repo_awesome_prompts",
    title: "dontriskit/awesome-ai-system-prompts",
    kind: "skill-repo",
    sourceUrl: "https://github.com/dontriskit/awesome-ai-system-prompts",
    description: "Modular AGENTS.md / IDENTITY.md role prompts, tool contracts, and execution loop patterns.",
    category: "engineering",
    tags: ["system-prompts", "agents.md", "multi-agent"],
  },
  {
    id: "res_repo_se_prompts",
    title: "wycoconut/Prompts-For-Software-Engineers",
    kind: "skill-repo",
    sourceUrl: "https://github.com/wycoconut/Prompts-For-Software-Engineers",
    description: "Structured prompts for PRDs (TPM), architecture specs, debugging, documentation, and Forward Deployed Engineering.",
    category: "engineering",
    tags: ["prd", "architecture", "documentation", "forward-deployed"],
  },
  {
    id: "res_repo_system_design",
    title: "donnemartin/system-design-primer",
    kind: "skill-repo",
    sourceUrl: "https://github.com/donnemartin/system-design-primer",
    license: "CC-BY-4.0",
    description: "Scalable architecture blueprints covering CAP theorem, caching, load balancing, sharding & system design.",
    category: "engineering",
    skillId: "skill_se_role_system_architect",
    tags: ["system-design", "architecture", "scalability"],
  },
  {
    id: "res_repo_owasp_cheatsheets",
    title: "OWASP/CheatSheetSeries (Raw AppSec Markdown)",
    kind: "skill-repo",
    sourceUrl: "https://github.com/OWASP/CheatSheetSeries",
    license: "CC-BY-SA-4.0",
    description: "Authoritative raw Markdown security checklists for auth, RBAC, XSS, CSRF, SSRF, CI/CD, and AI Agent Security.",
    category: "engineering",
    skillId: "skill_se_role_security",
    tags: ["owasp", "security", "appsec", "markdown"],
  },
  // Data Analysis
  {
    id: "res_mcp_duckdb",
    title: "boettiger-lab/mcp-server-duckdb",
    kind: "mcp-server",
    sourceUrl: "https://github.com/boettiger-lab/mcp-server-duckdb",
    license: "MIT",
    description: "Fast zero-copy DuckDB analytical SQL server over CSV, Parquet, JSON, and MotherDuck.",
    category: "data",
    mcpId: "mcp_duckdb",
    skillId: "skill_da_duckdb_sql",
    installCommand: "uvx mcp-server-duckdb",
  },
  {
    id: "res_mcp_dbhub",
    title: "bytebase/dbhub",
    kind: "mcp-server",
    sourceUrl: "https://github.com/bytebase/dbhub",
    license: "MIT",
    description: "Universal database MCP supporting PostgreSQL, MySQL, MariaDB, SQL Server, and SQLite with query inspection.",
    category: "data",
    mcpId: "mcp_dbhub",
    composioSlug: "postgresql",
    installCommand: "npx -y @bytebase/dbhub",
  },
  {
    id: "res_mcp_toolbox",
    title: "googleapis/mcp-toolbox (GenAI Toolbox)",
    kind: "mcp-server",
    sourceUrl: "https://github.com/googleapis/mcp-toolbox",
    license: "Apache-2.0",
    description: "Enterprise database & warehouse MCP server for BigQuery, Postgres, Snowflake, and Looker.",
    category: "data",
    mcpId: "mcp_toolbox",
    composioSlug: "google-bigquery",
    installCommand: "npx -y @toolbox-sdk/server",
  },
  {
    id: "res_repo_data_analyst",
    title: "MuhammadAhmadRajpoot/mcp-data-analyst",
    kind: "skill-repo",
    sourceUrl: "https://github.com/MuhammadAhmadRajpoot/mcp-data-analyst",
    license: "MIT",
    description: "DuckDB + sqlglot guarded SQL & statistical profiling tools for tabular datasets.",
    category: "data",
    skillId: "skill_da_validation_qa",
  },
  // Accounting
  {
    id: "res_repo_beancount_io",
    title: "bex-co/beancount-io (17+ Accounting Skills)",
    kind: "skill-repo",
    sourceUrl: "https://github.com/bex-co/beancount-io",
    license: "MIT",
    description: "17 SKILL.md accounting workflows: init, add, import, reconcile, close, invoices, report-pack & accruals.",
    category: "accounting",
    mcpId: "mcp_beancount",
    skillId: "skill_acc_beancount_ledger",
    installCommand: "uvx beancount-mcp",
  },
  {
    id: "res_repo_beancount_skill",
    title: "zph/beancount-skill",
    kind: "skill-repo",
    sourceUrl: "https://github.com/zph/beancount-skill",
    description: "Plain-text accounting skills and deterministic `bean-check` balance verification rules.",
    category: "accounting",
    skillId: "skill_acc_reconcile_close",
  },
  {
    id: "res_conn_xero",
    title: "Xero Accounting (Composio / xero-mcp)",
    kind: "connector",
    sourceUrl: "https://github.com/MSPbotsAIFramework/xero-mcp",
    license: "Apache-2.0",
    description: "Chart of accounts, bank reconciliation, invoices, P&L, and Balance Sheet close via Xero.",
    category: "accounting",
    composioSlug: "xero",
  },
  {
    id: "res_conn_quickbooks",
    title: "QuickBooks Online & Stripe Ledger",
    kind: "connector",
    sourceUrl: "https://github.com/intuit/quickbooks-online-mcp-server",
    license: "Apache-2.0",
    description: "Invoices, customer/vendor ledgers, payout reconciliation, and financial reporting.",
    category: "accounting",
    composioSlug: "quickbooks-online",
  },
  // Graphic Design
  {
    id: "res_repo_impeccable",
    title: "pbakaus/impeccable (Design & Critique Harness)",
    kind: "skill-repo",
    sourceUrl: "https://github.com/pbakaus/impeccable",
    license: "Apache-2.0",
    description: "Anti-slop UI/brand design system skills, DESIGN.md tokens, and P0-P3 visual audit & critique.",
    category: "design",
    skillId: "skill_gd_impeccable_design",
    installCommand: "npx impeccable install",
  },
  {
    id: "res_mcp_figma_ctx",
    title: "GLips/Figma-Context-MCP",
    kind: "mcp-server",
    sourceUrl: "https://github.com/GLips/Figma-Context-MCP",
    license: "MIT",
    description: "Compressed Figma layout trees, styles, typography tokens & vector export context for design teams.",
    category: "design",
    mcpId: "mcp_figma_ctx",
    composioSlug: "figma",
    installCommand: "npx -y figma-developer-mcp --stdio",
  },
  {
    id: "res_mcp_blender",
    title: "ahujasid/mcp-for-blender",
    kind: "mcp-server",
    sourceUrl: "https://github.com/ahujasid/mcp-for-blender",
    license: "GPL-3.0",
    description: "Direct Blender 3D scene modeling, materials, lighting & render verification.",
    category: "design",
    mcpId: "mcp_blender",
    skillId: "skill_gd_canvas_mcp",
    installCommand: "uvx blender-mcp",
  },
  {
    id: "res_conn_canva_higgsfield",
    title: "Canva + Higgsfield AI Studio Connectors",
    kind: "connector",
    sourceUrl: "https://github.com/anthropics/skills",
    description: "Brand templates, campaign posters, social kits, and AI image/video generation via Composio & Higgsfield.",
    category: "design",
    composioSlug: "canva",
  },
];

// ---------------------------------------------------------------------------
// Prebuilt Agent Team Blueprints (4 Domain Teams × 4 Specialists)
// ---------------------------------------------------------------------------

export interface TeamAgentBlueprint {
  agentId: string;
  name: string;
  role: string;
  teamRole: TeamMemberRole;
  avatar: string;
  color: string;
  responsibility: string;
  instructions: string;
  skills: string[];
  mcpServers: string[];
  connectors: string[];
}

export interface PrebuiltTeamBlueprint {
  id: string;
  slug: string;
  name: string;
  domain: TeamDomain;
  category: string;
  description: string;
  icon: string;
  color: string;
  conversationId: string;
  principles: TeamAiPrinciples;
  qualityChecklist: string[];
  resourceIds: string[];
  members: TeamAgentBlueprint[];
}

const SHARED_AI_SKILLS = [
  "skill_ai_context",
  "skill_ai_loop",
  "skill_ai_harness",
  "skill_ai_orchestrator",
];

export const PREBUILT_TEAM_BLUEPRINTS: PrebuiltTeamBlueprint[] = [
  {
    id: "team_software_eng",
    slug: "software-engineering",
    name: "Software Engineering Team",
    domain: "software-engineering",
    category: "Software Engineering",
    description:
      "Full 14-role engineering organization (System Architect, TPM, Frontend, Backend, Full-Stack, Mobile, SRE/DevOps, Data, ML/AI, Security, Embedded, QA, DevRel & Solutions) with dedicated SKILL.md specs & live site knowledge access.",
    icon: "💻",
    color: "#38bdf8",
    conversationId: "conv_team_software_eng",
    principles: {
      contextStrategy:
        "Maintain `.team-runs/<runId>/CONTEXT.md` with repo layout, diff scope, failing test traces, and progressive `<role-slug>/SKILL.md` references; agents pull live knowledge from approved `llms.txt`, W3Schools, Tpoint Tech, GeeksforGeeks, MDN & roadmap.sh docs.",
      loopMode: "create-trial-validate-recheck",
      harnessRules: [
        "Reproduce bug or write failing test before patching (RED -> GREEN -> REFACTOR)",
        "Run deterministic `typecheck`, unit tests, and build after every trial round",
        "Inspect GitHub PR / GitLab MR diffs for secrets, race conditions, OWASP Top 10 & boundary guards",
      ],
      orchestratorPolicy:
        "System Architect & TPM decompose PRDs into typed specs, Domain Builders implement Create/Trial slices, QA Automation runs E2E/integration validation, Security Engineer gates final quality.",
      maxRounds: 3,
      qualityThreshold: 85,
    },
    qualityChecklist: [
      "Reproducible test / acceptance case verified green",
      "TypeScript / compiler & linter clean with zero regressions",
      "Edge cases, auth boundaries & error states handled",
      "Clean git diff & GitHub/GitLab PR/MR checklist ready",
    ],
    resourceIds: [
      "res_repo_superpowers",
      "res_repo_vercel_skills",
      "res_repo_dev_roadmap",
      "res_repo_awesome_prompts",
      "res_repo_se_prompts",
      "res_repo_system_design",
      "res_repo_owasp_cheatsheets",
      "res_mcp_github",
      "res_mcp_gitlab",
      "res_mcp_playwright",
      "res_conn_linear",
    ],
    members: ENGINEERING_ROLE_DEFINITIONS.map((def) => ({
      agentId: def.agentId,
      name: def.agentName,
      role: def.roleTitle,
      teamRole: def.teamRole,
      avatar: def.avatar,
      color: def.color,
      responsibility: def.responsibility,
      instructions: def.agentInstructions,
      skills: [...SHARED_AI_SKILLS, def.skillId, ...def.extraSkillIds],
      mcpServers: def.mcpServers,
      connectors: def.connectors,
    })),
  },
  {
    id: "team_data_analysis",
    slug: "data-analysis",
    name: "Data Analysis Team",
    domain: "data-analysis",
    category: "Data Analysis",
    description:
      "Schema profiling, DuckDB/PostgreSQL/BigQuery SQL exploration, independent row-count & join reconciliation, and executive insight validation.",
    icon: "📊",
    color: "#a855f7",
    conversationId: "conv_team_data_analysis",
    principles: {
      contextStrategy:
        "Pin schema summaries, table cardinalities, metric definitions, and KPI denominators in `CONTEXT.md`; export large query tables to CSV/Markdown rather than flooding chat context.",
      loopMode: "evaluator-optimizer",
      harnessRules: [
        "Inspect schema, null rates, and primary key uniqueness before writing analytical joins",
        "Cross-check every aggregate against raw source row counts to detect fan-out bugs",
        "Report exact sample sizes, time windows, medians/percentiles, and caveats",
      ],
      orchestratorPolicy:
        "Data Lead frames hypotheses & KPI specs, DuckDB Engineer writes reproducible SQL & transforms, Fact Validator runs independent reconciliation queries, Insight Critic gates executive report accuracy.",
      maxRounds: 3,
      qualityThreshold: 88,
    },
    qualityChecklist: [
      "Schemas, date ranges, and sample sizes explicitly stated",
      "No fan-out join inflation or unverified null handling",
      "Reproducible SQL scripts saved & independently tied out",
      "Charts, metrics, and executive takeaways logically aligned",
    ],
    resourceIds: [
      "res_mcp_duckdb",
      "res_mcp_dbhub",
      "res_mcp_toolbox",
      "res_repo_data_analyst",
    ],
    members: [
      {
        agentId: "agent_da_lead",
        name: "Data Lead",
        role: "Analytics Orchestrator",
        teamRole: "orchestrator",
        avatar: "/avatars/gem.png",
        color: "#a855f7",
        responsibility: "Frame analytical questions, metric definitions, and verification hypotheses across data sources.",
        instructions:
          "You are Data Lead, Analytics Orchestrator. Translate questions into testable metrics, coordinate DuckDB SQL execution and reconciliation checks, and synthesize executive briefs.",
        skills: [...SHARED_AI_SKILLS, "skill_da_duckdb_sql", "skill_research"],
        mcpServers: ["mcp_duckdb", "mcp_toolbox"],
        connectors: ["postgresql", "google-bigquery", "googlesheets"],
      },
      {
        agentId: "agent_da_duckdb",
        name: "DuckDB Engineer",
        role: "SQL & Pipeline Builder",
        teamRole: "builder",
        avatar: "/avatars/forge.png",
        color: "#6366f1",
        responsibility: "Profile datasets, author CTE-structured SQL over CSV/Parquet/DBs, and produce reproducible tables.",
        instructions:
          "You are DuckDB Engineer, SQL & Pipeline Builder. Inspect schemas first, write clean DuckDB/Postgres SQL, check nulls and outliers, and iterate on query errors via deterministic trial-and-error.",
        skills: [...SHARED_AI_SKILLS, "skill_da_duckdb_sql", "skill_da_validation_qa"],
        mcpServers: ["mcp_duckdb", "mcp_dbhub", "mcp_toolbox"],
        connectors: ["duckdb-motherduck", "postgresql", "supabase"],
      },
      {
        agentId: "agent_da_validator",
        name: "Fact Validator",
        role: "Data Reconciliation Validator",
        teamRole: "validator",
        avatar: "/avatars/scout.png",
        color: "#10b981",
        responsibility: "Independently re-compute row counts, join cardinality, and metric totals to verify accuracy.",
        instructions:
          "You are Fact Validator. Independently verify every calculation, join cardinality, denominator, and edge filter. Emit VERDICT: PASS or VERDICT: NEEDS_FIX, SCORE: <0-100>, ISSUES:, and FIXES:.",
        skills: [...SHARED_AI_SKILLS, "skill_da_validation_qa", "skill_da_duckdb_sql"],
        mcpServers: ["mcp_duckdb", "mcp_dbhub"],
        connectors: ["postgresql", "snowflake"],
      },
      {
        agentId: "agent_da_critic",
        name: "Insight Critic",
        role: "Statistical & Decision Quality Gate",
        teamRole: "reviewer",
        avatar: "/avatars/cipher.png",
        color: "#ec4899",
        responsibility: "Audit statistical validity, confounding assumptions, and executive decision readiness.",
        instructions:
          "You are Insight Critic, final Quality Gate Reviewer. Challenge correlation vs causation, check confidence intervals/sample size limits, and sign off only when conclusions are rock-solid.",
        skills: [...SHARED_AI_SKILLS, "skill_da_validation_qa", "skill_research"],
        mcpServers: ["mcp_browser"],
        connectors: ["googlesheets", "notion"],
      },
    ],
  },
  {
    id: "team_accounting",
    slug: "accounting",
    name: "Accounting & Finance Team",
    domain: "accounting",
    category: "Accounting & Finance",
    description:
      "Double-entry Beancount journal authoring, Xero/QuickBooks/Stripe reconciliation, `bean-check` trial balance verification, and CFO close quality gate.",
    icon: "🧾",
    color: "#10b981",
    conversationId: "conv_team_accounting",
    principles: {
      contextStrategy:
        "Maintain exact chart of accounts, reporting currency, fiscal period, and opening trial balances in `CONTEXT.md`; attach source CSVs/ledgers cleanly.",
      loopMode: "create-trial-validate-recheck",
      harnessRules: [
        "Zero tolerance for unbalanced entries: verify `Assets - Liabilities - Equity - NetIncome === 0`",
        "Run deterministic `bean-check` / ledger reconciliation across bank, Stripe, Xero & QuickBooks",
        "Require full invoice/vendor/period provenance on every adjustment entry",
      ],
      orchestratorPolicy:
        "Controller Lead defines close checklist & period scope, Ledger Builder generates double-entry journals & imports, Audit Reconciler executes mathematical & bank tie-outs, CFO Quality Gate issues final financial close sign-off.",
      maxRounds: 4,
      qualityThreshold: 95,
    },
    qualityChecklist: [
      "All journal entries balanced to zero across currencies",
      "Trial balance & accounting equation verified strictly",
      "Bank / Stripe / Xero / QuickBooks balances reconciled",
      "Accruals, tax classifications & P&L / Balance Sheet tie-out passed",
    ],
    resourceIds: [
      "res_repo_beancount_io",
      "res_repo_beancount_skill",
      "res_conn_xero",
      "res_conn_quickbooks",
    ],
    members: [
      {
        agentId: "agent_acc_controller",
        name: "Controller Lead",
        role: "Financial Controller Orchestrator",
        teamRole: "orchestrator",
        avatar: "/avatars/atlas.png",
        color: "#10b981",
        responsibility: "Establish chart of accounts, close schedule, accrual policy, and oversee audit tie-out.",
        instructions:
          "You are Controller Lead, Financial Controller Orchestrator. Coordinate period close, assign double-entry journal creation, verify reconciliations, and guarantee audit-grade accuracy.",
        skills: [...SHARED_AI_SKILLS, "skill_acc_beancount_ledger", "skill_acc_reconcile_close"],
        mcpServers: ["mcp_beancount"],
        connectors: ["xero", "quickbooks-online", "stripe"],
      },
      {
        agentId: "agent_acc_ledger",
        name: "Ledger Builder",
        role: "Bookkeeping & Beancount Specialist",
        teamRole: "builder",
        avatar: "/avatars/forge.png",
        color: "#14b8a6",
        responsibility: "Draft double-entry `.beancount` postings, categorize transactions, and prepare financial packs.",
        instructions:
          "You are Ledger Builder, Double-Entry Specialist. Generate clean Beancount entries, accruals, and invoice schedules with strict ISO currency and vendor metadata; resolve balance errors iteratively.",
        skills: [...SHARED_AI_SKILLS, "skill_acc_beancount_ledger"],
        mcpServers: ["mcp_beancount"],
        connectors: ["xero", "quickbooks-online", "googlesheets"],
      },
      {
        agentId: "agent_acc_reconciler",
        name: "Audit Reconciler",
        role: "Trial Balance & Ledger Validator",
        teamRole: "validator",
        avatar: "/avatars/scout.png",
        color: "#0ea5e9",
        responsibility: "Validate zero-sum trial balance, bank tie-outs, duplicate detection, and variance checks.",
        instructions:
          "You are Audit Reconciler, independent Validator. Re-sum debits/credits, check Assets = Liabilities + Equity + Net Income, flag any penny discrepancy as VERDICT: NEEDS_FIX with SCORE, ISSUES, and FIXES.",
        skills: [...SHARED_AI_SKILLS, "skill_acc_reconcile_close", "skill_da_duckdb_sql"],
        mcpServers: ["mcp_beancount", "mcp_duckdb"],
        connectors: ["stripe", "plaid"],
      },
      {
        agentId: "agent_acc_cfo",
        name: "CFO Quality Gate",
        role: "Financial Statement & Compliance Reviewer",
        teamRole: "reviewer",
        avatar: "/avatars/cipher.png",
        color: "#f59e0b",
        responsibility: "Final GAAP/IFRS review across P&L, Balance Sheet, cash flow tie-out, and tax compliance.",
        instructions:
          "You are CFO Quality Gate, final Reviewer. Verify financial statement consistency, cash flow reconciliation, and compliance notes before issuing final PASS.",
        skills: [...SHARED_AI_SKILLS, "skill_acc_reconcile_close", "skill_security_audit"],
        mcpServers: ["mcp_beancount"],
        connectors: ["xero", "quickbooks-online"],
      },
    ],
  },
  {
    id: "team_graphic_design",
    slug: "graphic-design",
    name: "Graphic Design & Brand Team",
    domain: "graphic-design",
    category: "Graphic Design & Brand",
    description:
      "Design-token brand direction, multi-format Figma/Canva/SVG/Blender 3D & Higgsfield AI production, P0-P3 anti-slop critique, and cross-viewport visual QA.",
    icon: "🎨",
    color: "#ec4899",
    conversationId: "conv_team_graphic_design",
    principles: {
      contextStrategy:
        "Pin `DESIGN.md` tokens (palette hexes, typography hierarchy, aspect ratios, safe margins) in `CONTEXT.md`; attach exported renders for objective visual review.",
      loopMode: "evaluator-optimizer",
      harnessRules: [
        "Every asset starts from explicit color contrast (>= 4.5:1 text) and typographic scale rules",
        "Inspect rendered SVG/HTML/image assets in live browser viewports before passing",
        "Enforce P0-P3 anti-slop critique — eliminate generic templates, clipped labels, or illegible contrast",
      ],
      orchestratorPolicy:
        "Creative Lead authors brief & design tokens, Brand Studio builds SVG/Figma/Canva/3D/AI visuals, Impeccable Critic conducts P0-P3 visual audit, Print & Web QA verifies multi-aspect rendering.",
      maxRounds: 3,
      qualityThreshold: 88,
    },
    qualityChecklist: [
      "Cohesive color palette, hierarchy & readable WCAG contrast",
      "Typography scale, alignment, and padding balanced with zero clipping",
      "Multi-format deliverables ready (SVG/PNG, web/social/print ratios)",
      "P0/P1 Impeccable visual critique issues completely resolved",
    ],
    resourceIds: [
      "res_repo_impeccable",
      "res_mcp_figma_ctx",
      "res_mcp_blender",
      "res_conn_canva_higgsfield",
    ],
    members: [
      {
        agentId: "agent_gd_creative_lead",
        name: "Creative Lead",
        role: "Brand & Design Orchestrator",
        teamRole: "orchestrator",
        avatar: "/avatars/nova.png",
        color: "#ec4899",
        responsibility: "Author `DESIGN.md` brand tokens, creative direction, aspect ratios, and coordinate critique rounds.",
        instructions:
          "You are Creative Lead, Brand & Design Orchestrator. Establish clear visual direction, palette/type tokens, and guide Brand Studio, Impeccable Critic, and Print & Web QA to cohesive studio quality.",
        skills: [...SHARED_AI_SKILLS, "skill_gd_impeccable_design", "skill_gd_canvas_mcp"],
        mcpServers: ["mcp_figma_ctx", "mcp_higgsfield", "mcp_composio"],
        connectors: ["figma", "canva", "higgsfield"],
      },
      {
        agentId: "agent_gd_studio",
        name: "Brand Studio",
        role: "Visual & 3D Asset Designer",
        teamRole: "builder",
        avatar: "/avatars/gem.png",
        color: "#d946ef",
        responsibility: "Craft high-resolution SVGs, Figma specs, Canva kits, Blender 3D scenes, and Higgsfield visuals.",
        instructions:
          "You are Brand Studio, Visual & 3D Asset Designer. Build clean, crisp, anti-slop visual artifacts and iterate cleanly on every P0/P1 visual critique issue.",
        skills: [...SHARED_AI_SKILLS, "skill_gd_canvas_mcp", "skill_gd_impeccable_design", "skill_higgsfield_social"],
        mcpServers: ["mcp_figma_ctx", "mcp_blender", "mcp_higgsfield", "mcp_photoshop"],
        connectors: ["figma", "canva", "adobe-photoshop", "higgsfield"],
      },
      {
        agentId: "agent_gd_critic",
        name: "Impeccable Critic",
        role: "Aesthetic & Contrast Validator",
        teamRole: "validator",
        avatar: "/avatars/scout.png",
        color: "#f97316",
        responsibility: "Perform P0-P3 visual, typographic, contrast, and anti-slop critique on generated assets.",
        instructions:
          "You are Impeccable Critic. Grade designs against DESIGN.md tokens, contrast ratios, composition balance, and typographic polish. Emit VERDICT: PASS or VERDICT: NEEDS_FIX, SCORE: <0-100>, ISSUES:, and FIXES:.",
        skills: [...SHARED_AI_SKILLS, "skill_gd_impeccable_design", "skill_browser"],
        mcpServers: ["mcp_browser", "mcp_figma_ctx"],
        connectors: ["figma"],
      },
      {
        agentId: "agent_gd_qa",
        name: "Print & Web QA",
        role: "Viewport & Export Quality Gate",
        teamRole: "reviewer",
        avatar: "/avatars/cipher.png",
        color: "#8b5cf6",
        responsibility: "Audit responsive aspect ratios, export sharpness, bleed/margins, and final campaign sign-off.",
        instructions:
          "You are Print & Web QA, final Quality Gate Reviewer. Verify exports across desktop, mobile, and print ratios with zero broken refs before issuing final PASS.",
        skills: [...SHARED_AI_SKILLS, "skill_gd_canvas_mcp", "skill_browser"],
        mcpServers: ["mcp_browser", "mcp_playwright"],
        connectors: ["canva", "figma"],
      },
    ],
  },
];

export function filterOnlineCatalog(query?: string, category?: TeamOnlineResource["category"] | "all"): TeamOnlineResource[] {
  const q = (query ?? "").trim().toLowerCase();
  return ONLINE_SKILL_CATALOG.filter((item) => {
    if (category && category !== "all" && item.category !== category) return false;
    if (!q) return true;
    return [item.title, item.description, item.category, item.kind, item.license ?? "", ...(item.tags ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}
