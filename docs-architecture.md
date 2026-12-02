# OpenCrew architecture notes

These notes record what was learned from the reference projects and how it maps to OpenCrew.

## Reference analysis

### OpenBot (nightly-labs/openbot)

- Electron + SolidJS desktop app, Bun workspaces, Effect for services.
- Product invariants: local SQLite is the source of truth; agents keep workspace, thread and identity across provider switches; secrets are redacted on every log/export/send path; PolyForm Noncommercial license.
- Provider descriptors carry `authKind`, `workspaceEnforcement`, `steer`, `concurrentTurns`, `reportsUsage`, and instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`).
- OpenCode free models are a first-class onboarding path (`OPENCODE_RECOMMENDED_FREE_MODELS`, `isFreeOpencodeModel`).
- Account pool: up to 100 accounts per provider, `fill-first` and `spread` strategies.
- Long requests: continue while progress, stop after 3 no-progress turns or 30 continuations; "Keep working" button.
- Joined servers: every feature works on a server, not only locally; capabilities are negotiated.

### OpenComputer (diggerhq/opencomputer)

- Slack-first multiplayer coding agent.
- A gateway (Calvin) takes work from Slack/web/API/CLI and runs a session per thread on a VM.
- Sessions are isolated with rootless Podman; state writes to local disk first, then a git-backed store; heavy builds move to an external sandbox.
- One VM can run hundreds of sessions; each thread gets its own repo copy.

### REA (morluto/rea)

- One CLI + MCP server for reverse engineering across binaries, apps and runtime behavior.
- `npx rea-agents setup` registers the MCP server and an investigation skill with the agent.
- Workflow: inspect the target, show evidence, state limitations, build an equivalent.
- Supports JavaScript/Electron, native binaries via Ghidra/IDA/Hopper/LLDB, .NET, Android, and web bundles.

## Mapping to OpenCrew

| Reference idea | OpenCrew implementation |
| --- | --- |
| Persistent agent with workspace + instruction file | `AgentRuntime.ensureWorkspace` writes `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` |
| Provider descriptors | `packages/contracts/src/providers.ts` |
| OpenCode free models | `OPENCODE_FREE_MODELS`, default `opencode/big-pickle` |
| Task queue per agent | `AgentRuntime.enqueueTask` + `drain` |
| Provider session persistence | `#sessions` map keyed by agent + conversation |
| Long-request continuation | `autoContinue`, `maxContinuations`, `noProgressTurnLimit`, `keepWorking` |
| Account pool | `AccountPool.select` with fill-first/spread |
| Workflows with approvals | `WorkflowEngine` |
| Routines | `WorkflowEngine.startScheduler` (`@every`, `HH:MM`) |
| REA MCP + skill | `ReaIntegration`, `BUILTIN_SKILLS`, `DEFAULT_REA_MCP` |
| Redaction | `redactText`, `redactValue`, `Store.publicAccount` |
| Local-first store | `Store` with atomic debounced writes |

## Deliberate simplifications

- JSON file instead of SQLite. Enough for a single-machine MVP; the store interface can be swapped for SQLite later.
- No Electron shell. The web app is served by the local server; a desktop wrapper can be added without changing the API.
- No multiplayer/joined servers yet. The WebSocket protocol already supports remote clients, so a team server is an additive change.
- ACP adapter is represented in the catalog and settings, but the default runtime routes `acp` through OpenCode unless a command is configured. A full JSON-RPC ACP client is the next provider to add.
