# OpenCrew architecture notes

These notes describe the core OpenCrew workspace, runtime, local PC Office/Desktop MCP engines, and LangGraph multi-agent orchestration architecture — built on 100% commercially permissive MIT / Apache-2.0 / BSD-2-Clause dependencies (`npm run license:check`).

## Core design pillars

### OpenCrew Desktop & Workspace Core

- Local-first JSON store as the source of truth; agents keep workspace, thread, memory, and identity across provider switches; secrets are redacted on every log, export, and send path.
- Provider descriptors define authentication kind, transport, optional API endpoint and key environment, install guidance, and universal instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`).
- Decoupled provider layer: OpenCrew-native OpenAI-compatible and Anthropic HTTP transports for hosted APIs and local runtimes, including key-based Groq Cloud, Gemini API, OpenRouter, and NVIDIA integrations; plus OpenCode's free-model CLI/ACP bridge, selectable Gemini, Claude, Codex, Grok, and Qwen CLIs, custom compatible endpoints, and ACP commands.
- Hosted inference uses provider endpoints and user-supplied API keys, so model generation does not consume the user's local GPU. Free-tier models have provider-controlled eligibility, quotas, and availability; users should confirm current terms in the provider console.
- Optional local inference is configurable per account: Ollama, LM Studio, or any OpenAI-compatible `/v1` server can be tested and model-discovered from its endpoint; keys are optional for unauthenticated local runtimes.
- Account pool: up to 100 accounts per provider, `fill-first` and `spread` strategies.
- Long requests: continue while progress, stop after 3 no-progress turns or 30 continuations; "Keep working" button.
- Multi-agent teams: Context Engineering (`CONTEXT.md`), `@langchain/langgraph` (`MIT`) `executeSupervisorGraph` Orchestrator-Workers & Evaluator-Optimizer loops, Trial-and-Error recovery, live priority-aware Token Optimizer (`TokenManager`), and independent Quality Gates.

### Local PC Office & Desktop Control (MIT / Apache-2.0)

- **Local PC Office & PSD Studio (`mcp_local_office`, `office-studio.ts`, `office-mcp.ts`)**: creates, reads, and edits local `.docx` (`docx` + `mammoth`), `.xlsx` (`exceljs`), `.pptx` (`pptxgenjs`), `.pdf` (`pdf-lib`), and inspects `.psd` layer trees (`ag-psd`).
- **Desktop Software & GUI Control (`mcp_desktop_control`, `desktop-control.ts`, `desktop-mcp.ts`)**: cross-OS app detection (`detectDesktopEnvironment`), native automation scripting for Adobe Photoshop / Premiere Pro / Illustrator (`.jsx` ExtendScript) and Microsoft Word / Excel (COM / AppleScript), plus OS GUI computer-use hooks compatible with `Agent-S` and `UI-TARS-desktop` (Apache-2.0).
- **Virtual Browser (`mcp_browser`, `browser/cdp.ts`, `browser-mcp.ts`)**: live CDP Chromium browser with console/network telemetry, human takeover, and Playwright/Browser-Use compatibility.
- **Commercial License Auditor (`license-audit.ts`, `GET /api/license-audit`)**: audits `package-lock.json` and workspace sources so zero PolyForm, noncommercial, or copy-left runtime surprises ship in commercial builds.

### REA (morluto/rea)

- One CLI + MCP server for reverse engineering across binaries, apps and runtime behavior.
- `npx rea-agents setup` registers the MCP server and an investigation skill with the agent.
- Workflow: inspect the target, show evidence, state limitations, build an equivalent.

## Mapping to OpenCrew

| Reference idea | OpenCrew implementation |
| --- | --- |
| Persistent agent with workspace + instruction file | `AgentRuntime.ensureWorkspace` writes `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` |
| Provider descriptors | `packages/contracts/src/providers.ts` |
| OpenCode free model catalog and verified runtime | `OPENCODE_FREE_MODELS`, `OpenCodeAdapter`, SHA-256-verified provisioner, persistent ACP bridge |
| Stateful Multi-Agent Graph (`langgraphjs` MIT) | `executeSupervisorGraph` in `packages/core/src/orchestration-engine.ts` |
| Local Office Docs (`.docx`, `.xlsx`, `.pptx`, `.pdf`, `.psd`) | `office-studio.ts` + `apps/server/src/office-mcp.ts` |
| Desktop Creative App & GUI Control (`Agent-S` / `UI-TARS`) | `desktop-control.ts` + `apps/server/src/desktop-mcp.ts` |
| Task queue & Live Token Optimizer | `AgentRuntime.enqueueTask`, `TokenManager` |
| Workflows & Scheduled Routines | `WorkflowEngine` + `startScheduler` (`@every`, `HH:MM`) |
| Virtual Browser & Electron Shell | `CdpBrowserRuntime`, `ElectronBrowserRuntime` (`apps/desktop`) |
| Redaction & Commercial License Audit | `redactText`, `redactValue`, `runLicenseAudit` |
| Local-first store | `Store` with atomic debounced writes |
