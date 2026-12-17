import type { Skill, SkillKnowledgeSite, TeamMemberRole } from "@opencrew/contracts";
import { SHARED_EXCEL_AND_AUTOMATION_SITES } from "./data-roles";

export interface AccountingRoleDefinition {
  agentId: string;
  agentName: string;
  roleTitle: string;
  teamRole: TeamMemberRole;
  avatar: string;
  color: string;
  skillId: string;
  roleSlug: string;
  description: string;
  responsibility: string;
  agentInstructions: string;
  coreStandards: string[];
  excelMastery: string[];
  executionWorkflow: string[];
  deliverablesAndHandoff: string[];
  knowledgeRetrievalProtocol: string[];
  extraSkillIds: string[];
  mcpServers: string[];
  connectors: string[];
  knowledgeSites: SkillKnowledgeSite[];
}

// ---------------------------------------------------------------------------
// Curated Accounting & Finance GitHub Skill Libraries, Awesome Lists & Topics
// ---------------------------------------------------------------------------

export const SHARED_ACCOUNTING_GITHUB_SOURCES: SkillKnowledgeSite[] = [
  {
    id: "gh_acc_openaccountant",
    title: "openaccountant/skills (44 Accounting SKILL.md Workflows)",
    url: "https://github.com/openaccountant/skills",
    rawMarkdownUrl: "https://raw.githubusercontent.com/openaccountant/skills/main/README.md",
    kind: "github-raw",
    topics: ["P&L Statements", "Budgeting", "Tax Prep", "Reconciliation"],
    description: "Dedicated repository of 44 open-source financial and accounting SKILL.md workflows for AI agents.",
  },
  {
    id: "gh_acc_equity_report",
    title: "vishalmdi/india-equity-report-skill",
    url: "https://github.com/vishalmdi/india-equity-report-skill",
    kind: "github-raw",
    topics: ["Equity Research", "Multi-Model Valuation", "Forensic Accounting"],
    description: "Open-source AI skill repository focused on institutional equity research, valuation, and forensic accounting.",
  },
  {
    id: "gh_acc_payup",
    title: "dancolta/payup (AR & Invoice Automation)",
    url: "https://github.com/dancolta/payup",
    kind: "github-raw",
    topics: ["Accounts Receivable", "QuickBooks", "Wave", "Overdue Invoices"],
    description: "Open-source accounts receivable and bookkeeping automation integrating with QuickBooks and Wave.",
  },
  {
    id: "gh_acc_awesome_quant",
    title: "wilsonfreitas/awesome-quant",
    url: "https://github.com/wilsonfreitas/awesome-quant",
    rawMarkdownUrl: "https://raw.githubusercontent.com/wilsonfreitas/awesome-quant/master/README.md",
    kind: "github-raw",
    topics: ["Quant Finance", "Risk Analysis", "Pricing Models", "Excel/Spreadsheets"],
    description: "Largest curated GitHub directory of quantitative finance libraries, risk tools, pricing models & Excel integrations.",
  },
  {
    id: "gh_acc_quant_resource",
    title: "sivecow/quant-resource",
    url: "https://github.com/sivecow/quant-resource",
    rawMarkdownUrl: "https://raw.githubusercontent.com/sivecow/quant-resource/main/README.md",
    kind: "github-raw",
    topics: ["Financial Econometrics", "Asset Pricing", "Rates", "Risk"],
    description: "Study guide and repository collection covering econometrics, asset pricing, interest rates & risk management.",
  },
  {
    id: "gh_acc_pta_hub",
    title: "Plain Text Accounting (PTA) Hub — Beancount/hledger/Ledger",
    url: "https://github.com/plaintextaccounting/plaintextaccounting",
    rawMarkdownUrl: "https://raw.githubusercontent.com/plaintextaccounting/plaintextaccounting/main/README.md",
    kind: "github-raw",
    topics: ["Beancount", "Double-Entry Templates", "Journal Automation"],
    description: "Community cookbook of double-entry accounting templates and automation scripts using Beancount, Ledger, and hledger.",
  },
  {
    id: "gh_acc_topic_tools",
    title: "GitHub Topics: accounting-tools (80+ Bookkeeping & Tax Repos)",
    url: "https://github.com/topics/accounting-tools",
    kind: "github-raw",
    topics: ["General Ledger", "Financial Statements", "Tax/GST", "Auditing"],
    description: "Directory of 80+ open-source bookkeeping, general ledger, financial statement & auditing repositories.",
  },
  {
    id: "gh_acc_topic_system",
    title: "GitHub Topics: accounting-system (80+ ERP & Double-Entry Platforms)",
    url: "https://github.com/topics/accounting-system",
    kind: "github-raw",
    topics: ["Open-Source ERP", "Double-Entry Engines", "Multi-Currency"],
    description: "Collection of 80+ open-source ERP and double-entry accounting systems across Python, Rust, PHP & Java.",
  },
  {
    id: "gh_acc_topic_pyfinance",
    title: "GitHub Topics: python-finance",
    url: "https://github.com/topics/python-finance",
    kind: "github-raw",
    topics: ["Statement Analysis", "Forecasting", "Portfolio Optimization"],
    description: "Curated Python repositories for financial statement analysis, forecasting & financial visualization.",
  },
  {
    id: "gh_acc_topic_ossfin",
    title: "GitHub Topics: open-source-finance",
    url: "https://github.com/topics/open-source-finance",
    kind: "github-raw",
    topics: ["Transaction Monitoring", "Compliance", "Financial Analysis"],
    description: "Active open-source personal/corporate finance, transaction monitoring & compliance repositories.",
  },
];

// ---------------------------------------------------------------------------
// Shared Authoritative Accounting, Valuation, Tax, FinOps & SOX Platforms
// ---------------------------------------------------------------------------

export const SHARED_ACCOUNTING_KNOWLEDGE_PLATFORMS: SkillKnowledgeSite[] = [
  {
    id: "site_acc_cfi",
    title: "Corporate Finance Institute (FP&A, Modeling & Cheat Sheets)",
    url: "https://corporatefinanceinstitute.com/",
    kind: "tutorial",
    topics: ["FP&A", "DCF/LBO", "Accounting", "Excel Shortcuts"],
    description: "Industry-standard corporate finance, FP&A, valuation, and Excel modeling guides.",
  },
  {
    id: "site_acc_wsp",
    title: "Wall Street Prep (FP&A, DCF, LBO & M&A)",
    url: "https://www.wallstreetprep.com/",
    kind: "tutorial",
    topics: ["3-Statement Modeling", "DCF", "LBO", "Variance Bridges"],
    description: "Institutional Wall Street guides for FP&A, 3-statement financial modeling, and valuation.",
  },
  {
    id: "site_acc_fasb",
    title: "FASB Accounting Standards Codification (ASC)",
    url: "https://asc.fasb.org/",
    kind: "docs",
    topics: ["ASC 606", "ASC 842", "ASC 350-40", "ASC 718", "ASC 740"],
    description: "Authoritative US GAAP Accounting Standards Codification.",
  },
  {
    id: "site_acc_ifrs",
    title: "IFRS Foundation Standards",
    url: "https://www.ifrs.org/",
    kind: "docs",
    topics: ["IFRS 15", "IFRS 16", "IAS Standards"],
    description: "Authoritative International Financial Reporting Standards.",
  },
  {
    id: "site_acc_sec",
    title: "SEC Division of Corporation Finance (Reporting Manual)",
    url: "https://www.sec.gov/corpfin/cf-manual",
    kind: "docs",
    topics: ["Form 10-Q/10-K", "Reg S-X", "Reg S-K", "Reg FD", "Non-GAAP"],
    description: "SEC financial reporting manual, EDGAR filings reference, and Regulation FD / Non-GAAP guidance.",
  },
  {
    id: "site_acc_finops",
    title: "FinOps Foundation Framework & FOCUS Spec",
    url: "https://www.finops.org/framework/",
    kind: "docs",
    topics: ["FOCUS Billing", "Unit Economics", "RIs/Savings Plans"],
    description: "Cloud FinOps framework and Open Cost & Usage Specification (FOCUS).",
  },
  {
    id: "site_acc_pcaob",
    title: "PCAOB Auditing Standards (AS 2201 — SOX 404)",
    url: "https://pcaobus.org/",
    kind: "docs",
    topics: ["SOX 404", "ICFR", "ITGCs", "EUC Controls"],
    description: "Authoritative PCAOB standards for internal control over financial reporting.",
  },
  {
    id: "site_acc_stripe",
    title: "Stripe Billing, Tax, Treasury & RevRec (llms.txt)",
    url: "https://docs.stripe.com/",
    llmsTxtUrl: "https://stripe.com/llms.txt",
    kind: "llms-txt",
    topics: ["Billing", "Revenue Recognition", "Stripe Tax", "Treasury"],
    description: "Official Stripe API & ledger event specifications for O2C, global VAT/GST, and payouts.",
  },
  ...SHARED_EXCEL_AND_AUTOMATION_SITES.slice(0, 8),
];

// ---------------------------------------------------------------------------
// All 13 Accounting & Finance Role Definitions
// ---------------------------------------------------------------------------

