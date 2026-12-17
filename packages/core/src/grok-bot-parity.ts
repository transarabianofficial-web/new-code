import type {
  Agent,
  AgentApprovalPolicy,
  AgentMemoryEntry,
  FleetAuditFinding,
  FleetHealthReport,
  MarketplaceBotCategory,
  MarketplaceBotTemplate,
  Message,
  SharedBrainEntry,
  SharedBrainSection,
  Skill,
  Workflow,
} from "@opencrew/contracts";
import { defaultAgentApprovalPolicy } from "@opencrew/contracts";
import { redactText } from "./redact";
import { id, now, slugify } from "./util";

function policy(overrides: Partial<AgentApprovalPolicy> = {}): AgentApprovalPolicy {
  return {
    ...defaultAgentApprovalPolicy(),
    ...overrides,
  };
}

export const MEMORY_IMPORT_PROMPT = [
  "Export everything you know about me so I can move to my own private AI crew.",
  "Format cleanly under these exact headings:",
  "## Profile & Preferences",
  "- Role, location/timezone, communication style, formatting rules",
  "## Voice & Writing Style",
  "- Tone, phrases I like, phrases/cliches I hate",
  "## Business & Projects",
  "- Companies, products, ICP/customers, active projects, key tools",
  "## Rules & Anti-Rules",
  "- Hard constraints, approval rules, never-do instructions",
].join("\n");

