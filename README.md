# OpenCrew

**A local-first workspace for persistent AI teammates.**

Run OpenCode, Gemini, Claude, Codex, Grok and your own models in one place. Each agent keeps its own name, instructions, workspace and conversation across restarts and provider switches. Agents queue work, hand off tasks, collaborate in channels, and run multi-step workflows with approval steps. Free to use with OpenCode's free models — no account required.

OpenCrew is a local-first multi-agent workspace and orchestration platform, built as a small, hackable TypeScript monorepo.

## Highlights

- **Persistent teammates** — an agent is more than a chat. It owns a workspace folder, an instruction file, a task queue, a provider session and a history that survives restarts.
- **OpenCode free models built in** — Big Pickle, DeepSeek V4 Flash Free, GLM 5.3 Flash Free, MiMo, Nemotron, Beam, Iceman, Flint, Inkling and LongCat free tiers. No account or API key needed.
- **Gemini CLI + more** — Gemini CLI, Claude Code, Codex CLI, Grok CLI, Ollama, LM Studio, any OpenAI-compatible endpoint, and any Agent Client Protocol (ACP) command.
- **Local-first** — the JSON store at `~/.opencrew/opencrew.json` is the source of truth. Chats, files and prompts stay on your machine. API keys are redacted from exports and logs.
- **Task queue** — messages sent while an agent is busy wait in line. The agent answers them in order.
- **Long-running work** — agents auto-continue while they make progress, stop after 3 no-progress turns or 30 continuations, and show a **Keep working** button when they stop early.
- **Workflows and routines** — chain agent steps, approvals, conditions and delays. Schedule with `@every 1h` or `09:00`.
- **Account pool** — up to 100 accounts per provider with **Fill first** or **Spread** strategies.
- **REA Lab** — reverse-engineer a website, Electron app or native binary with [REA](https://github.com/morluto/rea), then build a clean equivalent in the workspace.
- **Three surfaces** — web workspace, CLI, and a WebSocket/HTTP API.

## Quick start

```bash
git clone https://github.com/transarabianofficial-web/new-code.git
cd new-code
npm install
node scripts/setup.mjs          # checks provider CLIs
npm run build                   # builds the web workspace
npm run dev:server              # http://localhost:4777
```

Open http://localhost:4777. Create an agent — it defaults to OpenCode's free Big Pickle model.

### Install the agent CLIs

```bash
# OpenCode (free models)
curl -fsSL https://opencode.ai/install | bash

# Gemini CLI
npm install -g @google/gemini-cli

# Claude Code
npm install -g @anthropic-ai/claude-code

# Codex CLI
npm install -g @openai/codex
```

Or install them from inside OpenCrew: **Settings → Agent CLIs → Install all**. The app installs each CLI into `~/.opencrew` (no sudo), streams live progress, and refreshes provider status automatically. You can also run `node scripts/setup.mjs --install-providers` (add `--global` for a global npm install).

### CLI

```bash
npm run cli -- agents
npm run cli -- agent add Atlas --provider opencode --model opencode/big-pickle --role "Frontend engineer"
npm run cli -- chat Atlas
npm run cli -- send Atlas "Review the auth flow and write tests"
npm run cli -- tasks
npm run cli -- models opencode
npm run cli -- providers
npm run cli -- workflows
npm run cli -- rea Atlas https://example.com "How does their search work?"
npm run cli -- keep-working <messageId>
```

Set `OPENCREW_URL` / `OPENCREW_PORT` to point the CLI at another server.

## Architecture

```
apps/
  server/     HTTP + WebSocket server. Owns the store, runtime, workflows, accounts.
  web/        React + Vite workspace. Sidebar, chat, steps, tasks, workflows, REA, settings.
  cli/        Terminal client. Chat REPL, agent/task/workflow commands, serve.
packages/
  contracts/  Shared types and the provider/model catalog.
  core/       Store, event bus, redaction, provider adapters, agent runtime, workflows, REA.
```

### Provider adapters

Each provider implements `detect()` and `run()`. CLI providers are spawned with their machine-readable mode:

| Provider | Command | Stream |
| --- | --- | --- |
| OpenCode | `opencode run --format json --model <id>` | JSON events |
| Gemini | `gemini --output-format stream-json` | JSON events (prompt on stdin) |
| Claude | `claude -p --output-format stream-json --verbose` | JSON events |
| Codex | `codex exec --json` | JSONL events |
| Grok | `grok -p <prompt>` | text |
| Ollama / LM Studio / OpenAI-compatible | `POST /chat/completions` | SSE |
| ACP | Agent Client Protocol command | JSON-RPC |

Adapters normalize output into `AgentStep` events (`thinking`, `file-read`, `file-write`, `command`, `search`, `browser`, `tool-call`, `usage`, `error`) and `TurnUsage`. The UI renders the same step timeline for every provider.

### Persistence

The store keeps agents, conversations, messages, tasks, workflows, runs, members, skills, MCP servers, accounts, settings and an activity log. Writes are debounced and atomic (`.tmp` + rename). Messages are capped at 20,000 and activity at 2,000 entries.

Provider session IDs are kept per agent and conversation, so a restart or a provider switch does not erase context.

### Security

- Secrets are redacted from every client snapshot, export and log line (API keys, bearer tokens, private keys, AWS/GitHub/Google/Slack/npm tokens).
- Account API keys never leave the server; clients receive `••••last4`.
- Workspace file reads are confined to the agent workspace.
- Remote content is off by default for strict local-first privacy.

## Settings

The web app exposes the on-device settings from the brief:

- Send shortcut: Enter or Cmd/Ctrl+Enter
- Sort chats: Recent activity, Manual, Unread first
- Unread in a group
- Show agent steps
- Compact message actions
- Open external links in OpenCrew or default browser
- Link analytics to my account
- Load remote content in chats
- Blur effects / theme
- Account pool strategy and max accounts
- Auto-continue, max continuations, no-progress turn limit

## Development

```bash
npm install
npm run typecheck     # all workspaces
npm test              # provider parser, redaction and store tests
npm run dev:web       # Vite dev server on :5173 (proxies /ws and /api to :4777)
npm run dev:server    # API/WS server on :4777
```

Data lives in `~/.opencrew`. Set `OPENCREW_DATA_DIR` to isolate an environment.

## License

MIT. See [LICENSE](LICENSE).

OpenCrew is an independent open-source implementation. Provider CLIs and integrations are separate projects under their own licenses:

- OpenCode — https://github.com/anomalyco/opencode
- Gemini CLI — https://github.com/google-gemini/gemini-cli
- Claude Code — https://docs.claude.com/en/docs/claude-code
- Codex CLI — https://github.com/openai/codex
- REA — https://github.com/morluto/rea (MIT)

### Virtual browser

OpenCrew ships a real browser agents can drive. It is exposed as a built-in MCP server ("Virtual Browser") and a live Browser view in the app.

- Agents get `browser_open`, `browser_read`, `browser_click`, `browser_type`, `browser_wait_for`, `browser_screenshot`, `browser_evaluate`, `browser_console`, `browser_network`, and tab-management tools.
- The server runs headless Chromium over the Chrome DevTools Protocol. It uses a system Chrome/Chromium when present, and otherwise the npm-installed `@sparticuz/chromium` fallback.
- Set `OPENCREW_CHROMIUM_PATH` to force a specific executable, or `OPENCREW_BROWSER_MCP` to point at a packaged MCP bridge.
- The Browser view shows every agent tab live, with console/network inspection and a human-takeover toggle.

**Electron shell:** the browser is behind the `BrowserRuntime` interface. `ElectronBrowserRuntime` accepts an `ElectronBrowserHost` so a desktop shell can back tabs with native `WebContentsView`s while the web UI, protocol, and MCP tools stay unchanged.

### Evidence limits

**Evidence limits:** I did not run a real-provider request because the billing opt-in was not provided, so there are no latency results. A separate Chromium launch attempt for the previous Live Copilot probe was blocked by the missing `libnspr4.so` system library; that runner supported `LIVE_COPILOT_E2E_CHROMIUM` or installing the required runtime libraries. This checkout does not include that Live Copilot provider runner, so the earlier probe option is not available here. For the app's existing browser, use `OPENCREW_CHROMIUM_PATH` or the bundled fallback, which extracts its Linux runtime libraries and sets `LD_LIBRARY_PATH`.
