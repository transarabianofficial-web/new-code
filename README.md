# OpenCrew

**A local-first workspace for persistent AI teammates.**

OpenCrew keeps agents, workspaces, conversations, memories, and tasks together while letting you choose the model runtime for each agent. Start with OpenCode's free models (no account required), connect free/open-weight hosted models, run local models, or use paid hosted APIs, coding CLIs, custom OpenAI-compatible endpoints, and ACP commands. Agents can queue work, collaborate in channels, and run multi-step workflows.

OpenCrew is a local-first multi-agent workspace and orchestration platform, built as a small, hackable TypeScript monorepo.

## Highlights

- **Persistent teammates** — each agent owns a workspace, instructions, task queue, provider session, memories, and conversation history.
- **Many model choices** — OpenCode's no-account free models, hosted free-tier APIs from Groq, Google Gemini, OpenRouter, and NVIDIA NIM, plus DeepSeek, Z.AI GLM, OpenAI, Anthropic Claude, Ollama, LM Studio, and custom compatible APIs.
- **Open models** — use local open weights or discover hosted free-tier models such as DeepSeek, GLM, Qwen, Llama, Gemma, and NVIDIA Nemotron when offered by the configured provider.
- **Provider-native API transports** — OpenCrew sends API requests directly to model providers; no external model-routing CLI or copied provider runtime is needed for these routes.
- **Local-first** — the JSON store at `~/.opencrew/opencrew.json` is the source of truth. Chats, files, and prompts stay on your machine except when you choose a hosted provider. API keys are redacted from exports and client views.
- **Fresh context, retained history** — start a new chat from the context meter or thread controls before a long conversation fills the model window. Earlier chats remain available, and recent prior-chat excerpts plus agent memories can be supplied to the next chat.
- **Task queue** — messages sent while an agent is busy wait in line. The agent answers them in order.
- **Long-running work** — agents auto-continue while they make progress, stop after 3 no-progress turns or 30 continuations, and show a **Keep working** button when they stop early.
- **Workflows and routines** — chain agent steps, approvals, conditions, and delays. Schedule with `@every 1h` or `09:00`.
- **Account pool** — up to 100 accounts per provider with **Fill first** or **Spread** strategies.
- **REA Lab** — reverse-engineer a website, Electron app, or native binary with [REA](https://github.com/morluto/rea), then build an equivalent in the workspace.
- **Three surfaces** — web workspace, CLI, and a WebSocket/HTTP API.

## Quick start

```bash
git clone https://github.com/transarabianofficial-web/new-code.git
cd new-code
npm install
node scripts/setup.mjs          # checks optional coding CLIs
npm run build                   # builds the web workspace
npm run dev:server              # http://localhost:4777
```

Open http://localhost:4777 and create an agent. New agents default to OpenCode's free `opencode/big-pickle` model; no provider API key is needed, but install or provision the OpenCode CLI in **Settings → Agent CLIs**. Groq, Gemini API, OpenRouter, and NVIDIA NIM are optional hosted APIs; add your provider key in **Settings → Providers & Account Pool** to use them. Their free quotas (where offered), eligible models, and availability are controlled by each provider and can change. You can also switch to local models, other hosted choices, or paid API models.

### Hosted API providers

Add a separate API key/account for any of these in **Settings → Providers & Account Pool**:

- **Groq Cloud** — hosted OpenAI-compatible chat API, with a curated GPT-OSS model and live model discovery. Groq's free tier has account/model limits; check the current [limits](https://console.groq.com/docs/rate-limits) and [model/pricing catalog](https://console.groq.com/docs/models).
- **Gemini API** — Google-hosted models through the OpenAI-compatible endpoint; Google's free tier covers only eligible models and has project-specific limits. Check the current [pricing](https://ai.google.dev/gemini-api/docs/pricing) and [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).
- **OpenRouter** — discovers the provider's available free and paid models when a key is configured.
- **NVIDIA API Catalog (NIM)**, **DeepSeek**, and **Z.AI GLM** — direct OpenAI-compatible API transports; their free quotas, if offered, are provider-controlled.
- **OpenAI** and **Claude API** — direct hosted API transports.
- **OpenAI-compatible endpoint** — set a custom base URL and optional key for another provider or gateway.

Live model discovery is best-effort and uses provider model-list APIs. Curated choices remain visible when a provider key is not configured or discovery is unavailable. A `:free` model ID identifies a provider's free route, not a guarantee of uptime, quota, or continued free access.

### Local models and coding CLIs

Local inference is optional. To connect it when you want it, open **Settings → Providers & Account Pool**, choose **Ollama** or **LM Studio**, enter the server's OpenAI-compatible `/v1` base URL (defaults are `http://127.0.0.1:11434/v1` and `http://127.0.0.1:1234/v1`), then click **Connect**. OpenCrew tests the endpoint and discovers its models; load/pull a model in the local runtime first. For other local servers such as vLLM, llama.cpp, or LocalAI, choose **OpenAI-compatible endpoint**, enter its `/v1` URL, and add a key only if that server requires one. The URL must be reachable from the OpenCrew server—inside Docker, `127.0.0.1` refers to the container. Local inference uses the machine running the model; hosted providers remain available without local model compute.

OpenCode is available as a separate coding-CLI provider and can be provisioned from the official release with SHA-256 verification in Settings. Other coding CLIs remain selectable alongside API providers:

```bash
npm install -g opencode-ai
npm install -g @google/gemini-cli
npm install -g @anthropic-ai/claude-code
npm install -g @openai/codex
npm install -g @qwen-code/qwen-code
npm install -g @vibe-kit/grok-cli
```

Install these from **Settings → Agent CLIs** or run `node scripts/setup.mjs --install-providers`. OpenCrew installs optional CLIs into `~/.opencrew` without requiring sudo.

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

Set `OPENCREW_URL` / `OPENCREW_PORT` to point the CLI at another server. Provider keys can be added in the UI or supplied through the environment variables in `.env.example`.

## Architecture

```
apps/
  server/     HTTP + WebSocket server. Owns the store, runtime, workflows, accounts.
  web/        React + Vite workspace. Sidebar, chat, steps, tasks, workflows, REA, settings.
  cli/        Terminal client. Chat REPL, agent/task/workflow commands, serve.
packages/
  contracts/  Shared types and the provider/model catalog.
  core/       Store, event bus, redaction, native HTTP/CLI adapters, agent runtime, workflows, REA.
```

### Provider transports

Provider metadata selects a direct API adapter, a supported local CLI, or an ACP command. OpenCode uses its persistent ACP bridge with a JSON-event CLI fallback; its free model catalog needs no key. Direct HTTP routes use OpenCrew's transports and don't require a separate provider CLI.

| Provider | Transport | Model discovery |
| --- | --- | --- |
| OpenCode | Persistent `opencode acp` bridge, with `opencode run --format json` fallback | Free built-in models plus live CLI discovery |
| Groq, OpenRouter, NVIDIA, DeepSeek, GLM, OpenAI, Gemini API | OpenAI-compatible Chat Completions over HTTPS | Provider `/models` endpoint plus curated choices |
| Claude API | Anthropic Messages API over HTTPS | Anthropic model-list endpoint plus curated choices |
| Ollama / LM Studio | OpenAI-compatible local HTTP API | Local `/models` endpoint plus open-weight choices |
| Gemini CLI, Claude Code, Codex CLI, Qwen Code, Grok CLI | Provider CLI | Provider catalog or curated choices |
| Custom compatible endpoint | Configured OpenAI-compatible HTTP API | Endpoint `/models` plus user-specified model IDs |
| ACP | Agent Client Protocol command | Configured per agent |

The API adapters stream text and record token usage when the provider returns it. Cost is reported as zero unless the provider supplies pricing metadata; usage dashboards should not be treated as provider invoices. Native HTTP routes do not currently expose arbitrary MCP tools to the model as API function-calling tools; local CLI and ACP integrations retain their respective tool support.

### Persistence and chat context

The store keeps agents, conversations, messages, tasks, workflows, runs, members, skills, MCP servers, accounts, settings, and an activity log. Writes are debounced and atomic (`.tmp` + rename). Messages are capped at 20,000 and activity at 2,000 entries.

Provider session IDs are scoped per agent and conversation. A fresh chat creates a separate conversation and session; it does not delete or rewrite older messages. The context meter recommends starting fresh before the 80% caution line. The agent's memory notes and selected excerpts from recent prior chats can be included in a new prompt, labelled as historical/unverified context. Older threads stay accessible in the thread selector. This is not automatic transcript summarization: users can open prior chats directly when more detail is needed.

### Security

The server and CLI listen on `127.0.0.1` by default. `OPENCREW_HOST` can select another bind address, but non-loopback startup now fails unless `OPENCREW_PREVIEW_PASSWORD_FILE` points to a protected file containing a 256-bit lowercase hexadecimal secret. The Basic gate protects general HTTP and static-page access; WebSocket sessions can also authenticate with a valid enterprise JWT, and already bearer-authenticated control-plane routes retain their existing bearer-token path. The Basic credential is a single admin-style perimeter, not role-scoped authorization. Use HTTPS through a trusted proxy, restrict network access, and protect the password file: Basic authentication is not encrypted over plain HTTP and has no rate limiting.

The WebSocket `/ws` dispatch path authorizes each request for enterprise JWT roles and filters role-scoped snapshots/events. Tokens issued with an `agentId` claim are restricted to that agent's data and a narrow request allowlist. MCP browser/desktop control bearer tokens are deliberately not accepted as general WebSocket credentials. An unauthenticated loopback connection is treated as a trusted local operator; loopback and Origin/Host checks are defense in depth, not protection from untrusted local processes. Enterprise JWT permissions do not provide app-wide RBAC for every HTTP endpoint; remote access should remain behind the preview gate and a trusted authenticated HTTPS proxy. Docker Compose publishes on host loopback by default. Reverse proxies using loopback binding must preserve a loopback Host; external preview hosts require explicit non-loopback binding and suitable network controls.

- Account API keys and credential-bearing MCP headers, environment values, and common URL credential/query fields are masked in client projections; exports and logs apply known-pattern redaction. This is best-effort secret hygiene, not general DLP, and explicit credential-issuance actions or trusted local/preview sessions can return privileged values.
- Account API keys are not returned in clear text to clients; account displays receive `••••last4`.
- Workspace file reads are confined to the agent workspace.
- Office MCP file operations ask the server firewall for an agent-scoped decision; denied, redaction-required, approval-required, or unavailable decisions fail closed. The Office process is still a same-user child process, not a sandbox, and other tools may access or change files independently.
- Remote content is off by default for strict local-first privacy.

## Settings

The web app exposes on-device controls for send shortcuts, chat sorting, unread indicators, agent step visibility, compact actions, link handling, analytics, remote content, themes, account pools, auto-continuation, and context usage. API keys are saved per provider account and are masked in the UI after saving.

## Development

```bash
npm install
npm run typecheck     # all workspaces
npm test              # provider transports, redaction, and store tests
npm run dev:web       # Vite dev server on :5173 (proxies /ws and /api to :4777)
npm run dev:server    # API/WS server on :4777
```

Data lives in `~/.opencrew`. Set `OPENCREW_DATA_DIR` to isolate an environment.

## License

MIT. See [LICENSE](LICENSE). Run `npm run license:check` to verify commercial-permissive dependency hygiene.

OpenCrew is an independent open-source implementation. Optional provider CLIs and integrations are separate projects under their own licenses:

- LangGraph.js (MIT) — https://github.com/langchain-ai/langgraphjs
- Virtual Browser & Playwright (MIT / Apache-2.0) — https://github.com/browser-use/browser-use & https://github.com/microsoft/playwright
- Local PC Office Studio (MIT / BSD-2-Clause) — `docx`, `exceljs`, `pptxgenjs`, `pdf-lib`, `mammoth`, `ag-psd`
- Desktop GUI Control (Apache-2.0) — https://github.com/simular-ai/Agent-S & https://github.com/bytedance/UI-TARS-desktop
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