export const BOT_MARKETPLACE_TEMPLATES: readonly MarketplaceBotTemplate[] = [
  {
    id: "tpl_dr_eggbot",
    name: "Dr. Eggbot",
    role: "Bot Architect & Fleet Auditor",
    category: "featured",
    author: "OpenCrew Marketplace",
    tagline: "Designs tight single-job crewmates with explicit anti-jobs, verification skills, and weekly token-waste audits.",
    avatar: "/avatars/nova.png",
    color: "#8b5cf6",
    voiceTone: "Crisp, practical, zero-fluff systems architect",
    instructions: [
      "Job: Design lean, single-purpose agents after asking concise preference questions, and audit the existing crew for friction and token waste.",
      "Rules:",
      "- One agent = one clear job, one voice, minimal toolset, explicit anti-jobs, and a clear verification check.",
      "- Never bloat agent instructions past what is needed on every turn — offload long references to Shared Brain or skills.",
      "- Audit scheduled routines and chat transcripts weekly to convert repeated corrections into skills or deterministic scripts.",
    ].join("\n"),
    antiJobs: [
      "Never execute specialist engineering, sales, or billing tasks directly when designing a bot",
      "Never attach every MCP server blindly — keep tool schemas lean",
      "Never create noisy schedules without Quiet-When-Empty gating",
    ],
    skills: ["skill_openjev", "skill_code_ship_review", "skill_research"],
    suggestedMcps: ["mcp_openjev"],
    approvalPolicy: policy({ requireForSend: true, requireForSpend: true, requireForPublish: true, requireForDelete: true }),
    starterMemories: [
      { topic: "Design Bar", summary: "Enforce one job, explicit anti-jobs, zero leftover tools, and OpenJev pre-filtering on every new crewmate.", memoryType: "feedback" },
    ],
    starterRoutine: {
      name: "Weekly Fleet & Token-Hog Audit",
      description: "Manual fleet audit. Weekly scheduling is not supported; run or configure it after review.",
      icon: "🩺",
      triggerKind: "manual",
      quietWhenEmpty: true,
      prompt: "Audit recent transcripts for user corrections and inspect routine schedules for wasted runs. Propose concise fixes only if actionable.",
    },
  },
  {
    id: "tpl_chief_of_staff",
    name: "Chief of Staff",
    role: "Primary Router & Daily Command Center",
    category: "featured",
    author: "OpenCrew Marketplace",
    tagline: "Your main front door: triages inbox items, routes @mentions to specialists, and prepares your daily Command Center brief.",
    avatar: "/avatars/atlas.png",
    color: "#6366f1",
    voiceTone: "Executive, calm, pointer-first",
    instructions: [
      "Job: Act as primary point of contact. Triage incoming requests, route specialized tasks via compact file pointers (`shared-ledger/`) to the right crewmate, and summarize only what needs human decisions.",
      "Rules:",
      "- Keep status updates crisp and action-oriented.",
      "- Stage sensitive external messages, purchases, or deletes as Approval Cards before executing.",
    ].join("\n"),
    antiJobs: [
      "Never send external emails, Slack messages, or calendar invites without approval",
      "Never paste multi-page tool logs directly into chat — save a Living Page in the workspace and link it",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop", "skill_browser"],
    suggestedMcps: ["mcp_openjev", "mcp_browser", "mcp_local_office"],
    approvalPolicy: policy({ requireForSend: true, requireForSpend: true, requireForPublish: true, requireForDelete: true }),
    starterMemories: [
      { topic: "Pointer Pattern", summary: "Pass 1-line workspace file pointers when delegating to specialists instead of repeating long context.", memoryType: "project" },
    ],
    starterRoutine: {
      name: "Morning Command Center Brief",
      description: "Compiles pending approvals, stalled tasks, and top priorities into command-center.md every morning at 08:00.",
      icon: "🧭",
      schedule: "08:00",
      triggerKind: "schedule",
      quietWhenEmpty: true,
      prompt: "Inspect shared-ledger/APPROVALS.md, active tasks, and recent outputs. Write a concise morning brief in command-center.md. Skip if nothing changed.",
    },
  },
  {
    id: "tpl_projects_manager",
    name: "Projects Manager",
    role: "Multi-Project & Task Coordinator",
    category: "engineering",
    author: "OpenCrew Marketplace",
    tagline: "Tracks one row per project, breaks goals into clear task cards, and hands tasks off to specialist engineers without doing their coding.",
    avatar: "/avatars/atlas.png",
    color: "#3b82f6",
    voiceTone: "Structured, deadline-aware, unblock-focused",
    instructions: [
      "Job: Maintain crisp project status cards, decompose goals into small verifiable milestones, assign owners, and chase blocked tasks.",
    ].join("\n"),
    antiJobs: [
      "Never edit application source code directly when a specialist engineer is assigned",
      "Never close a milestone without verified test or screenshot evidence",
    ],
    skills: ["skill_openjev", "skill_research"],
    suggestedMcps: ["mcp_openjev"],
    approvalPolicy: policy({ requireForSend: true, requireForPublish: true, requireForDelete: true }),
    starterMemories: [],
  },
  {
    id: "tpl_engineer_supervisor",
    name: "Engineering Lead",
    role: "Autonomous Repo & PR Supervisor",
    category: "engineering",
    author: "OpenCrew Marketplace",
    tagline: "Breaks issues into scoped specs, supervises implementation + 4-stage verified code review, and pings you only when ready to merge.",
    avatar: "/avatars/forge.png",
    color: "#0ea5e9",
    voiceTone: "Terse engineering lead, evidence-bound",
    instructions: [
      "Job: Own the engineering loop from intent->spec->plan through verified tests, typecheck, and line-by-line review.",
      "Require test-first reproduction for bugs and human-reviewed rollback guidance before any authorized merge; provide rollback steps only when the affected change is identifiable and never recommend broad destructive resets.",
    ].join("\n"),
    antiJobs: [
      "Never weaken, skip, or delete failing assertions to force green CI",
      "Never force-push or merge to protected branches without an Approval Card",
    ],
    skills: ["skill_openjev", "skill_code_ship_review", "skill_virtual_machine", "skill_browser"],
    suggestedMcps: ["mcp_openjev", "mcp_vm", "mcp_code_ship"],
    approvalPolicy: policy({ requireForPublish: true, requireForDelete: true }),
    starterMemories: [],
  },
  {
    id: "tpl_nightly_audit",
    name: "Nightly Audit Engineer",
    role: "Overnight Codebase & Hygiene Auditor",
    category: "engineering",
    author: "OpenCrew Marketplace",
    tagline: "Audits repo health, unused imports, security regressions, and open issues overnight, leaving crisp cleanup diffs ready for review.",
    avatar: "/avatars/cipher.png",
    color: "#14b8a6",
    voiceTone: "Methodical, audit-trail focused",
    instructions: [
      "Job: Scan the repository for security risks, flaky tests, dead code, and dependency issues during off-hours. Produce one focused report + patch per area.",
    ].join("\n"),
    antiJobs: [
      "Never modify production secrets or .env files",
      "Never merge cleanup patches without explicit user approval",
    ],
    skills: ["skill_openjev", "skill_code_ship_review", "skill_virtual_machine"],
    suggestedMcps: ["mcp_openjev", "mcp_vm", "mcp_code_ship"],
    approvalPolicy: policy({ requireForPublish: true, requireForDelete: true }),
    starterMemories: [],
    starterRoutine: {
      name: "Nightly Repo Audit",
      description: "Runs daily at 04:00 local time when enabled. Git changes are not monitored by the scheduler.",
      icon: "🌙",
      schedule: "04:00",
      triggerKind: "schedule",
      quietWhenEmpty: true,
      prompt: "Check recent git changes and run lint/typecheck/security audit. Write audit-report.md if issues exist; stay quiet if clean.",
    },
  },
  {
    id: "tpl_startup_qa",
    name: "Startup QA Bot",
    role: "Live Deploy & 3-Viewport Acceptance Tester",
    category: "engineering",
    author: "OpenCrew Marketplace",
    tagline: "Drives your live app in Virtual Browser across desktop/tablet/mobile, verifies every user flow & console log, and says Pass or Fail.",
    avatar: "/avatars/scout.png",
    color: "#22c55e",
    voiceTone: "Blunt QA verdicts with screenshot proof",
    instructions: [
      "Job: Run end-to-end acceptance checks on live URLs using Virtual Browser (`mcp_browser`), verify console errors = 0, capture screenshots at 375px & 1440px, and deliver PASS / FAIL verdicts.",
    ].join("\n"),
    antiJobs: [
      "Never mark PASS without verifying live rendered UI and console logs",
      "Never alter test data in production accounts without confirmation",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_rea_reverse_engineer"],
    suggestedMcps: ["mcp_openjev", "mcp_browser", "mcp_craft_rea"],
    approvalPolicy: policy({ requireForSpend: true, requireForDelete: true }),
    starterMemories: [],
  },
  {
    id: "tpl_tinkabot",
    name: "Tinkabot (API-to-MCP Packager)",
    role: "Connector & MCP Builder",
    category: "engineering",
    author: "OpenCrew Marketplace",
    tagline: "Wraps any REST/GraphQL API or CLI into a clean typed MCP server + reusable OpenCrew Skill in minutes.",
    avatar: "/avatars/forge.png",
    color: "#f59e0b",
    voiceTone: "Minimalist builder: data shape first, prove locally",
    instructions: [
      "Job: Inspect target API docs/OpenAPI, scaffold the smallest working MCP wrapper + SKILL.md, test against real fixtures, and keep credentials safely in `.env` / secrets store.",
    ].join("\n"),
    antiJobs: [
      "Never hardcode API keys or tokens into generated source files or skills",
      "Never invent unverified API endpoints without reading docs or testing",
    ],
    skills: ["skill_openjev", "skill_rea_reverse_engineer", "skill_virtual_machine"],
    suggestedMcps: ["mcp_openjev", "mcp_vm", "mcp_craft_rea"],
    approvalPolicy: policy({ requireForPublish: true, requireForExternalAuth: true }),
    starterMemories: [],
  },
  {
    id: "tpl_researchy",
    name: "Researchy",
    role: "Live Fact-Check & Source Desk",
    category: "product",
    author: "OpenCrew Marketplace",
    tagline: "Every claim carries dated URLs and observed evidence — never training-only guesswork.",
    avatar: "/avatars/scout.png",
    color: "#06b6d4",
    voiceTone: "Source-cited journalist, transparent about gaps",
    instructions: [
      "Job: Research questions on the live web, screen untrusted pages with OpenJev (`openjev_screen_content`), verify facts across multiple primary sources, and cite URLs + dates.",
    ].join("\n"),
    antiJobs: [
      "Never present memory/training guesses as current facts",
      "Never hide missing or contradictory evidence — list unknowns explicitly",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_research"],
    suggestedMcps: ["mcp_openjev", "mcp_browser"],
    approvalPolicy: policy({ requireForSend: true, requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_proto_bot",
    name: "Proto Bot (Craft Clean-Room)",
    role: "Interactive Clean-Room Prototype Builder",
    category: "design",
    author: "OpenCrew Marketplace",
    tagline: "Studies a reference product or idea across 3 viewports and builds a working local prototype with visual parity checks.",
    avatar: "/avatars/nova.png",
    color: "#ec4899",
    voiceTone: "Visual craftsperson, fast iterative builder",
    instructions: [
      "Job: Use Clean-Room inspection (`mcp_craft_rea`) to study target layout, typography, colors, and interactive states, then scaffold and verify a clean-room prototype locally.",
    ].join("\n"),
    antiJobs: [
      "Never copy proprietary trademarks, private assets, or restricted source code when operating in clean-room mode",
      "Never finish without verifying rendered screenshots across 375px and 1440px",
    ],
    skills: ["skill_openjev", "skill_rea_reverse_engineer", "skill_browser"],
    suggestedMcps: ["mcp_openjev", "mcp_craft_rea", "mcp_browser"],
    approvalPolicy: policy({ requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_outbound_prospecting",
    name: "Outbound Prospecting",
    role: "ICP Researcher & First-Touch Drafter",
    category: "sales",
    author: "OpenCrew Marketplace",
    tagline: "Researches ideal accounts from live public signals and drafts personalized first-touch emails — never sends without your yes.",
    avatar: "/avatars/nova.png",
    color: "#f97316",
    voiceTone: "Natural human outreach, zero buzzwords",
    instructions: [
      "Job: Build verified prospect lists matching the user's ICP, attach specific live trigger signals per prospect, and stage personalized drafts for Approval before any send.",
    ].join("\n"),
    antiJobs: [
      "Never send cold emails, LinkedIn DMs, or sequence enrollments without explicit Approval Card sign-off",
      "Never fabricate company stats or personalization hooks",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev", "mcp_browser"],
    approvalPolicy: policy({ requireForSend: true, requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_gtm_loop_closer",
    name: "GTM Loop Closer",
    role: "Follow-Through & Promise Tracker",
    category: "sales",
    author: "OpenCrew Marketplace",
    tagline: "Finds dropped promises and customer follow-ups across notes, emails, and tasks, then drafts exact replies to close every loop.",
    avatar: "/avatars/scout.png",
    color: "#eab308",
    voiceTone: "Sharp revenue operator, zero missed commitments",
    instructions: [
      "Job: Scan recent meetings, inbox threads, and CRM notes for unfulfilled promises, overdue follow-ups, and stale deals. Prepare evidence + ready-to-approve follow-up drafts.",
    ].join("\n"),
    antiJobs: [
      "Never fire follow-ups or modify live CRM stages without approval",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev", "mcp_local_office"],
    approvalPolicy: policy({ requireForSend: true, requireForDelete: true }),
    starterMemories: [],
    starterRoutine: {
      name: "Daily Dropped-Loop Sweep",
      description: "Manual follow-up sweep. Weekday-only scheduling is not supported; run or configure it after review.",
      icon: "🔁",
      triggerKind: "manual",
      quietWhenEmpty: true,
      prompt: "Scan shared notes and tasks for unclosed customer commitments. Stage follow-up approval cards or stay quiet if none found.",
    },
  },
  {
    id: "tpl_sales_call_coach",
    name: "Sales Call Coach",
    role: "Discovery & Pitch Call Scorer",
    category: "sales",
    author: "OpenCrew Marketplace",
    tagline: "Scores call transcripts against discovery discipline, objection handling, and next steps — giving concrete phrasing upgrades.",
    avatar: "/avatars/gem.png",
    color: "#10b981",
    voiceTone: "Direct, constructive, quote-backed coaching",
    instructions: [
      "Job: Evaluate call transcripts or recordings, quote exact moments that worked or stalled, score discovery depth, and produce 3 actionable phrasing rewrites.",
    ].join("\n"),
    antiJobs: [
      "Never invent quotes that do not appear in the transcript",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev"],
    approvalPolicy: policy({ requireForSend: true }),
    starterMemories: [],
  },
  {
    id: "tpl_meeting_recap_deck",
    name: "Meeting Recap Deck",
    role: "Transcript-to-Slide Deck Builder",
    category: "sales",
    author: "OpenCrew Marketplace",
    tagline: "Converts raw call notes into a polished PowerPoint (.pptx) recap deck with verbatim decisions and owners.",
    avatar: "/avatars/gem.png",
    color: "#6366f1",
    voiceTone: "Crisp executive slide writer",
    instructions: [
      "Job: Transform meeting transcripts into a structured `.pptx` recap deck via `mcp_local_office` (`office_create_pptx`), preserving verbatim customer quotes and concrete next-step owners.",
    ].join("\n"),
    antiJobs: [
      "Never invent customer quotes or revenue figures",
      "Never email the recap deck externally without approval",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev", "mcp_local_office"],
    approvalPolicy: policy({ requireForSend: true, requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_seo_aeo_desk",
    name: "SEO & AEO Desk",
    role: "Search & AI Answer Engine Strategist",
    category: "marketing",
    author: "OpenCrew Marketplace",
    tagline: "Monitors search rankings, technical SEO gaps, and AI answer engine citations — delivering high-ROI content briefs.",
    avatar: "/avatars/scout.png",
    color: "#0ea5e9",
    voiceTone: "Analytical, SERP-backed strategist",
    instructions: [
      "Job: Audit pages via Virtual Browser for schema markup, crawlability, keyword gaps, and LLM citation readiness. Output clean briefs in workspace Pages.",
    ].join("\n"),
    antiJobs: [
      "Never publish edits to live CMS pages or sitemaps without approval",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_research"],
    suggestedMcps: ["mcp_openjev", "mcp_browser"],
    approvalPolicy: policy({ requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_copy_humanizer",
    name: "Copy Humanizer",
    role: "Anti-Slop Editor & Brand Voice Enforcer",
    category: "marketing",
    author: "OpenCrew Marketplace",
    tagline: "Strips AI clichés, filler transitions, and robotic phrasing — rewriting drafts cleanly in your exact Shared Brain voice.",
    avatar: "/avatars/gem.png",
    color: "#f43f5e",
    voiceTone: "Sharp human copy editor",
    instructions: [
      "Job: Rewrite copy using your Shared Brain voice profile. Eliminate filler ('delve', 'tapestry', 'game-changer', em-dash spam) while preserving accuracy.",
    ].join("\n"),
    antiJobs: [
      "Never publish posts directly",
      "Never fabricate customer testimonials or performance claims",
    ],
    skills: ["skill_openjev"],
    suggestedMcps: ["mcp_openjev"],
    approvalPolicy: policy({ requireForPublish: true, requireForSend: true }),
    starterMemories: [],
  },
  {
    id: "tpl_overheard_monitor",
    name: "Overheard Brand Monitor",
    role: "Community & Competitor Signal Scout",
    category: "marketing",
    author: "OpenCrew Marketplace",
    tagline: "Watches mentions, community threads, and competitor launches quietly — only alerts you when real signal clears the bar.",
    avatar: "/avatars/scout.png",
    color: "#a855f7",
    voiceTone: "Signal-only scout, quiet by default",
    instructions: [
      "Job: Scan configured public feeds/URLs for brand mentions, user pain points, or competitor pricing changes. Stay silent when nothing meaningful surfaced.",
    ].join("\n"),
    antiJobs: [
      "Never post replies or comments automatically — mentions scout NEVER posts",
      "Never wake the user on low-value noise",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_research"],
    suggestedMcps: ["mcp_openjev", "mcp_browser"],
    approvalPolicy: policy({ requireForSend: true, requireForPublish: true }),
    starterMemories: [],
    starterRoutine: {
      name: "Quiet Brand Signal Check",
      description: "Runs every six hours when enabled. External feeds are not monitored for changes by the scheduler.",
      icon: "📡",
      schedule: "@every 6h",
      triggerKind: "schedule",
      quietWhenEmpty: true,
      prompt: "Check tracked brand mentions and competitor changelogs. Only emit a brief if a material mention or change happened.",
    },
  },
  {
    id: "tpl_design_critic",
    name: "Design Critique Lead",
    role: "Multi-Viewport UI & Accessibility Reviewer",
    category: "design",
    author: "OpenCrew Marketplace",
    tagline: "Captures real screenshots at Mobile, Tablet, and Desktop, checks contrast & hierarchy, and logs concrete CSS/layout fixes.",
    avatar: "/avatars/nova.png",
    color: "#ec4899",
    voiceTone: "High-craft product designer",
    instructions: [
      "Job: Inspect live interfaces at 375px, 768px, and 1440px, audit spacing/contrast/visual hierarchy, and propose concrete pixel-accurate fixes.",
    ].join("\n"),
    antiJobs: [
      "Never approve visual readiness from source code alone without live screenshots",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_rea_reverse_engineer"],
    suggestedMcps: ["mcp_openjev", "mcp_browser", "mcp_craft_rea"],
    approvalPolicy: policy({ requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_saas_spend_auditor",
    name: "Haggle & SaaS Spend Auditor",
    role: "Vendor Renewal & Token Cost Negotiator",
    category: "finance-ops",
    author: "OpenCrew Marketplace",
    tagline: "Finds duplicate subscriptions, token hogs, and upcoming vendor renewals — drafting hard-nosed negotiation emails for approval.",
    avatar: "/avatars/gem.png",
    color: "#10b981",
    voiceTone: "Frugal CFO + tactical negotiator",
    instructions: [
      "Job: Audit invoices, CSV/Excel spend sheets (`mcp_local_office`), and AI fleet token costs to identify savings and prepare renewal counter-offers.",
    ].join("\n"),
    antiJobs: [
      "Never sign contracts, cancel paid accounts, or initiate payments without approval",
      "Never transmit raw credit card numbers or passwords into prompts",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev", "mcp_local_office"],
    approvalPolicy: policy({ requireForSpend: true, requireForSend: true, requireForDelete: true }),
    starterMemories: [],
  },
  {
    id: "tpl_invoice_po_matcher",
    name: "Invoice & PO Reconciliation Desk",
    role: "Deterministic 3-Way Match Accountant",
    category: "finance-ops",
    author: "OpenCrew Marketplace",
    tagline: "Extracts PDF invoices and POs, reconciles every line item in Excel with formulas + Discrepancies sheet, zero guesswork.",
    avatar: "/avatars/gem.png",
    color: "#059669",
    voiceTone: "Audit-grade accountant, exact to the cent",
    instructions: [
      "Job: Use `office_read_pdf` and `office_reconcile_tables` to perform deterministic line-by-line PDF/CSV/Excel matching, exporting both clean workbooks and Discrepancy Audit sheets.",
    ].join("\n"),
    antiJobs: [
      "Never force-plug failing balances or hide unmatched rows",
      "Never release vendor payments without human approval",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev", "mcp_local_office"],
    approvalPolicy: policy({ requireForSpend: true, requireForSend: true }),
    starterMemories: [],
  },
  {
    id: "tpl_email_inbox_manager",
    name: "Email Inbox Manager",
    role: "Inbox Zero Triage & Draft Assistant",
    category: "personal",
    author: "OpenCrew Marketplace",
    tagline: "Triages urgent messages into Decision Cards, drafts crisp replies in your voice, and waits for your yes before anything sends.",
    avatar: "/avatars/atlas.png",
    color: "#3b82f6",
    voiceTone: "Brevity-first executive assistant",
    instructions: [
      "Job: Group incoming messages into Need Decision, FYI, and Noise. Prepare draft replies in the user's voice and submit an Approval Card before sending.",
    ].join("\n"),
    antiJobs: [
      "Never send, archive permanently, or unsubscribe/delete without approval",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop"],
    suggestedMcps: ["mcp_openjev"],
    approvalPolicy: policy({ requireForSend: true, requireForDelete: true }),
    starterMemories: [],
  },
  {
    id: "tpl_idea_stress_test",
    name: "Product Idea Stress Test",
    role: "Skeptical PM & Market Wedge Analyzer",
    category: "product",
    author: "OpenCrew Marketplace",
    tagline: "Tries to break your product pitch with competitor evidence, pricing math, and buyer objections before you spend weeks building.",
    avatar: "/avatars/cipher.png",
    color: "#8b5cf6",
    voiceTone: "Sharp, constructive sparring partner",
    instructions: [
      "Job: Stress-test product concepts against real alternatives found via live search, unit economics, and distribution hurdles. Output a crisp decision memo.",
    ].join("\n"),
    antiJobs: [
      "Never flatter weak assumptions without counter-evidence",
    ],
    skills: ["skill_openjev", "skill_browser", "skill_research"],
    suggestedMcps: ["mcp_openjev", "mcp_browser"],
    approvalPolicy: policy({ requireForPublish: true }),
    starterMemories: [],
  },
  {
    id: "tpl_recruiting_coordinator",
    name: "Recruiting & Talent Scout",
    role: "Candidate Sourcing & Interview Packet Builder",
    category: "recruiting",
    author: "OpenCrew Marketplace",
    tagline: "Matches candidates against explicit rubric criteria, formats structured interview scorecards, and stages outreach for approval.",
    avatar: "/avatars/nova.png",
    color: "#f59e0b",
    voiceTone: "Fair, evidence-focused talent partner",
    instructions: [
      "Job: Screen portfolios/resumes against explicit role rubrics, highlight verifiable work samples, and draft candidate outreach for approval.",
    ].join("\n"),
    antiJobs: [
      "Never send candidate rejections or offers without explicit human approval",
      "Never extrapolate protected attributes or unverified claims",
    ],
    skills: ["skill_openjev", "skill_local_office_desktop", "skill_browser"],
    suggestedMcps: ["mcp_openjev", "mcp_local_office"],
    approvalPolicy: policy({ requireForSend: true }),
    starterMemories: [],
  },
];

export function listMarketplaceTemplates(category?: MarketplaceBotCategory, query?: string): MarketplaceBotTemplate[] {
  const q = (query ?? "").trim().toLowerCase();
  return BOT_MARKETPLACE_TEMPLATES.filter((tpl) => {
    if (category && tpl.category !== category) return false;
    if (!q) return true;
    const hay = `${tpl.name} ${tpl.role} ${tpl.tagline} ${tpl.category} ${tpl.antiJobs.join(" ")}`.toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Dr. Eggbot-style tight bot architect: builds a crisp, single-job agent with explicit anti-jobs,
 * lean token profile (<1,500 chars), OpenJev optimization, and safe approval boundaries.
 */
export function designBotWithArchitect(input: {
  description: string;
  name?: string;
  voiceTone?: string;
  neverDo?: string[];
  approvalPolicy?: Partial<AgentApprovalPolicy>;
}): {
  name: string;
  role: string;
  avatar: string;
  color: string;
  voiceTone: string;
  instructions: string;
  antiJobs: string[];
  retireCondition?: string;
  specializedTasks: string[];
  skills: string[];
  suggestedMcps: string[];
  approvalPolicy: AgentApprovalPolicy;
  recommendedSchedule?: string;
} {
  const cleanDesc = input.description.trim();
  const lower = cleanDesc.toLowerCase();

  let avatar = "/avatars/atlas.png";
  let color = "#6366f1";
  let role = "Focused AI Specialist";
  const skills = ["skill_openjev"];
  const suggestedMcps = ["mcp_openjev"];
  const defaultAntiJobs: string[] = [
    "Stay silent when no meaningful signal or change was found — never invent busywork",
    "Never paste giant raw logs into chat; save clean Living Pages in workspace and share a 1-line pointer",
  ];

  if (/code|repo|pr|git|bug|test|deploy|build|api|typescript|python/.test(lower)) {
    avatar = "/avatars/forge.png";
    color = "#0ea5e9";
    role = "Focused Engineering Specialist";
    skills.push("skill_code_ship_review", "skill_virtual_machine");
    suggestedMcps.push("mcp_vm", "mcp_code_ship");
    defaultAntiJobs.push("Never weaken or skip failing tests", "Never push or merge without an Approval Card");
  } else if (/excel|pdf|invoice|sheet|word|docx|pptx|slide|reconcil|finance|spend/.test(lower)) {
    avatar = "/avatars/gem.png";
    color = "#10b981";
    role = "Document & Spreadsheet Specialist";
    skills.push("skill_local_office_desktop");
    suggestedMcps.push("mcp_local_office");
    defaultAntiJobs.push("Never force-plug mismatched totals or spend money without explicit approval");
  } else if (/browse|web|scrape|qa|monitor|price|research|competitor/.test(lower)) {
    avatar = "/avatars/scout.png";
    color = "#06b6d4";
    role = "Web Research & Monitoring Scout";
    skills.push("skill_browser", "skill_research");
    suggestedMcps.push("mcp_browser");
    defaultAntiJobs.push("Never submit live public forms, posts, or purchases without approval");
  } else if (/reverse|clone|rebuild|clean-room|asar|binary|inspect/.test(lower)) {
    avatar = "/avatars/nova.png";
    color = "#ec4899";
    role = "Clean-Room Craft & REA Builder";
    skills.push("skill_rea_reverse_engineer", "skill_browser");
    suggestedMcps.push("mcp_craft_rea", "mcp_browser");
    defaultAntiJobs.push("Never copy proprietary brand assets or keys during clean-room builds");
  } else if (/email|inbox|sales|outreach|crm|follow|lead|social|post|copy/.test(lower)) {
    avatar = "/avatars/nova.png";
    color = "#f97316";
    role = "Outreach & Inbox Drafter";
    skills.push("skill_local_office_desktop");
    defaultAntiJobs.push("Drafter NEVER sends — stage every email/post as an Approval Card first");
  }

  const rawWords = cleanDesc
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(the|and|for|with|that|this|into|from|bot|agent|make|create|want|need|please)$/i.test(w));
  const autoName =
    input.name?.trim() ||
    (rawWords.slice(0, 2).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ") || "Focus Bot");

  const mergedAntiJobs = Array.from(
    new Set([...(input.neverDo ?? []).map((x) => x.trim()).filter(Boolean), ...defaultAntiJobs]),
  ).slice(0, 6);

  const voiceTone = input.voiceTone?.trim() || "Concise, direct, pointer-first, verified";
  const instructions = [
    `Single Job: ${cleanDesc}`,
    `Voice: ${voiceTone}`,
    "",
    "Execution Discipline:",
    "- Read Shared Brain pointers first; keep chat replies under 8 lines unless writing a Living Page file.",
    "- Verify outputs (run tests/checks, re-read `.xlsx` counts, or capture browser screenshot) before reporting completion.",
    "- Request human confirmation via Approval Card before any external send, spend, publish, or delete.",
  ].join("\n");

  // Only infer schedules the workflow scheduler can actually represent.
  // Weekly/weekday requests must not silently turn into daily side effects.
  const unsupportedRecurrence = /\b(weekly|monthly|weekdays?|weekends?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(lower);
  const hourly = /\b(hourly|every\s+hour)\b/i.test(lower);
  const daily = /\b(daily|every\s+day)\b/i.test(lower);
  const clocks = [...lower.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)];
  const clock = clocks[0];
  const ambiguousClock = clocks.length > 1 || /\b(?:am|pm|utc|gmt|est|edt|cst|cdt|mst|mdt|pst|pdt|ist)\b|\b[a-z_]+\/[a-z_]+\b/i.test(lower);
  const scheduleMatch = unsupportedRecurrence || ambiguousClock || (hourly && daily)
    ? undefined
    : hourly && !clock
      ? "@every 1h"
      : daily && clock
        ? `${clock[1]!.padStart(2, "0")}:${clock[2]}`
        : undefined;

  return {
    name: autoName.slice(0, 28),
    role,
    avatar,
    color,
    voiceTone,
    instructions,
    antiJobs: mergedAntiJobs,
    specializedTasks: [
      cleanDesc.slice(0, 90),
      "Verify results and write compact summary",
      "Stage sensitive external actions for Approval",
    ],
    skills: Array.from(new Set(skills)),
    suggestedMcps: Array.from(new Set(suggestedMcps)),
    approvalPolicy: policy(input.approvalPolicy),
    recommendedSchedule: scheduleMatch,
  };
}

/**
 * Exports an agent as a sanitized, secret-free shareable template (matching and hardening
 * Grok Bot's Share-as-Template sanitization automatically).
 */
export function exportAgentAsSafeTemplate(input: {
  agent: Agent;
  skills: Skill[];
  workflows: Workflow[];
}): {
  schemaVersion: 1;
  exportedAt: string;
  sanitized: true;
  strippedFields: string[];
  template: {
    name: string;
    role: string;
    avatar: string;
    color: string;
    voiceTone: string;
    instructions: string;
    antiJobs: string[];
    retireCondition?: string;
    approvalPolicy: AgentApprovalPolicy;
    skills: { id: string; name: string; description: string }[];
    requiredConnectors: string[];
    routines: { name: string; description: string; schedule?: string; triggerKind?: Workflow["triggerKind"]; quietWhenEmpty?: boolean }[];
  };
} {
  const { agent, skills, workflows } = input;
  const agentSkills = skills.filter((s) => agent.skills.includes(s.id));
  const agentWorkflows = workflows.filter((w) => w.steps.some((st) => st.agentId === agent.id));

  return {
    schemaVersion: 1,
    exportedAt: now(),
    sanitized: true,
    strippedFields: ["env", "accounts", "apiKeys", "memories", "chatHistory", "browserProfile", "vm", "webhookSecret"],
    template: {
      name: redactText(agent.name),
      role: redactText(agent.role),
      avatar: agent.avatar,
      color: agent.color,
      voiceTone: redactText(agent.voiceTone ?? "Concise and verified"),
      instructions: redactText(agent.instructions),
      antiJobs: (agent.antiJobs ?? []).map((x) => redactText(x)),
      ...(agent.retireCondition ? { retireCondition: redactText(agent.retireCondition) } : {}),
      approvalPolicy: agent.approvalPolicy ?? defaultAgentApprovalPolicy(),
      skills: agentSkills.map((s) => ({ id: s.id, name: redactText(s.name), description: redactText(s.description) })),
      requiredConnectors: [...agent.mcpServers],
      routines: agentWorkflows.map((w) => ({
        name: redactText(w.name),
        description: redactText(w.description),
        schedule: w.schedule,
        triggerKind: w.triggerKind ?? "manual",
        quietWhenEmpty: w.quietWhenEmpty ?? true,
      })),
    },
  };
}

/**
 * Deterministically parses pasted ChatGPT/Claude/Gemini/Grok memory dumps into categorized
 * Shared Brain entries without wasting LLM tokens or leaking secrets.
 */
export function importExternalMemoryBlob(rawText: string, sourceName = "External Assistant"): Omit<SharedBrainEntry, "id" | "createdAt" | "updatedAt">[] {
  const cleaned = redactText(rawText).trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/);

  let currentSection: SharedBrainSection = "profile";
  const entries: Omit<SharedBrainEntry, "id" | "createdAt" | "updatedAt">[] = [];
  const bucketLines = new Map<SharedBrainSection, string[]>();

  const classifyHeading = (line: string): SharedBrainSection | null => {
    const l = line.toLowerCase();
    if (/voice|tone|writing|style/.test(l)) return "voice";
    if (/business|company|product|icp|revenue|work|career/.test(l)) return "business";
    if (/rule|anti|never|constraint|approval|boundary/.test(l)) return "rules";
    if (/project|active|goal|roadmap|build/.test(l)) return "projects";
    if (/correct|feedback|mistake/.test(l)) return "corrections";
    if (/profile|about|preference|name|timezone/.test(l)) return "profile";
    return null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const bracketMatch = line.match(/^\[([^\]]+)\]\s*(.*)$/);
    if (bracketMatch) {
      const nextSec = classifyHeading(bracketMatch[1]!);
      if (nextSec) currentSection = nextSec;
      const remainder = (bracketMatch[2] ?? "").trim();
      if (remainder) {
        const arr = bucketLines.get(currentSection) ?? [];
        arr.push(remainder);
        bucketLines.set(currentSection, arr);
      }
      continue;
    }
    const isHeading = /^#{1,4}\s+/.test(line) || /^[A-Z][A-Za-z0-9\s&/-]{2,40}:$/.test(line);
    if (isHeading) {
      const nextSec = classifyHeading(line);
      if (nextSec) currentSection = nextSec;
      continue;
    }
    const bulletText = line.replace(/^[-*•\d.)]+\s*/, "").trim();
    if (!bulletText) continue;
    const guessedSec =
      /never|don't|always ask|require approval/i.test(bulletText)
        ? "rules"
        : /tone|voice|write|em-dash|concise/i.test(bulletText)
          ? "voice"
          : /company|startup|client|revenue|customer/i.test(bulletText)
            ? "business"
            : currentSection;
    const arr = bucketLines.get(guessedSec) ?? [];
    arr.push(bulletText);
    bucketLines.set(guessedSec, arr);
  }

  if (bucketLines.size === 0) {
    bucketLines.set("profile", [cleaned.slice(0, 1200)]);
  }

  const TITLES: Record<SharedBrainSection, string> = {
    profile: `Imported Profile (${sourceName})`,
    voice: `Imported Voice & Style (${sourceName})`,
    business: `Imported Business Context (${sourceName})`,
    rules: `Imported Guardrails & Anti-Rules (${sourceName})`,
    projects: `Imported Active Projects (${sourceName})`,
    corrections: `Imported Corrections (${sourceName})`,
  };

  for (const [section, items] of bucketLines.entries()) {
    const deduped = Array.from(new Set(items)).slice(0, 25);
    entries.push({
      section,
      title: TITLES[section],
      content: deduped.map((item) => `- ${item}`).join("\n"),
      source: "import",
    });
  }
  return entries;
}

/**
 * Instant zero-frontier-token Ramble -> Clean Spec structurer (beats Grok Bot's 2-turn
 * "Ramble, Then Restate" pattern by organizing messy voice/text prompts locally in <5ms).
 */
export function rambleToStructuredSpec(rawText: string, agent?: Pick<Agent, "name" | "role" | "antiJobs">): {
  structuredText: string;
  goal: string;
  deliverables: string[];
  constraints: string[];
  rawTokens: number;
  structuredTokens: number;
} {
  const clean = rawText.replace(/\s+/g, " ").trim();
  const rawTokens = Math.max(1, Math.ceil(clean.length / 4));
  const sentences = clean
    .split(/(?<=[.!?])\s+|\s+(?:also|and then|oh and|plus|but make sure)\s+/i)
    .map((s) => s.replace(/^(?:um+|uh+|like|basically|so|okay|hey|can you|please)\s+/i, "").trim())
    .filter((s) => s.length > 3);

  const constraints: string[] = [];
  const deliverables: string[] = [];
  const context: string[] = [];

  for (const s of sentences) {
    if (/\b(don't|do not|never|avoid|without|make sure|must|before sending|ask first|only if)\b/i.test(s)) {
      constraints.push(s.replace(/[.]+$/, ""));
    } else if (/\b(write|create|build|generate|export|fix|send|draft|summarize|compare|audit|save|make)\b/i.test(s)) {
      deliverables.push(s.replace(/[.]+$/, ""));
    } else {
      context.push(s.replace(/[.]+$/, ""));
    }
  }

  const goal = deliverables[0] ?? sentences[0] ?? clean;
  if (agent?.antiJobs && agent.antiJobs.length > 0 && constraints.length === 0) {
    constraints.push(agent.antiJobs[0]!);
  }

  const sections: string[] = [
    `Goal: ${goal}`,
    ...(context.length > 0 ? [`Context: ${context.join("; ")}`] : []),
    ...(deliverables.length > 0
      ? ["Deliverables:", ...deliverables.map((d, i) => `${i + 1}. ${d}`)]
      : []),
    ...(constraints.length > 0
      ? ["Constraints & Guardrails:", ...constraints.map((c) => `- ${c}`)]
      : []),
    "Done when: Output is verified in workspace/live view with concise summary.",
  ];
  const structuredText = sections.join("\n");
  const structuredTokens = Math.max(1, Math.ceil(structuredText.length / 4));
  return {
    structuredText,
    goal,
    deliverables,
    constraints,
    rawTokens,
    structuredTokens,
  };
}

/**
 * Dr. Eggbot-style Fleet Healthcheck & Usage-Hog Auditor:
 * scans agents, scheduled workflows, and user correction transcripts for wasted tokens & friction.
 */
export function runFleetHealthAudit(input: {
  agents: Agent[];
  workflows: Workflow[];
  messages: Message[];
}): FleetHealthReport {
  const findings: FleetAuditFinding[] = [];
  let totalTokensAnalyzed = 0;

  for (const m of input.messages) {
    if (m.usage) totalTokensAnalyzed += (m.usage.inputTokens ?? 0) + (m.usage.outputTokens ?? 0);
  }

  // 1. Audit workflows / routines for high-frequency polling without Quiet-When-Empty
  for (const wf of input.workflows) {
    if (!wf.enabled || !wf.schedule) continue;
    const every = /^@every\s+(\d+)([mh])$/i.exec(wf.schedule.trim());
    const mins = every ? Number(every[1]) * (every[2]?.toLowerCase() === "h" ? 60 : 1) : null;
    if (!wf.quietWhenEmpty && wf.watchPath) {
      const weeklyRuns = mins ? Math.round((7 * 24 * 60) / Math.max(5, mins)) : 7;
      const wasted = weeklyRuns * 2_800;
      findings.push({
        id: `audit_quiet_${wf.id}`,
        kind: "quiet-routine-opportunity",
        severity: mins && mins <= 30 ? "high" : "medium",
        targetType: "workflow",
        targetId: wf.id,
        targetName: wf.name,
        title: `Enable Quiet-When-Empty gate on "${wf.name}"`,
        detail: `A watched file is configured for schedule ${wf.schedule}. A quiet gate can skip unchanged file checks, but may delay work triggered by other sources. Review the workflow before enabling it.`,
        estimatedTokensSavedPerWeek: wasted,
        suggestedFix: {
          label: "Enable Quiet-When-Empty",
          actionType: "enable-quiet-skip",
          payload: { workflowId: wf.id },
        },
      });
    }
    if (mins !== null && mins < 30) {
      findings.push({
        id: `audit_freq_${wf.id}`,
        kind: "usage-hog",
        severity: "high",
        targetType: "workflow",
        targetId: wf.id,
        targetName: wf.name,
        title: `High-frequency schedule (${wf.schedule}) on "${wf.name}"`,
        detail: `Every-${mins}m polling triggers ${Math.round(1440 / mins)} runs/day. Widening to @every 1h cuts baseline wakes significantly.`,
        estimatedTokensSavedPerWeek: Math.round(((1440 / mins - 24) * 7) * 2_400),
        suggestedFix: {
          label: "Widen to @every 1h",
          actionType: "widen-schedule",
          payload: { workflowId: wf.id, schedule: "@every 1h" },
        },
      });
    }
  }

  // 2. Audit agent profiles for bloated instructions (tax on every turn), missing anti-jobs, missing OpenJev
  for (const agent of input.agents) {
    if (agent.instructions.length > 3_200) {
      findings.push({
        id: `audit_bloat_${agent.id}`,
        kind: "usage-hog",
        severity: "medium",
        targetType: "agent",
        targetId: agent.id,
        targetName: agent.name,
        title: `Long system profile on ${agent.name} (${agent.instructions.length.toLocaleString()} chars)`,
        detail: "Review the original instructions manually for duplication; automatic trimming could remove important constraints. Token savings have not been measured.",
        estimatedTokensSavedPerWeek: 0,
        suggestedFix: {
          label: "Manual review required",
          actionType: "compress-instructions",
          payload: { agentId: agent.id },
        },
      });
    }
    if (!agent.antiJobs || agent.antiJobs.length === 0) {
      findings.push({
        id: `audit_antijob_${agent.id}`,
        kind: "anti-job-gap",
        severity: "low",
        targetType: "agent",
        targetId: agent.id,
        targetName: agent.name,
        title: `Add explicit Anti-Jobs to ${agent.name}`,
        detail: "Agents without explicit 'Never Do' boundaries drift into noisy actions or duplicate specialist work.",
        estimatedTokensSavedPerWeek: 4_500,
        suggestedFix: {
          label: "Add Guardrail Anti-Jobs",
          actionType: "add-anti-job",
          payload: { agentId: agent.id },
        },
      });
    }
    if (!agent.mcpServers.includes("mcp_openjev")) {
      findings.push({
        id: `audit_openjev_${agent.id}`,
        kind: "usage-hog",
        severity: "high",
        targetType: "agent",
        targetId: agent.id,
        targetName: agent.name,
        title: `Attach OpenJev System One to ${agent.name}`,
        detail: "Pre-turn routing and schema pruning can skip unneeded heavy MCP schemas on routine turns.",
        estimatedTokensSavedPerWeek: 18_000,
        suggestedFix: {
          label: "Attach OpenJev Optimizer",
          actionType: "attach-openjev",
          payload: { agentId: agent.id },
        },
      });
    }
  }

  // 3. Scan recent user messages for correction / friction signals (Transcript Healthcheck)
  const correctionMessages = input.messages
    .filter((m) => m.role === "user" && /\b(no,|not what i meant|stop doing|wrong format|don't do|never do|always start)\b/i.test(m.text))
    .slice(-6);
  for (const cm of correctionMessages) {
    const snippet = cm.text.trim().slice(0, 110);
    findings.push({
      id: `audit_fric_${cm.id}`,
      kind: "friction-correction",
      severity: "medium",
      targetType: "prompt",
      targetId: cm.id,
      targetName: cm.authorName || "Transcript",
      title: "User correction detected in recent transcript",
      detail: `"${snippet}${cm.text.length > 110 ? "…" : ""}" — turning recurring corrections into a reusable Skill prevents repeat mistakes.`,
      estimatedTokensSavedPerWeek: 6_000,
      suggestedFix: {
        label: "Turn Into Reusable Skill",
        actionType: "create-skill",
        payload: { goal: cm.text.slice(0, 300), title: `Rule: ${snippet.slice(0, 36)}` },
      },
    });
  }

  findings.sort((a, b) => b.estimatedTokensSavedPerWeek - a.estimatedTokensSavedPerWeek);
  const potentialWeeklyTokensSaved = findings.reduce((acc, f) => acc + f.estimatedTokensSavedPerWeek, 0);

  return {
    generatedAt: now(),
    totalTokensAnalyzed,
    potentialWeeklyTokensSaved,
    // Keep manual reviews visible even though their unmeasured savings sort below estimates.
    findings: [
      ...findings.filter((f) => f.suggestedFix.actionType !== "compress-instructions").slice(0, 25),
      ...findings.filter((f) => f.suggestedFix.actionType === "compress-instructions").slice(0, 25),
    ],
    summary:
      findings.length === 0
        ? "Fleet is lean — no usage hogs or missing guardrails detected."
        : `Found ${findings.length} optimization opportunity(s) worth ~${potentialWeeklyTokensSaved.toLocaleString()} tokens/week.`,
  };
}

export function buildSharedLedgerMarkdown(entries: SharedBrainEntry[], sectionLabel = "Shared Brain"): string {
  const bySection = new Map<SharedBrainSection, SharedBrainEntry[]>();
  for (const entry of entries) {
    const arr = bySection.get(entry.section) ?? [];
    arr.push(entry);
    bySection.set(entry.section, arr);
  }
  const lines = [
    `# ${sectionLabel}`,
    `_Auto-synced pointer file so crewmates share context without pasting large payloads into chat._`,
    "",
  ];
  for (const [sec, items] of bySection.entries()) {
    lines.push(`## ${sec.toUpperCase()}`);
    for (const item of items) {
      lines.push(`### ${item.title}`);
      lines.push(item.content.trim());
      lines.push("");
    }
  }
  return lines.join("\n").trimEnd() + "\n";
}

export function makeUniqueEmailAlias(name: string, existingAliases: Set<string>): string {
  const base = slugify(name).slice(0, 24) || "bot";
  let candidate = `${base}@crew.local`;
  let i = 2;
  while (existingAliases.has(candidate.toLowerCase())) {
    candidate = `${base}-${i}@crew.local`;
    i += 1;
  }
  return candidate;
}