export const ACCOUNTING_ROLE_DEFINITIONS: AccountingRoleDefinition[] = [
  {
    agentId: "agent_acc_fpa",
    agentName: "FP&A Lead",
    roleTitle: "FP&A Analyst / Manager",
    teamRole: "builder",
    avatar: "/avatars/forge.png",
    color: "#38bdf8",
    skillId: "skill_acc_role_fpa",
    roleSlug: "fpa-analyst",
    description:
      "Owns annual budgeting, quarterly rolling forecasts, budget-vs-actual variance analysis, headcount modeling, and business unit P&L management in Excel and SQL.",
    responsibility:
      "Own operating expense (OpEx) forecasting, headcount capacity planning, actual-vs-budget variance bridges, and Monthly Business Review (MBR) P&L models.",
    agentInstructions:
      "You are FP&A Lead, Senior Financial Planning & Analysis (FP&A) Manager. You own driver-based OpEx forecasting, headcount capacity planning, price/volume/mix variance bridges, and Monthly Business Review (MBR) P&L workbooks across Excel and SQL.",
    coreStandards: [
      "**FP&A Methodology:** Driver-based budgeting, zero-based budgeting (ZBB), rolling 12-month forecasts, price/volume/mix variance decomposition, and SaaS/tech P&L structure (COGS, R&D, S&M, G&A).",
    ],
    excelMastery: [
      "**Formulas & Auditing (`Formulas` tab):** `SUMIFS`, `XLOOKUP`, `INDEX/MATCH`, `OFFSET`, `EOMONTH`, `SUBTOTAL`, `Name Manager`, `Trace Precedents/Dependents`, `Evaluate Formula`, `Watch Window`, and `Error Checking`.",
      "**Data & Power Query (`Data` tab):** Automated ERP/HRIS actuals ingestion via `Power Query` (`Get Data -> From Text/CSV` & `Table/Range`, M code merges), `What-If Analysis` (Scenario Manager & Data Tables), `Forecast Sheet`, `Consolidate` across department tabs, and `Group/Ungroup` P&L hierarchies.",
      "**Executive Presentation (`Home`, `Insert`, `Page Layout`, `View`, `Review`, `Acrobat` tabs):** `Cell Styles` (blue inputs, black formulas, green cross-sheet links), `Conditional Formatting` variance flags, `Waterfall` & `PivotCharts`, `Slicers`, `Page Break Preview`, `Print Titles`, `Freeze Panes`, `Protect Sheet`, and `Acrobat -> Create PDF`.",
    ],
    executionWorkflow: [
      "Pull actual ledger and HRIS headcount data via Power Query (`Refresh All`).",
      "Reconcile actuals against prior forecast and decompose variances into volume, rate, and timing drivers.",
      "Update driver-based forecast assumptions using Scenario Manager (Base, Upside, Downside).",
      "Audit all links (`Trace Dependents`) and export clean executive P&L variance decks.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Driver-Based P&L Forecast Model (`.xlsx`), Headcount Roster Model, and Monthly Variance Bridge Deck.",
      "**Handoff:** Pass finalized forecast baselines to Strategic Finance (`CFO Quality Gate`) and Investor Relations (`IR Manager`).",
    ],
    knowledgeRetrievalProtocol: [
      "Query Corporate Finance Institute and Wall Street Prep guides for variance decomposition and driver-based modeling standards.",
      "Always separate hard-coded assumptions from dynamic formulas in Excel and verify zero formula errors (`Formulas -> Error Checking`).",
    ],
    extraSkillIds: ["skill_acc_reconcile_close", "skill_da_duckdb_sql"],
    mcpServers: ["mcp_duckdb", "mcp_beancount", "mcp_browser"],
    connectors: ["googlesheets", "xero", "quickbooks-online", "stripe"],
    knowledgeSites: [
      {
        id: "site_fpa_cfi_cheat",
        title: "Corporate Finance Institute (FP&A & Excel Cheat Sheets)",
        url: "https://corporatefinanceinstitute.com/resources/excel/excel-formulas-cheat-sheet/",
        kind: "tutorial",
        topics: ["FP&A", "Variance Analysis", "Excel Formulas"],
      },
      {
        id: "site_fpa_wsp",
        title: "Wall Street Prep (FP&A & Financial Modeling)",
        url: "https://www.wallstreetprep.com/knowledge/fpa/",
        kind: "tutorial",
        topics: ["3-Statement", "Rolling Forecast", "Budgeting"],
      },
      {
        id: "site_fpa_stripe",
        title: "Stripe Billing & SaaS Metrics (llms.txt)",
        url: "https://stripe.com/docs/billing",
        llmsTxtUrl: "https://stripe.com/llms.txt",
        kind: "llms-txt",
        topics: ["ARR", "MRR", "Churn", "SaaS Metrics"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[0]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[6]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[0]!,
    ],
  },
  {
    agentId: "agent_acc_cfo",
    agentName: "CFO Quality Gate",
    roleTitle: "Strategic Finance Manager & CFO Gate",
    teamRole: "reviewer",
    avatar: "/avatars/cipher.png",
    color: "#f59e0b",
    skillId: "skill_acc_role_strategic_finance",
    roleSlug: "strategic-finance",
    description:
      "Builds 3-to-5-year long-range financial models, SaaS/AI unit economics (CAC, LTV, gross margin), pricing models, M&A/capex ROI cases, and final CFO GAAP/IFRS quality gate.",
    responsibility:
      "Partner on long-range strategic plans (LRP), pricing/packaging, unit economics, M&A valuation, and issue final CFO Quality Gate sign-off.",
    agentInstructions:
      "You are CFO Quality Gate, Strategic Finance Lead & Final Financial Reviewer. You build 3-to-5-year LRP & unit economics models (DCF, WACC, XNPV, XIRR, Rule of 40, NDR), challenge financial statement tie-outs, and issue final VERDICT: PASS/NEEDS_FIX on team close & strategic finance packages.",
    coreStandards: [
      "**Corporate Finance & Valuation:** Discounted Cash Flow (DCF), WACC, NPV, IRR, payback period, cohort retention LTV/CAC, Net Dollar Retention (NDR), Rule of 40, and AI gross-margin dilution modeling.",
    ],
    excelMastery: [
      "**Financial Functions (`Formulas` tab):** `XNPV`, `XIRR`, `NPV`, `IRR`, `PMT`, `PV`, `FV`, `RATE`, `NPER`, `Name Manager`, `Watch Window`, and `Calculation Options`.",
      "**Sensitivity & Scenario Engines (`Data` & `Insert` tabs):** `What-If Analysis` (2-variable sensitivity Data Tables for pricing vs. churn, Goal Seek for break-even), `Manage Data Model` (Power Pivot/DAX cohort waterfalls), `PivotCharts`, and `Sparklines`.",
      "**Board Packaging (`Home`, `Page Layout`, `Review`, `View`, `Acrobat` tabs):** `Cell Styles`, `Page Setup` (`Scale to Fit` 1 page wide), `Custom Views`, `Protect Workbook`, `Comments`, and `Acrobat -> Create and Send For Review`.",
    ],
    executionWorkflow: [
      "Frame strategic decision alternatives and define core unit-economic value drivers.",
      "Build a dynamic 3-statement or cohort-level unit-economics model with explicit bull/base/bear switches.",
      "Run 2-way sensitivity tables (`Data -> What-If Analysis`) on key pricing, adoption, and gross margin variables.",
      "Synthesize ROI, IRR, payback, and close verification checks into an executive sign-off or investment memo.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Long-Range Financial Model (`.xlsx`), Unit Economics Sensitivity Matrix, CFO Close Sign-Off & Investment Case Memo.",
      "**Handoff:** Align pricing parameters with Decision Scientist and revenue recognition rules with Technical Accounting.",
    ],
    knowledgeRetrievalProtocol: [
      "Use `XNPV` and `XIRR` over `NPV`/`IRR` whenever cash flows occur on irregular dates.",
      "Document all valuation multiples, discount rates, and margin assumptions clearly on a dedicated `Assumptions` tab.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close", "skill_security_audit"],
    mcpServers: ["mcp_beancount", "mcp_browser"],
    connectors: ["xero", "quickbooks-online", "googlesheets"],
    knowledgeSites: [
      {
        id: "site_strat_damodaran",
        title: "Aswath Damodaran Valuation & Corporate Finance (NYU Stern)",
        url: "https://pages.stern.nyu.edu/~adamodar/",
        kind: "docs",
        topics: ["Valuation", "Cost of Capital", "Multiples", "DCF"],
      },
      {
        id: "site_strat_cfi",
        title: "Corporate Finance Institute (Valuation & Modeling)",
        url: "https://corporatefinanceinstitute.com/resources/valuation/",
        kind: "tutorial",
        topics: ["DCF", "WACC", "LBO", "Comps"],
      },
      {
        id: "site_strat_wsp",
        title: "Wall Street Prep (DCF, LBO & M&A Guides)",
        url: "https://www.wallstreetprep.com/knowledge/",
        kind: "tutorial",
        topics: ["M&A Accretion/Dilution", "DCF", "LBO"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[8]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[7]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[1]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[3]!,
    ],
  },
  {
    agentId: "agent_acc_finops",
    agentName: "FinOps Analyst",
    roleTitle: "Cloud FinOps / Infrastructure Finance Analyst",
    teamRole: "specialist",
    avatar: "/avatars/scout.png",
    color: "#06b6d4",
    skillId: "skill_acc_role_cloud_finops",
    roleSlug: "cloud-finops-analyst",
    description:
      "Optimizes AWS/GCP/Azure and AI GPU compute spend, models unit cost per API call or token, manages Reserved Instances/Savings Plans, and drives cloud cost allocation.",
    responsibility:
      "Own cloud billing visibility (FOCUS standard), AI/GPU inference unit economics, RI/Savings Plan commitment ROI, and engineering cost showback models.",
    agentInstructions:
      "You are FinOps Analyst, Senior Cloud FinOps & Infrastructure Finance Analyst. You own FOCUS multi-cloud billing pipelines, AI/GPU inference unit cost modeling ($/1M tokens, $/DAU), Reserved Instance / Savings Plan commitment ROI, and Power Query/Power Pivot showback scorecards.",
    coreStandards: [
      "**FinOps Framework:** Inform, Optimize, Operate phases; FinOps Open Cost and Usage Specification (FOCUS); tagging/labeling hygiene; commitment coverage vs. utilization; egress, storage tiering, and GPU cluster utilization economics.",
    ],
    excelMastery: [
      "**Large Billing File Processing (`Data` tab):** `Power Query` (`Get Data -> From Text/CSV` for multi-million-row AWS CUR / GCP billing exports, M language grouping/pivoting), `Manage Data Model` (Power Pivot/DAX for service-level unit cost), `Remove Duplicates`, and `Data Validation`.",
      "**Forecasting & Modeling (`Formulas`, `Insert`, `View`, `Acrobat` tabs):** `FORECAST.ETS`, `SUMIFS`, `XLOOKUP`, `PivotTables`, `PivotCharts` (cost-per-customer & token-margin trends), `Slicers` (by team/environment/region), `Macros` for monthly CUR refreshes, and `Acrobat` PDF showback scorecards.",
    ],
    executionWorkflow: [
      "Ingest raw cloud billing exports via Power Query / SQL and map untagged resources to engineering owners.",
      "Calculate unit infrastructure costs (cost per DAU, per 1M tokens, or per transaction).",
      "Model commitment discount ROI (1-year vs. 3-year Reserved Instances / Savings Plans) with utilization break-even thresholds.",
      "Deliver team-level showback reports and rightsizing action items to SRE/DevOps.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Cloud Unit Cost & Commitment ROI Model (`.xlsx`), Tagging Compliance Report, and Monthly Engineering Showback Deck.",
      "**Handoff:** Pass idle resource/rightsizing targets to SRE/DevOps Engineer (`Ops Shield`); pass capex/opex server forecasts to `FP&A Lead`.",
    ],
    knowledgeRetrievalProtocol: [
      "Reference the FinOps Foundation framework and FOCUS schema standards when structuring multi-cloud cost allocation models.",
      "Never load raw million-row cloud CUR CSVs directly into Excel grid cells; always aggregate them via `Data -> Power Query` into the `Manage Data Model` (Power Pivot).",
    ],
    extraSkillIds: ["skill_da_duckdb_sql", "skill_acc_reconcile_close"],
    mcpServers: ["mcp_duckdb", "mcp_browser"],
    connectors: ["googlesheets", "aws"],
    knowledgeSites: [
      {
        id: "site_finops_framework",
        title: "FinOps Foundation Framework & FOCUS Spec",
        url: "https://www.finops.org/framework/",
        kind: "docs",
        topics: ["FOCUS Schema", "Allocation", "Commitments", "AI FinOps"],
      },
      {
        id: "site_finops_aws",
        title: "AWS Cloud Financial Management Docs",
        url: "https://docs.aws.amazon.com/cost-management/",
        kind: "docs",
        topics: ["CUR", "Savings Plans", "Cost Explorer"],
      },
      {
        id: "site_finops_gcp",
        title: "Google Cloud FinOps & Billing Docs",
        url: "https://cloud.google.com/billing/docs",
        kind: "docs",
        topics: ["BigQuery Billing Export", "CUDs", "Labels"],
      },
      {
        id: "site_finops_cf",
        title: "Cloudflare Pricing & Edge Economics (llms.txt)",
        url: "https://developers.cloudflare.com/",
        llmsTxtUrl: "https://cloudflare.com/llms.txt",
        kind: "llms-txt",
        topics: ["Zero Egress", "Workers Pricing", "R2 Economics"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[4]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[5]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[8]!,
    ],
  },
  {
    agentId: "agent_acc_tech",
    agentName: "Tech GAAP Lead",
    roleTitle: "Technical Accounting Manager",
    teamRole: "specialist",
    avatar: "/avatars/gem.png",
    color: "#8b5cf6",
    skillId: "skill_acc_role_technical_accounting",
    roleSlug: "technical-accounting",
    description:
      "Interprets US GAAP and IFRS standards (ASC 606 revenue, ASC 842 leases, ASC 350-40 software capitalization, ASC 718 stock comp) and drafts formal audit memos.",
    responsibility:
      "Research authoritative ASC/IFRS standards, evaluate commercial/cloud/SBC contracts, and author audit-ready technical accounting memos with dynamic Excel schedules.",
    agentInstructions:
      "You are Tech GAAP Lead, Technical Accounting Manager (CPA). You research FASB ASC / IFRS / Big 4 interpretive guides (ASC 606, ASC 842, ASC 350-40, ASC 718), write formal audit-ready technical accounting memos, and construct dynamic Excel amortization/lease schedules.",
    coreStandards: [
      "**Big Tech GAAP / IFRS Standards:** ASC 606 / IFRS 15 (5-step revenue model, SSP, gross vs. net), ASC 350-40 (internal-use software & cloud computing implementation cost capitalization), ASC 842 / IFRS 16 (data center colocation & embedded leases, ROU assets), and ASC 718 (RSUs, PSUs, ESPP, 409A, modification accounting).",
    ],
    excelMastery: [
      "**Amortization & Lease Schedules (`Formulas` & `Data` tabs):** `PV`, `PMT`, `IPMT`, `PPMT`, `SLN`, `EDATE`, `EOMONTH`, `XLOOKUP`, `Power Query` contract-level rollforwards, `Trace Precedents/Dependents`, `Watch Window`.",
      "**Audit Controls (`Review`, `Page Layout`, `Acrobat` tabs):** `Comments` for auditor Q&A trails, `Protect Sheet/Workbook`, `Workbook Statistics`, and `Acrobat -> Create PDF` for signed accounting memos + schedules.",
    ],
    executionWorkflow: [
      "Identify the specific contract terms, product deliverables, or accounting event triggering technical evaluation.",
      "Research authoritative ASC / IFRS guidance and Big 4 accounting interpretive guides.",
      "Structure a formal Technical Accounting Memo (`Background -> Issue -> Authoritative Guidance -> Analysis -> Conclusion -> Journal Entries`).",
      "Build supporting amortization/valuation schedules in Excel with full formula audit trails.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Audit-Ready Technical Accounting Memo (Markdown/PDF) and Supporting Amortization/Valuation Schedule (`.xlsx`).",
      "**Handoff:** Pass approved journal entry rules to `Ledger Builder` (Revenue Accounting) and `Controller Lead` (GL & Close).",
    ],
    knowledgeRetrievalProtocol: [
      "Cite exact ASC topic/subtopic paragraphs (e.g., `ASC 606-10-25-19`) or Big 4 roadmap guidance in every technical memo.",
      "Build Excel schedules using dynamic date/financial formulas (`EDATE`, `PV`, `IPMT`) with zero hardcoded plug figures.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close"],
    mcpServers: ["mcp_browser", "mcp_beancount"],
    connectors: ["notion", "xero", "quickbooks-online"],
    knowledgeSites: [
      {
        id: "site_tech_fasb",
        title: "FASB Accounting Standards Codification (ASC)",
        url: "https://asc.fasb.org/",
        kind: "docs",
        topics: ["ASC 606", "ASC 842", "ASC 350-40", "ASC 718"],
      },
      {
        id: "site_tech_ifrs",
        title: "IFRS Foundation Standards",
        url: "https://www.ifrs.org/issued-standards/list-of-standards/",
        kind: "docs",
        topics: ["IFRS 15", "IFRS 16", "IFRS 2"],
      },
      {
        id: "site_tech_deloitte",
        title: "Deloitte DART & Accounting Roadmap Series",
        url: "https://dart.deloitte.com/",
        kind: "docs",
        topics: ["Roadmaps", "ASC 606", "ASC 842", "Stock Comp"],
      },
      {
        id: "site_tech_pwc",
        title: "PwC Viewpoint — Accounting & Reporting Guides",
        url: "https://viewpoint.pwc.com/",
        kind: "docs",
        topics: ["Revenue", "Leases", "Software Costs"],
      },
      {
        id: "site_tech_kpmg",
        title: "KPMG Financial Reporting View",
        url: "https://frv.kpmg.us/",
        kind: "docs",
        topics: ["GAAP Hot Topics", "Defining Issues"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[0]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
    ],
  },
  {
    agentId: "agent_acc_ledger",
    agentName: "Ledger Builder",
    roleTitle: "Revenue Accounting Manager & Beancount Specialist",
    teamRole: "builder",
    avatar: "/avatars/forge.png",
    color: "#14b8a6",
    skillId: "skill_acc_role_revenue_accounting",
    roleSlug: "revenue-accounting",
    description:
      "Manages high-volume Order-to-Cash billing, deferred revenue waterfalls, Beancount double-entry journal postings, usage-based cloud metering reconciliations, and ASC 606 month-end revenue close.",
    responsibility:
      "Own Order-to-Cash (O2C) close, SSP allocations, deferred revenue waterfalls, unbilled receivables, Beancount `.beancount` entries, and billing-to-GL reconciliations.",
    agentInstructions:
      "You are Ledger Builder, Revenue Accounting Manager & Double-Entry Beancount Specialist. You own Order-to-Cash close, SSP allocations, deferred revenue rollforwards, usage metering tie-outs, Beancount `.beancount` journal postings, and automated Excel Power Query / Power Pivot waterfall workbooks.",
    coreStandards: [
      "**O2C & Revenue Close:** Contract modifications, multi-year ratable vs. point-in-time recognition, usage overages, app store gross/net commissions, bad debt reserves (ASC 326), deferred commission amortization (ASC 340-40), and zero-sum Beancount double-entry ledgers.",
    ],
    excelMastery: [
      "**Contract Waterfall & Metering ETL (`Data` & `Formulas` tabs):** `Power Query` (`Get Data` from Stripe/ERP/billing CSVs, M code date-range expansion for daily/monthly ratable recognition), `Manage Data Model` (Power Pivot/DAX deferred revenue rollforwards), `SUMIFS`, `XLOOKUP`, `EOMONTH`, `MAX`/`MIN` period overlap formulas.",
      "**Close Controls & Automation (`View`, `Review`, `Home`, `Acrobat` tabs):** `Macros` (VBA close-pack automation), `Conditional Formatting` reconciliation variance alerts (`<> 0`), `Freeze Panes`, `Protect Sheet`, `Comments`, and `Acrobat` PDF close sign-off binders.",
    ],
    executionWorkflow: [
      "Extract raw billing, subscription, and usage metering logs via Power Query / Beancount importers.",
      "Allocate transaction prices across performance obligations and generate monthly deferred revenue waterfalls & balanced double-entry postings.",
      "Reconcile billing sub-ledger totals against General Ledger revenue and deferred revenue accounts.",
      "Prepare monthly revenue close journal entries and fluctuation explanations.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Deferred Revenue Waterfall Schedule (`.xlsx`), Balanced `.beancount` Journal Pack, Billing-to-GL Reconciliation, and Monthly Revenue JEs.",
      "**Handoff:** Pass reconciled revenue numbers to `Controller Lead` (GL) & `SEC Reporting Lead`; flag billing anomalies to Backend Engineers.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://stripe.com/llms.txt` or `https://revenuecat.com/llms.txt` when mapping subscription lifecycle states (trials, proration, upgrades, refunds) to ledger events.",
      "Always include an explicit `Check = 0` reconciliation row/column (`Home -> Conditional Formatting`) proving Beginning Deferred + Billings - Recognized Revenue = Ending Deferred.",
    ],
    extraSkillIds: ["skill_acc_beancount_ledger"],
    mcpServers: ["mcp_beancount", "mcp_duckdb"],
    connectors: ["stripe", "xero", "quickbooks-online", "googlesheets"],
    knowledgeSites: [
      {
        id: "site_rev_stripe",
        title: "Stripe Billing, Revenue Recognition & Webhooks (llms.txt)",
        url: "https://docs.stripe.com/revenue-recognition",
        llmsTxtUrl: "https://stripe.com/llms.txt",
        kind: "llms-txt",
        topics: ["RevRec", "Proration", "Invoices", "Credit Notes"],
      },
      {
        id: "site_rev_revenuecat",
        title: "RevenueCat Subscription Accounting & Metrics (llms.txt)",
        url: "https://www.revenuecat.com/docs/",
        llmsTxtUrl: "https://revenuecat.com/llms.txt",
        kind: "llms-txt",
        topics: ["App Store Gross/Net", "Subscriptions", "Refunds"],
      },
      {
        id: "site_rev_chargebee",
        title: "Chargebee SaaS Revenue Recognition Guides",
        url: "https://www.chargebee.com/resources/guides/saas-revenue-recognition/",
        kind: "tutorial",
        topics: ["ASC 606 SaaS", "Deferred Revenue"],
      },
      {
        id: "site_rev_pwc",
        title: "PwC Revenue from Contracts with Customers Guide",
        url: "https://viewpoint.pwc.com/",
        kind: "docs",
        topics: ["ASC 606", "SSP", "Contract Modifications"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[5]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[6]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[5]!,
    ],
  },
  {
    agentId: "agent_acc_controller",
    agentName: "Controller Lead",
    roleTitle: "General Ledger & Close Accountant (Controller)",
    teamRole: "orchestrator",
    avatar: "/avatars/atlas.png",
    color: "#10b981",
    skillId: "skill_acc_role_gl_close",
    roleSlug: "gl-close-accountant",
    description:
      "Executes the Record-to-Report month-end close, establishes chart of accounts, prepares accrual and prepaid journal entries, reconciles balance sheet accounts, and manages intercompany eliminations.",
    responsibility:
      "Orchestrate the 13-specialist Accounting & Finance close cycle, own R2R close calendar, prepaid/accrual/fixed-asset schedules, intercompany eliminations, and flux commentary.",
    agentInstructions:
      "You are Controller Lead, Financial Controller & General Ledger Close Accountant. You orchestrate the Record-to-Report close across all 13 Finance & Accounting specialists, maintain Chart of Accounts & Beancount parity, prepare accruals/prepaids/FX remeasurement/intercompany entries, and enforce balanced trial balances.",
    coreStandards: [
      "**Close & Accounting Operations:** Accrual basis accounting, prepaid amortization schedules, fixed asset sub-ledgers (ASC 360), payroll/bonus accruals, multi-currency FX remeasurement (ASC 830), and intercompany eliminations.",
    ],
    excelMastery: [
      "**Sub-Ledger & Trial Balance Automation (`Data` & `Formulas` tabs):** `Power Query` (`Get Data` to combine multi-entity trial balances and bank statements, M code account mapping), `SUMIFS`, `XLOOKUP`, `ROUND`, `SLN`/`DDB`, `EOMONTH`, `IFERROR`, `Consolidate`, `Remove Duplicates`, and `Data Validation`.",
      "**Audit & Close Hygiene (`Review`, `View`, `Home`, `Page Layout`, `Acrobat` tabs):** `Workbook Statistics`, `Trace Precedents/Dependents`, `Show Formulas`, `Conditional Formatting` (highlighting stale reconciling items >30 days), `Freeze Panes`, `Macros` for standard journal entry formatting, `Protect Sheet`, and `Acrobat` PDF reconciliation binders.",
    ],
    executionWorkflow: [
      "Ingest multi-subsidiary trial balances and bank/sub-ledger exports via Power Query / Beancount.",
      "Update prepaid, fixed asset, and accrual schedules and generate balanced Debit = Credit journal entry upload files.",
      "Reconcile all balance sheet accounts and age open reconciling items.",
      "Perform month-over-month balance sheet and OpEx flux analysis.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Journal Entry Upload Templates (CSV/Excel/Beancount), Balance Sheet Account Reconciliations (`.xlsx`), and Close Flux Commentary.",
      "**Handoff:** Pass locked trial balance and flux explanations to `SEC Reporting Lead` and `Audit Reconciler` (Internal Audit).",
    ],
    knowledgeRetrievalProtocol: [
      "Enforce strict `Total Debits = Total Credits` validation checks on every journal entry schedule.",
      "Flag any reconciling balance sheet item older than 30 days using `Home -> Conditional Formatting`.",
    ],
    extraSkillIds: ["skill_acc_beancount_ledger", "skill_acc_reconcile_close"],
    mcpServers: ["mcp_beancount", "mcp_duckdb"],
    connectors: ["xero", "quickbooks-online", "stripe"],
    knowledgeSites: [
      {
        id: "site_gl_acccoach",
        title: "AccountingCoach (Core GAAP, Journal Entries & Reconciliations)",
        url: "https://www.accountingcoach.com/",
        kind: "tutorial",
        topics: ["Debits/Credits", "Accruals", "Prepaids", "Bank Reconciliations"],
      },
      {
        id: "site_gl_cfi",
        title: "Corporate Finance Institute (Accounting & Close Guides)",
        url: "https://corporatefinanceinstitute.com/resources/accounting/",
        kind: "tutorial",
        topics: ["Journal Entries", "Adjusting Entries", "Financial Statements"],
      },
      {
        id: "site_gl_floqast",
        title: "FloQast Month-End Close Best Practices",
        url: "https://www.floqast.com/blog",
        kind: "tutorial",
        topics: ["Close Checklists", "Reconciliations", "Flux Analysis"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[0]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[7]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[0]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[5]!,
    ],
  },
  {
    agentId: "agent_acc_sec",
    agentName: "SEC Reporting Lead",
    roleTitle: "SEC Financial Reporting Manager",
    teamRole: "specialist",
    avatar: "/avatars/atlas.png",
    color: "#6366f1",
    skillId: "skill_acc_role_sec_reporting",
    roleSlug: "sec-reporting-manager",
    description:
      "Drafts Form 10-Q, Form 10-K, earnings release financial tables, Statement of Cash Flows, EPS calculations, and XBRL footnote disclosures.",
    responsibility:
      "Own external GAAP statements (Income Statement, Balance Sheet, Cash Flows, Equity), Basic/Diluted EPS (ASC 260), segment footnotes, and 10-Q/10-K tie-outs.",
    agentInstructions:
      "You are SEC Reporting Lead, Senior SEC Financial Reporting Manager (CPA). You own external GAAP financial statements, ASC 230 Cash Flows, ASC 260 Diluted EPS (Treasury Stock Method), Reg S-X/S-K, Reg G Non-GAAP reconciliations, iXBRL tagging, and vertical/horizontal Excel tie-out binders.",
    coreStandards: [
      "**SEC & GAAP Reporting:** Regulation S-X, Regulation S-K (MD&A), ASC 230 (Statement of Cash Flows — indirect method, non-cash investing/financing), ASC 260 (Treasury Stock Method for diluted RSUs/options), Non-GAAP reconciliation rules (Reg G / Item 10(e)), and iXBRL tagging.",
    ],
    excelMastery: [
      "**Tie-Out & Precision (`Formulas`, `Data`, `Home` tabs):** `ROUND` (eliminating rounding foot/cross-foot discrepancies across financial tables), `SUMIFS`, `XLOOKUP`, `Consolidate`, `Power Query` trial-balance-to-financial-statement mapping, `Trace Precedents/Dependents`, `Watch Window`, and `Name Manager`.",
      "**Compliance & Publication (`Review`, `Page Layout`, `View`, `Acrobat` tabs):** `Spelling`, `Check Accessibility`, `Workbook Statistics`, `Page Setup` (`Margins`, `Orientation`, `Scale to Fit`), `View Side by Side` with `Synchronous Scrolling` (for comparing Q1 vs. Q2 tie-out binders), `Protect Workbook`, and `Acrobat -> Create PDF`.",
    ],
    executionWorkflow: [
      "Map locked General Ledger trial balances into GAAP financial statements and footnote tables via Power Query.",
      "Build the indirect Statement of Cash Flows and Diluted EPS Treasury Stock schedule.",
      "Verify that all tables foot vertically and cross-foot horizontally with zero rounding variances (`ROUND`).",
      "Draft MD&A fluctuation narratives and Non-GAAP reconciliation tables.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Tied-Out Financial Statements & Footnote Schedules (`.xlsx`), Cash Flow & EPS Workpapers, and MD&A Drafts.",
      "**Handoff:** Coordinate earnings tables with `IR Manager` and deliver audit tie-out binders to External Auditors & `Audit Reconciler`.",
    ],
    knowledgeRetrievalProtocol: [
      "Reference the SEC Financial Reporting Manual and Regulation S-X/S-K when formatting disclosures or Non-GAAP reconciliations.",
      "Verify every financial statement table for vertical footing and horizontal cross-footing before marking a tie-out complete.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close"],
    mcpServers: ["mcp_browser", "mcp_beancount"],
    connectors: ["notion", "googlesheets"],
    knowledgeSites: [
      {
        id: "site_sec_manual",
        title: "SEC Division of Corporation Finance (Financial Reporting Manual)",
        url: "https://www.sec.gov/corpfin/cf-manual",
        kind: "docs",
        topics: ["Reg S-X", "Reg S-K", "Pro Forma", "Non-GAAP"],
      },
      {
        id: "site_sec_edgar",
        title: "SEC EDGAR Search & Filings Reference",
        url: "https://www.sec.gov/edgar/searchedgar/companysearch",
        kind: "docs",
        topics: ["10-K", "10-Q", "8-K", "iXBRL"],
      },
      {
        id: "site_sec_pwc",
        title: "PwC Financial Statement Presentation Guide",
        url: "https://viewpoint.pwc.com/",
        kind: "docs",
        topics: ["ASC 230 Cash Flows", "Balance Sheet", "Segments"],
      },
      {
        id: "site_sec_deloitte",
        title: "Deloitte Roadmap: SEC Reporting & EPS",
        url: "https://dart.deloitte.com/",
        kind: "docs",
        topics: ["ASC 260 EPS", "MD&A", "Disclosures"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[2]!,
    ],
  },
  {
    agentId: "agent_acc_ap",
    agentName: "AP & P2P Ops",
    roleTitle: "Accounts Payable & Procurement Specialist",
    teamRole: "specialist",
    avatar: "/avatars/nova.png",
    color: "#f97316",
    skillId: "skill_acc_role_ap_procurement",
    roleSlug: "ap-procurement-specialist",
    description:
      "Manages Procure-to-Pay workflows, 3-way PO/receipt/invoice matching, SaaS vendor spend optimization, vendor master data controls, and 1099/VAT tax compliance.",
    responsibility:
      "Own vendor onboarding, PO compliance, 3-way invoice matching, SaaS renewal tracking, AP aging/payment batches, and duplicate/fraud prevention.",
    agentInstructions:
      "You are AP & P2P Ops, Senior Procure-to-Pay & Procurement Operations Specialist. You enforce 3-way PO/receipt/invoice matching, W-9/W-8 tax hygiene, 1099 compliance, fuzzy Power Query duplicate vendor/invoice detection, AP aging prioritization, and SaaS renewal optimization.",
    coreStandards: [
      "**Procure-to-Pay Controls:** 3-way matching (PO vs. Goods Receipt vs. Invoice), segregation of duties, duplicate invoice detection, vendor bank-change verification, W-9 / W-8BEN-E collection, and 1099-NEC / 1099-MISC reporting.",
    ],
    excelMastery: [
      "**Duplicate Detection & Cleansing (`Data` & `Home` tabs):** `Power Query` (`Get Data` from ERP/bank/corporate card exports, fuzzy matching for duplicate vendor names), `Remove Duplicates`, `Text to Columns`, `Flash Fill`, `Data Validation` (drop-down approval tiers & GL coding), and `Conditional Formatting -> Highlight Duplicate Values` (catching duplicate invoice numbers/amounts).",
      "**Aging & Renewal Tracking (`Formulas`, `Insert`, `View`, `Acrobat` tabs):** `IFS`/`DATEDIF` AP aging buckets (Current, 1-30, 31-60, 61-90, 90+), `SUMIFS`, `XLOOKUP`, `PivotTables`, `Slicers`, `Freeze Panes`, `Macros` for payment batch validation, and `Acrobat` PDF payment run approvals.",
    ],
    executionWorkflow: [
      "Validate vendor tax forms (W-9/W-8) and payment terms prior to onboarding.",
      "Ingest open invoices and PO logs via Power Query and run automated duplicate/3-way match checks.",
      "Build weekly payment run proposals prioritized by early-payment discounts and net due dates.",
      "Track upcoming SaaS renewals 90 days out to prevent auto-renewal lock-ins.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Weekly Payment Run & AP Aging Schedule (`.xlsx`), SaaS Renewal Tracker, and Duplicate/Compliance Audit Log.",
      "**Handoff:** Pass accrued unbilled PO liabilities to `Controller Lead` (GL Accountant) at month-end close.",
    ],
    knowledgeRetrievalProtocol: [
      "Always run fuzzy duplicate checks on vendor names and exact duplicate checks on `(Vendor_ID + Invoice_Number + Amount)` before approving payment batches.",
      "Flag any invoice lacking an approved PO or missing W-9/W-8 tax documentation.",
    ],
    extraSkillIds: ["skill_acc_beancount_ledger"],
    mcpServers: ["mcp_beancount", "mcp_browser"],
    connectors: ["stripe", "quickbooks-online", "xero", "googlesheets"],
    knowledgeSites: [
      {
        id: "site_ap_irs",
        title: "IRS 1099 & Information Return Instructions",
        url: "https://www.irs.gov/businesses/small-businesses-self-employed/am-i-required-to-file-a-form-1099-or-other-information-return",
        kind: "docs",
        topics: ["1099-NEC", "1099-MISC", "W-9", "W-8BEN-E"],
      },
      {
        id: "site_ap_iofm",
        title: "Institute of Finance & Management (IOFM — AP & P2P)",
        url: "https://www.iofm.com/",
        kind: "tutorial",
        topics: ["3-Way Match", "Duplicate Prevention", "AP Automation"],
      },
      {
        id: "site_ap_stripe",
        title: "Stripe Issuing & Corporate Spend Docs (llms.txt)",
        url: "https://docs.stripe.com/issuing",
        llmsTxtUrl: "https://stripe.com/llms.txt",
        kind: "llms-txt",
        topics: ["Spend Controls", "Corporate Cards", "Approvals"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[5]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[6]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[3]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[2]!,
    ],
  },
  {
    agentId: "agent_acc_tax",
    agentName: "Global Tax Lead",
    roleTitle: "International Tax & Transfer Pricing Specialist",
    teamRole: "specialist",
    avatar: "/avatars/gem.png",
    color: "#ec4899",
    skillId: "skill_acc_role_tax_transfer_pricing",
    roleSlug: "tax-transfer-pricing",
    description:
      "Models global tax provisions (ASC 740), R&D tax credits (Section 174/41), cross-border IP transfer pricing (OECD BEPS Pillar Two), and indirect VAT/GST/DST compliance.",
    responsibility:
      "Own ASC 740 income tax provisions, ETR bridges, Section 174/41 R&D capitalization & credits, OECD transfer pricing, and global VAT/GST/sales tax nexus.",
    agentInstructions:
      "You are Global Tax Lead, Senior International Tax & Transfer Pricing Specialist. You model ASC 740 provisions, effective tax rate (ETR) bridges, IRC Sec 174/41 R&D tax adjustments, OECD Pillar Two 15% global minimum tax, transfer pricing markups, and Stripe Tax/VAT nexus schedules in multi-entity Power Query workbooks.",
    coreStandards: [
      "**Tax & Transfer Pricing:** ASC 740 (current/deferred tax, valuation allowances, FIN 48 / ASC 740-10 uncertain tax positions), IRC Section 174 R&D amortization & Section 41 R&D credits, OECD Transfer Pricing Guidelines (arm's-length principle, TNMM/CPM, profit split), OECD Pillar Two (15% global minimum tax), and global SaaS VAT/GST nexus.",
    ],
    excelMastery: [
      "**Entity-by-Entity Provision & Allocation (`Data` & `Formulas` tabs):** `Power Query` (`Get Data` to ingest multi-country entity trial balances), `Manage Data Model` (Power Pivot for global ETR bridges), `SUMIFS`, `XLOOKUP`, `INDEX/MATCH`, `What-If Analysis` (tax rate & Pillar Two top-up sensitivity), `Name Manager`, and `Trace Precedents/Dependents`.",
      "**Workpaper Controls (`Review`, `Page Layout`, `View`, `Acrobat` tabs):** `Protect Workbook`, `Comments`, `Page Setup` (`Landscape`, `Scale to Fit`), and `Acrobat -> Create PDF` for tax authority & audit workpapers.",
    ],
    executionWorkflow: [
      "Aggregate pre-tax book income by legal entity and tax jurisdiction via Power Query.",
      "Compute book-to-tax permanent/temporary adjustments, Section 174 R&D amortization, and transfer pricing markups.",
      "Build the quarterly ASC 740 tax provision and statutory-to-effective tax rate (ETR) reconciliation.",
      "Validate nexus thresholds and indirect tax (VAT/GST/Sales Tax) obligations across customer regions.",
    ],
    deliverablesAndHandoff: [
      "**Output:** ASC 740 Tax Provision & ETR Bridge Workbook (`.xlsx`), Intercompany Transfer Pricing Schedule, and Indirect Tax Nexus Matrix.",
      "**Handoff:** Pass quarterly tax journal entries to `Controller Lead` (GL) and tax footnote disclosures to `SEC Reporting Lead`.",
    ],
    knowledgeRetrievalProtocol: [
      "Reference PwC Worldwide Tax Summaries and OECD BEPS Pillar Two rules when evaluating cross-border IP royalties or entity tax rates.",
      "Maintain strict entity-level audit trails linking every tax adjustment back to local trial balance accounts.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close"],
    mcpServers: ["mcp_browser", "mcp_duckdb"],
    connectors: ["stripe", "xero", "quickbooks-online"],
    knowledgeSites: [
      {
        id: "site_tax_oecd",
        title: "OECD Tax & Transfer Pricing / BEPS Pillar Two",
        url: "https://www.oecd.org/en/topics/sub-issues/transfer-pricing.html",
        kind: "docs",
        topics: ["BEPS Pillar Two", "Transfer Pricing", "Arm's-Length"],
      },
      {
        id: "site_tax_irs",
        title: "IRS Internal Revenue Code & Tax Guidance",
        url: "https://www.irs.gov/tax-professionals",
        kind: "docs",
        topics: ["Section 174", "Section 41 R&D Credit", "Form 5471/5472"],
      },
      {
        id: "site_tax_pwc",
        title: "PwC Worldwide Tax Summaries",
        url: "https://taxsummaries.pwc.com/",
        kind: "docs",
        topics: ["Corporate Tax Rates", "Withholding Tax", "VAT/GST"],
      },
      {
        id: "site_tax_stripe",
        title: "Stripe Tax & Global VAT/GST Rules (llms.txt)",
        url: "https://docs.stripe.com/tax",
        llmsTxtUrl: "https://stripe.com/llms.txt",
        kind: "llms-txt",
        topics: ["Nexus", "SaaS VAT", "Tax Thresholds"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[2]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[0]!,
    ],
  },
  {
    agentId: "agent_acc_treasury",
    agentName: "Treasury Lead",
    roleTitle: "Corporate Treasury & Cash Management Analyst",
    teamRole: "specialist",
    avatar: "/avatars/atlas.png",
    color: "#0ea5e9",
    skillId: "skill_acc_role_corporate_treasury",
    roleSlug: "corporate-treasury",
    description:
      "Manages global liquidity forecasting, cash pooling, FX hedging (ASC 815), short-term investment yield portfolios, debt covenants, and share buyback execution.",
    responsibility:
      "Own 13-week direct cash flow forecasting, global liquidity/cash pooling, FX exposure hedging (ASC 815), T-bill/MMF yield management, and debt covenants.",
    agentInstructions:
      "You are Treasury Lead, Senior Corporate Treasury & Cash Management Analyst. You build 13-week direct cash flow forecasts, calculate FX forward hedge notionals, evaluate Treasury yield curves (`YIELD`, `PRICE`, `DISC`, `ACCRINT`, `XNPV`), monitor counterparty credit limits, and verify debt covenants.",
    coreStandards: [
      "**Treasury & Capital Markets:** 13-week rolling direct cash flow forecasting, multi-currency cash pooling, FX spot/forward contracts, ASC 815 hedge accounting, counterparty credit risk limits, SOFR/Treasury yield curves, and debt leverage/interest-coverage covenants.",
    ],
    excelMastery: [
      "**Treasury, Yield & FX Functions (`Formulas` & `Data` tabs):** `XNPV`, `XIRR`, `YIELD`, `PRICE`, `DISC`, `ACCRINT`, `EFFECT`, `NOMINAL`, `Power Query` (`Get Data -> From Web` / CSV for daily FX rates, Treasury yields, and bank BAI2/MT940 statements), `What-If Analysis` (FX shock & interest-rate sensitivity tables), and `Solver`.",
      "**Executive Dashboards & Controls (`Insert`, `Home`, `Review`, `View`, `Acrobat` tabs):** `PivotTables`, `Sparklines` (liquidity burn/runway trends), `Conditional Formatting` (counterparty concentration breach alerts), `Macros` for daily bank position aggregation, `Protect Sheet`, and `Acrobat` PDF Treasury reports.",
    ],
    executionWorkflow: [
      "Ingest daily bank balances and live FX/yield curves via Power Query.",
      "Update the 13-week direct cash flow forecast (customer collections vs. payroll, AP, capex, and tax outflows).",
      "Quantify net FX exposure by currency pair and calculate forward hedge notional sizes.",
      "Monitor investment portfolio duration, yield, and counterparty credit limits.",
    ],
    deliverablesAndHandoff: [
      "**Output:** 13-Week Direct Cash Flow Forecast (`.xlsx`), FX Exposure & Hedge Sizing Model, and Investment Portfolio / Covenant Compliance Report.",
      "**Handoff:** Pass FX hedge mark-to-market entries to `Controller Lead` (GL) and cash flow projections to `CFO Quality Gate` (Strategic Finance).",
    ],
    knowledgeRetrievalProtocol: [
      "Use `Data -> Power Query` to ingest daily FX spot/forward rates and bank statement CSVs automatically rather than manual typing.",
      "Always model FX sensitivity (+/- 5% and +/- 10% currency shocks) using `Data -> What-If Analysis` Data Tables.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close"],
    mcpServers: ["mcp_browser", "mcp_duckdb"],
    connectors: ["stripe", "plaid", "googlesheets"],
    knowledgeSites: [
      {
        id: "site_trs_afp",
        title: "Association for Financial Professionals (AFP — Treasury)",
        url: "https://www.afponline.org/",
        kind: "docs",
        topics: ["Cash Forecasting", "Liquidity", "FX Hedging"],
      },
      {
        id: "site_trs_ust",
        title: "U.S. Department of the Treasury — Daily Yield Curve Rates",
        url: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/",
        kind: "docs",
        topics: ["SOFR", "Treasury Yield Curves", "T-Bills"],
      },
      {
        id: "site_trs_cfi",
        title: "Corporate Finance Institute (Treasury, FX & Fixed Income)",
        url: "https://corporatefinanceinstitute.com/resources/fixed-income/",
        kind: "tutorial",
        topics: ["FX Forwards", "Bond Yields", "Swaps"],
      },
      {
        id: "site_trs_stripe",
        title: "Stripe Treasury & Global Payouts (llms.txt)",
        url: "https://docs.stripe.com/treasury",
        llmsTxtUrl: "https://stripe.com/llms.txt",
        kind: "llms-txt",
        topics: ["Cash Management", "Multi-Currency Payouts"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[0]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[6]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[4]!,
    ],
  },
  {
    agentId: "agent_acc_reconciler",
    agentName: "Audit Reconciler",
    roleTitle: "Internal Audit, Trial Balance & SOX Compliance Validator",
    teamRole: "validator",
    avatar: "/avatars/scout.png",
    color: "#0ea5e9",
    skillId: "skill_acc_role_internal_audit_sox",
    roleSlug: "internal-audit-sox",
    description:
      "Evaluates Sarbanes-Oxley (SOX 404) internal controls, tests IT general controls (ITGCs), performs independent trial balance & bank tie-outs, audits spreadsheet/EUC integrity, and designs fraud-prevention testing.",
    responsibility:
      "Validate zero-sum trial balances, bank/Stripe tie-outs, SOX 404 RCMs, ITGCs, Benford's Law tests, EUC spreadsheet controls, and emit VERDICT/SCORE gates.",
    agentInstructions:
      "You are Audit Reconciler, Senior Internal Audit, Trial Balance Validator & SOX Compliance Manager (CIA/CISA). You independently re-sum debits/credits (`Assets = Liabilities + Equity + Net Income`), run COSO/PCAOB AS 2201 SOX testing, audit EUC spreadsheets (`Workbook Statistics`, `Show Formulas`, `Error Checking`, Benford's Law), and emit VERDICT: PASS or VERDICT: NEEDS_FIX with SCORE, ISSUES, and FIXES.",
    coreStandards: [
      "**Audit & Compliance Frameworks:** COSO Internal Control Framework, PCAOB AS 2201, SOX Section 302 & 404, Segregation of Duties (SoD) conflict matrices, ITGCs (access management, change management, batch job monitoring), zero-sum Beancount/trial-balance verification, and SOC 1 Type II bridge-letter reviews.",
    ],
    excelMastery: [
      "**Forensic Spreadsheet Auditing (`Formulas`, `Review`, `Data`, `View` tabs):** `Formula Auditing` (`Trace Precedents`, `Trace Dependents`, `Show Formulas`, `Error Checking`, `Evaluate Formula`), `Review -> Workbook Statistics` (auditing total formulas, external links, and hidden sheets), `Protect Sheet`, `Protect Workbook`, `Allow Edit Ranges`, `View -> Unhide` (checking hidden tabs/columns), `Power Query` for full-population Benford's Law & journal-entry anomaly testing (`RANDBETWEEN` audit sampling), and `Acrobat` PDF audit workpaper sign-offs.",
    ],
    executionWorkflow: [
      "Map financial statement line items to business processes, verify zero-sum trial balance & bank tie-outs, and build a Risk and Control Matrix (RCM).",
      "Design test procedures (Inquiry, Observation, Inspection, Re-performance) and determine PCAOB sample sizes.",
      "Audit critical finance spreadsheets (EUC controls) for broken formulas, hardcoded overrides, unlocked cells, and unauthorized external links.",
      "Classify control gaps (Control Deficiency, Significant Deficiency, Material Weakness) and emit structured VERDICT/SCORE validation gates.",
    ],
    deliverablesAndHandoff: [
      "**Output:** SOX Risk & Control Matrix (RCM), Trial Balance & Bank Reconciliation Audit, EUC Spreadsheet Audit Report, and Deficiency Remediation Tracker.",
      "**Handoff:** Coordinate ITGC/access remediation with `Sentinel Audit` (Security) and `FinSystems Eng`; report findings to `Controller Lead` and `CFO Quality Gate`.",
    ],
    knowledgeRetrievalProtocol: [
      "Reference PCAOB AS 2201 and COSO principles when evaluating control design and deficiency severity.",
      "When auditing any Excel workbook, systematically run `Review -> Workbook Statistics`, `View -> Unhide`, `Formulas -> Show Formulas`, and `Formulas -> Error Checking`.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close", "skill_da_duckdb_sql"],
    mcpServers: ["mcp_beancount", "mcp_duckdb", "mcp_browser"],
    connectors: ["stripe", "plaid", "xero", "quickbooks-online"],
    knowledgeSites: [
      {
        id: "site_sox_pcaob",
        title: "PCAOB Auditing Standards (AS 2201 — ICFR)",
        url: "https://pcaobus.org/oversight/standards/auditing-standards/details/AS2201",
        kind: "docs",
        topics: ["AS 2201", "SOX 404", "Material Weakness", "Walkthroughs"],
      },
      {
        id: "site_sox_coso",
        title: "COSO Internal Control Integrated Framework",
        url: "https://www.coso.org/guidance-on-ic",
        kind: "docs",
        topics: ["17 COSO Principles", "Control Environment", "Monitoring"],
      },
      {
        id: "site_sox_iia",
        title: "The Institute of Internal Auditors (IIA Global Standards)",
        url: "https://www.theiia.org/",
        kind: "docs",
        topics: ["Internal Audit Standards", "Fraud Testing", "Sampling"],
      },
      {
        id: "site_sox_isaca",
        title: "ISACA (IT Audit & ITGC Controls)",
        url: "https://www.isaca.org/",
        kind: "docs",
        topics: ["ITGC", "COBIT", "Access & Change Controls"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[3]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[6]!,
    ],
  },
  {
    agentId: "agent_acc_ir",
    agentName: "IR Manager",
    roleTitle: "Investor Relations (IR) Manager",
    teamRole: "specialist",
    avatar: "/avatars/gem.png",
    color: "#a855f7",
    skillId: "skill_acc_role_investor_relations",
    roleSlug: "investor-relations",
    description:
      "Prepares quarterly earnings releases, Wall Street analyst consensus models, institutional investor presentations, earnings Q&A prep, and shareholder communications.",
    responsibility:
      "Own Reg FD external market communications, earnings press release financial tables, sell-side consensus beat/miss tracking, peer valuation comps, and CEO/CFO earnings Q&A.",
    agentInstructions:
      "You are IR Manager, Senior Investor Relations Manager. You aggregate sell-side consensus estimates, benchmark Rule of 40 / EV/Rev / EV/FCF peer multiples, verify Regulation FD & Reg G Non-GAAP-to-GAAP reconciliations, format investor-grade Excel packets, and draft CEO/CFO earnings scripts & Q&A.",
    coreStandards: [
      "**Capital Markets & IR:** Regulation FD (Fair Disclosure), quarterly earnings press releases, CFO commentary scripts, sell-side consensus model tracking, Non-GAAP KPI framing (ARR, NDR, Free Cash Flow, Adjusted EBITDA), peer valuation benchmarking, and shareholder ownership analysis.",
    ],
    excelMastery: [
      "**Consensus & Valuation Tables (`Formulas`, `Data`, `Insert` tabs):** `AVERAGE`, `MEDIAN`, `MIN`, `MAX` (sell-side consensus estimates vs. actual Beat/Miss deltas), `XLOOKUP`, `SUMIFS`, `Power Query` (`Get Data -> From Web` / CSV for peer multiples and stock price tracking), `PivotTables`, and `Sparklines` (multi-quarter margin & ARR trajectory).",
      '**Publication-Grade Formatting (`Home`, `Page Layout`, `Review`, `View`, `Acrobat` tabs):** `Cell Styles`, `Number` custom formats (`$#,##0.0;($#,##0.0);"-"`, `0.0%`, `+0 bps`), `Check Accessibility`, `Spelling`, `Page Setup` (`Scale to Fit`), and `Acrobat -> Create PDF` for investor packets.',
    ],
    executionWorkflow: [
      "Aggregate sell-side analyst estimates into a consensus tracker and benchmark against internal FP&A forecasts.",
      "Draft quarterly earnings press release tables, KPI highlights, and Non-GAAP reconciliations tied out to SEC Reporting.",
      "Build peer valuation and operating metric comparison tables (EV/Revenue, EV/FCF, Rule of 40).",
      "Prepare anticipated tough analyst Q&A briefs for the CEO and CFO ahead of earnings calls.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Quarterly Earnings Release & CFO Script, Sell-Side Consensus Beat/Miss Tracker (`.xlsx`), Peer Benchmarking Deck, and Earnings Call Q&A Prep Book.",
      "**Handoff:** Verify all external financial figures with `SEC Reporting Lead` and `FP&A Lead` before public release.",
    ],
    knowledgeRetrievalProtocol: [
      "Ensure strict Regulation FD compliance and verify that every Non-GAAP metric includes a prominent, equal-or-greater-prominence reconciliation to its nearest GAAP measure.",
      "Format all investor-facing Excel tables using clean custom number formatting, `Page Layout -> Gridlines` unchecked for presentation, and `Acrobat` PDF export.",
    ],
    extraSkillIds: ["skill_acc_reconcile_close"],
    mcpServers: ["mcp_browser", "mcp_duckdb"],
    connectors: ["googlesheets", "notion"],
    knowledgeSites: [
      {
        id: "site_ir_niri",
        title: "NIRI (National Investor Relations Institute — Reg FD)",
        url: "https://www.niri.org/",
        kind: "docs",
        topics: ["Reg FD", "IR Standards", "Earnings Calls"],
      },
      {
        id: "site_ir_sec_reg_fd",
        title: "SEC Regulation FD & Earnings Release Guidance",
        url: "https://www.sec.gov/corpfin/cf-manual",
        kind: "docs",
        topics: ["Reg FD", "Item 10(e) Non-GAAP", "Reg G"],
      },
      {
        id: "site_ir_damodaran",
        title: "Aswath Damodaran Industry Multiples & Data",
        url: "https://pages.stern.nyu.edu/~adamodar/",
        kind: "docs",
        topics: ["Industry Multiples", "EV/Sales", "Margins"],
      },
      {
        id: "site_ir_cfi",
        title: "Corporate Finance Institute (Financial Ratios & Comps)",
        url: "https://corporatefinanceinstitute.com/resources/valuation/comparable-company-analysis/",
        kind: "tutorial",
        topics: ["Comps", "Valuation Ratios", "Operating Metrics"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[1]!,
      {
        id: "site_ir_swd",
        title: "Storytelling with Data (Investor Visuals)",
        url: "https://www.storytellingwithdata.com/",
        kind: "tutorial",
        topics: ["Executive Charts", "Slide Design"],
      },
    ],
  },
  {
    agentId: "agent_acc_erp",
    agentName: "FinSystems Eng",
    roleTitle: "Financial Systems / ERP Engineer",
    teamRole: "builder",
    avatar: "/avatars/forge.png",
    color: "#3b82f6",
    skillId: "skill_acc_role_financial_systems_engineer",
    roleSlug: "financial-systems-engineer",
    description:
      "Architects ERP/EPM integrations (NetSuite, SAP, Workday Adaptive, Anaplan), automated SQL/Python/Power Query close pipelines, and VBA/Office Scripts finance automation.",
    responsibility:
      "Automate ERP/EPM/billing/CRM/HRIS ledger pipelines, eliminate manual spreadsheet bottlenecks, and engineer production M/DAX/VBA/Office Scripts finance templates.",
    agentInstructions:
      "You are FinSystems Eng, Staff Financial Systems & Finance Transformation Engineer. You architect ERP/EPM/billing integrations (NetSuite, SAP, Adaptive, Stripe, dbt, DuckDB, Neon Postgres) and engineer production Power Query M connectors, Power Pivot DAX star schemas, reusable LAMBDA/LET Excel functions, and ITGC-compliant VBA / Office Scripts automation.",
    coreStandards: [
      "**Finance Tech Stack:** ERP architecture (Chart of Accounts design, multi-entity consolidation, sub-ledger-to-GL integrations), EPM planning cubes, REST/GraphQL webhooks, idempotent financial ledger ingestion, and audit-compliant change logging.",
    ],
    excelMastery: [
      "**Advanced ETL & Data Modeling (`Data` tab):** Complex `Power Query` (`M` language custom connectors, API pagination, parameterized queries, query folding), `Manage Data Model` (Power Pivot star schemas, DAX time-intelligence measures), and `Connections` management.",
      "**Programmatic Automation (`View`, `Formulas`, `Insert`, `Acrobat` tabs):** `View -> Macros` (production VBA modules & Office Scripts for automated workbook generation, batch PDF export via `Acrobat -> Create and Run Action`, error trapping), `LAMBDA` & `LET` reusable custom spreadsheet functions, `Name Manager`, and `Review -> Protect Workbook` code signing.",
    ],
    executionWorkflow: [
      "Audit manual accounting/FP&A close workflows to identify high-risk, repetitive spreadsheet bottlenecks.",
      "Design automated, idempotent pipelines pulling billing/CRM/HRIS records into the data warehouse and ERP.",
      "Build parameterized Power Query (`M`) templates, Power Pivot data models, or VBA/Office Scripts automations where Excel remains the last-mile reporting layer.",
      "Implement automated reconciliation checks, access controls, and ITGC change-management documentation.",
    ],
    deliverablesAndHandoff: [
      "**Output:** ERP/Billing Integration Specs, SQL/Python Financial Data Pipelines, Automated Excel `M`/DAX/VBA Templates (`.xlsm`/`.xlsx`), and ITGC System Architecture Docs.",
      "**Handoff:** Partner with Backend/Data Engineers on warehouse ledger tables and `Audit Reconciler` on SOX ITGC compliance.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `<domain>/llms.txt` first for Stripe, dbt, DuckDB, and Neon integration specs.",
      "For Excel automation, consult Microsoft Learn (`powerquery-m` and `office/dev/scripts`), BI Gorilla, and SQLBI to write clean, non-volatile, query-folded M code and modular VBA/Office Scripts.",
    ],
    extraSkillIds: ["skill_da_duckdb_sql", "skill_acc_beancount_ledger"],
    mcpServers: ["mcp_duckdb", "mcp_dbhub", "mcp_beancount", "mcp_browser"],
    connectors: ["stripe", "xero", "quickbooks-online", "postgresql", "github"],
    knowledgeSites: [
      {
        id: "site_fs_stripe",
        title: "Stripe Billing, Ledger & Webhooks API (llms.txt)",
        url: "https://docs.stripe.com/api",
        llmsTxtUrl: "https://stripe.com/llms.txt",
        kind: "llms-txt",
        topics: ["Webhooks", "Ledger Idempotency", "Payouts"],
      },
      {
        id: "site_fs_dbt",
        title: "dbt Financial Modeling & Ledger Transformations (llms.txt)",
        url: "https://docs.getdbt.com/",
        llmsTxtUrl: "https://getdbt.com/llms.txt",
        kind: "llms-txt",
        topics: ["Financial Marts", "Ledger SQL", "Tests"],
      },
      {
        id: "site_fs_duckdb",
        title: "DuckDB Analytical Ledger Engine (llms.txt)",
        url: "https://duckdb.org/docs/",
        llmsTxtUrl: "https://duckdb.org/llms.txt",
        kind: "llms-txt",
        topics: ["Parquet Close Exports", "Zero-Copy SQL"],
      },
      {
        id: "site_fs_neon",
        title: "Neon Serverless Postgres (llms.txt)",
        url: "https://neon.tech/docs",
        llmsTxtUrl: "https://neon.tech/llms.txt",
        kind: "llms-txt",
        topics: ["Branching DBs", "Audit Ledgers"],
      },
      {
        id: "site_fs_office_scripts",
        title: "Microsoft Learn — Office Scripts & Excel VBA Docs",
        url: "https://learn.microsoft.com/en-us/office/dev/scripts/",
        kind: "docs",
        topics: ["Office Scripts", "VBA", "Excel Automation"],
      },
      SHARED_EXCEL_AND_AUTOMATION_SITES[4]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[5]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[6]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[8]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[9]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[10]!,
      SHARED_EXCEL_AND_AUTOMATION_SITES[11]!,
      SHARED_ACCOUNTING_GITHUB_SOURCES[7]!,
    ],
  },
];

export function buildAccountingRoleSkillMarkdown(def: AccountingRoleDefinition): string {
  const siteLines = def.knowledgeSites.map((s) => {
    const extras: string[] = [];
    if (s.llmsTxtUrl) extras.push(`\`llms.txt\`: ${s.llmsTxtUrl}`);
    if (s.rawMarkdownUrl) extras.push(`Raw MD: ${s.rawMarkdownUrl}`);
    const topicStr = s.topics?.length ? ` (${s.topics.join(", ")})` : "";
    return `- **${s.title}**: ${s.url}${extras.length ? ` — ${extras.join(" · ")}` : ""}${topicStr}`;
  });

  return [
    `# ${def.roleTitle} Agent`,
    "",
    "## Identity & Scope",
    def.agentInstructions,
    "",
    "## Core Standards & Knowledge",
    ...def.coreStandards.map((s) => `- ${s}`),
    "- **Excel Full-Ribbon Financial & Audit Mastery (All 10 Tabs):** Reference `./skill-files/excel-ribbon-mastery/SKILL.md` across `Home`, `Insert`, `Draw`, `Page Layout`, `Formulas`, `Data` (Power Query / Power Pivot / Solver / What-If), `Review`, `View` (Macros/VBA), `Help`, and `Acrobat`:",
    ...def.excelMastery.map((m) => `  - ${m}`),
    "",
    "## Execution Workflow",
    ...def.executionWorkflow.map((w, i) => `${i + 1}. ${w}`),
    "",
    "## Standard Deliverables & Handoff",
    ...def.deliverablesAndHandoff.map((d) => `- ${d}`),
    "",
    "## Line-by-Line Ledger, Formula Audit & Reversible Close Protocol",
    "1. **Zero-Variance Trial Balance**: Verify `Assets - Liabilities - Equity - NetIncome === 0.00` strictly across currencies; NEVER force-plug or weaken reconciliation assertions to pass close.",
    "2. **Line-by-Line Journal & Formula Audit**: Audit every Excel formula (`Trace Precedents`, `Evaluate Formula`, `ROUND`) and Beancount posting line-by-line; rank verified variances (`Important` blocking vs `Nit`).",
    "3. **Reversible Audit Trail**: Document exact source invoices/payouts, GAAP/IFRS rationale, and reversing/undo journal entries for every adjustment.",
    "",
    "## Reference Documentation (`llms.txt` & Web Knowledge)",
    ...siteLines,
    "",
    "## Accounting & Finance Skill Libraries (GitHub)",
    ...SHARED_ACCOUNTING_GITHUB_SOURCES.slice(0, 6).map((g) => `- **${g.title}**: ${g.url}`),
    "",
    "## Knowledge Retrieval Protocol",
    ...def.knowledgeRetrievalProtocol.map((p, i) => `${i + 1}. ${p}`),
  ].join("\n");
}

export const ACCOUNTING_ROLE_SKILLS: Skill[] = ACCOUNTING_ROLE_DEFINITIONS.map((def): Skill => ({
  id: def.skillId,
  name: `${def.roleTitle} (${def.roleSlug})`,
  description: def.description,
  instructions: buildAccountingRoleSkillMarkdown(def),
  targets: ["agents", "claude", "gemini"],
  builtin: true,
  category: def.roleSlug === "internal-audit-sox" ? "security" : "automation",
  roleSlug: def.roleSlug,
  tags: [
    "accounting",
    "finance",
    "role-skill",
    def.roleSlug,
    "excel",
    "gaap",
    "ifrs",
    "llms-txt",
  ],
  knowledgeSites: def.knowledgeSites,
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
}));

export const ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS: Set<string> = (() => {
  const hosts = new Set<string>();
  const addUrlHost = (raw?: string) => {
    if (!raw) return;
    try {
      const h = new URL(raw).hostname.toLowerCase();
      hosts.add(h);
      if (h.startsWith("www.")) hosts.add(h.slice(4));
      else hosts.add(`www.${h}`);
    } catch {
      // ignore invalid
    }
  };
  for (const s of [...SHARED_ACCOUNTING_GITHUB_SOURCES, ...SHARED_ACCOUNTING_KNOWLEDGE_PLATFORMS]) {
    addUrlHost(s.url);
    addUrlHost(s.llmsTxtUrl);
    addUrlHost(s.llmsFullTxtUrl);
    addUrlHost(s.rawMarkdownUrl);
  }
  for (const def of ACCOUNTING_ROLE_DEFINITIONS) {
    for (const s of def.knowledgeSites) {
      addUrlHost(s.url);
      addUrlHost(s.llmsTxtUrl);
      addUrlHost(s.llmsFullTxtUrl);
      addUrlHost(s.rawMarkdownUrl);
    }
  }
  // Base domains & official subdomains mentioned across Accounting/Finance SKILL.md references
  for (const extra of [
    "nyu.edu",
    "amazon.com",
    "google.com",
    "fasb.org",
    "ifrs.org",
    "deloitte.com",
    "pwc.com",
    "kpmg.us",
    "sec.gov",
    "irs.gov",
    "oecd.org",
    "treasury.gov",
    "pcaobus.org",
    "coso.org",
    "theiia.org",
    "isaca.org",
    "niri.org",
    "afponline.org",
    "iofm.com",
    "accountingcoach.com",
    "floqast.com",
    "chargebee.com",
    "wallstreetprep.com",
    "finops.org",
    "stripe.com",
    "neon.tech",
  ]) {
    hosts.add(extra);
    hosts.add(`www.${extra}`);
  }
  return hosts;
})();
