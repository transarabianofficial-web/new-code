# OpenCrew

**A local-first workspace for persistent AI teammates.**

Run OpenCode, Gemini, Claude, Codex, Grok, Groq, NVIDIA NIM, Cloudflare Workers AI, OpenRouter and your own models in one place. Each agent keeps its own name, instructions, workspace and conversation across restarts and provider switches. Agents queue work, hand off tasks, collaborate in channels, and run multi-step workflows with approval steps. Free to use with OpenCode's free models — no account required.

OpenCrew is a local-first multi-agent workspace and orchestration platform, built as a small, hackable TypeScript monorepo.

## Highlights

- **Persistent teammates** — an agent is more than a chat. It owns a workspace folder, an instruction file, a task queue, a provider session and a history that survives restarts.
- **OpenCode free models built in** — Big Pickle, DeepSeek V4 Flash Free, GLM 5.3 Flash Free, MiMo, Nemotron, Beam, Iceman, Flint, Inkling and LongCat free tiers. No account or API key needed.
- **Provider choice** — Gemini CLI, Claude Code, Codex CLI, Grok CLI, Groq API, NVIDIA NIM, Cloudflare Workers AI, OpenRouter, Ollama, LM Studio, OpenAI-compatible endpoints, and ACP agents. Add API tokens under **Settings → Providers**; Cloudflare also needs its account ID.
- **Local-first** — the JSON store at `~/.opencrew/opencrew.json` is the source of truth. Chats, files and prompts stay on your machine. API keys are redacted from exports and logs.
- **Task queue** — messages sent while an agent is busy wait in line. The agent answers them in order.
- **Task rooms** — invite human members and agents into shared channels, discuss work, and assign a specific task to one agent with room-level status and history.
- **Custom agents and schedules** — choose names, outfit/avatar, color, skills and responsibilities, then configure recurring prompts using a daily time or interval.
- **Appearance palettes and resource dashboard** — switch coordinated rose-gold, emerald, crimson-rose or classic palettes; monitor server CPU/RAM and show GPU utilization when the OS/driver exposes a real reading (for example, NVIDIA telemetry or supported Linux AMD DRM metrics). CPU-only operation remains supported; GPU acceleration depends on the configured provider/runtime.
- **Long-running work** — agents auto-continue while they make progress, stop after 3 no-progress turns or 30 continuations, and show a **Keep working** button when they stop early.
- **Reviewed skill drafts and ready-to-use skills** — generated methods include use cases, inputs, steps and checks; Skill Factory also includes OpenCrew-native document, spreadsheet, presentation, web-testing, design, communications, finance, grounded-retrieval, structured-extraction, evaluation, TypeScript Agent SDK integration/session-storage, agent sandbox policy, AI-powered CI security, Claude Code plugin-development, OpenAI Agents SDK/Python SDK, Codex CLI/security, and mathematical proof/Lean-verification templates informed by selected public examples from Anthropic and OpenAI repositories. The separately authored AI-film skills cover project and tutorial/playlist research, format and genre playbooks, plot/scene development, cinematic shot design, continuity, image/video generation workflows, voice/music/sound design, and source-linked SKILL.md packs per verified video, segment, and asset; they are assigned to YouTube and social-video roles. No upstream implementations are copied or bundled, project assets are not included, a project URL alone is not treated as access, and external tools or provider credentials are not assumed available.
- **Visual workflows and routines** — build and reorder agent, condition, approval and delay nodes on an editable canvas; agent nodes wait for their result so conditions evaluate actual output, and approval gates pause the run. Start from OpenCrew templates, run manually or on a schedule, and review run history. The design borrows n8n’s inspectable-node clarity while keeping OpenCrew’s agent-centric execution model.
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
- External binds require a 32-byte `OPENCREW_AUTH_TOKEN` and exact `OPENCREW_ALLOWED_HOSTS` entries. Remote sign-in requires HTTPS or a trusted TLS-terminating proxy that overwrites `X-Forwarded-Proto`; API and both WebSocket routes require a signed 12-hour session.
- HTTPS session cookies use `SameSite=None; Secure; Partitioned` so authenticated preview iframes can forward the cookie; HTTP loopback stays `SameSite=Strict`. Browser storage is not used for the server token.
- OpenCrew-controlled workspace reads/writes, ACP/OpenCode ACP file APIs, uploads, skill attachment storage, JSON persistence and directory enumeration use race-resistant root-relative filesystem operations. Linux uses `openat2` with `/proc/self/fd`-anchored directory descriptors (Linux 5.6+); Windows x64 pins the root identity and uses handle-relative NT opens, enumeration, renames, and deletion while refusing reparse-point traversal. Unsupported platforms fail closed; a realpath-then-open fallback is not used.
- Chromium refuses to start as root rather than disabling its sandbox. The Docker image runs as the unprivileged `node` user.
- HTTP framing uses CSP `frame-ancestors` for same-origin and Arena origins; `.e2b.app` preview hosts omit the incompatible `X-Frame-Options` header. Other hosts remain same-origin-only.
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

### Live Copilot

OpenCrew's Live Copilot provides a provider-neutral, Skydive-inspired desktop-agent workflow (not OpenAI's proprietary model or service). It supports two explicitly selected surfaces:

- **Virtual Browser** shares a manually selected still or an opt-in sampled frame stream (user-selectable 0.5, 1, or 2 fps) from one OpenCrew browser tab; actions target only that tab.
- **Native Desktop** shares a still or sampled frame stream from a selected host display through Electron `desktopCapturer`. Actions use Windows `SendInput` via PowerShell, macOS CoreGraphics via Swift (Accessibility permission may be required), and Linux `xdotool` on X11. Linux Wayland input is not enabled. The hosted web preview has no native desktop bridge.

Install the optional Electron runtime and start the desktop app with `npm run desktop`. In Electron, open or hide the always-on-top floating Copilot with the **Floating Copilot** button or `Ctrl/Command+Shift+Space`; closing the compact window hides it while the main app is open, so the shortcut can reopen it. The compact panel can remain open after the main window closes. Gemini Live uses a `GEMINI_API_KEY`, `GOOGLE_API_KEY`, or a Gemini **API-key** account (OAuth-only Gemini CLI login is not a Live API credential). You can override the Live model with `OPENCREW_GEMINI_LIVE_MODEL`. The server keeps the key; the browser receives only a same-origin ephemeral session token.

### Windows desktop installer

For Windows x64, download the `OpenCrew-Windows-x64-Installer` artifact from the latest **Windows installer** run in the repository's Actions tab. Run the included `OpenCrew-0.1.0-Setup-x64.exe` for a per-user installation; the NSIS installer does not require administrator access by default. The installer is currently unsigned, so Windows SmartScreen may show its standard warning. The Windows installer workflow builds the web app, runs the test suite on Windows, installs the generated EXE in a clean runner directory, and checks the packaged native filesystem backend. To build locally on Windows x64, run `npm ci` followed by `npm run desktop:win`; the installer is written to `.artifacts/windows/output/`.

**Roboflow Serverless Cloud perception:** choose **Cloud · Roboflow Qwen3-VL** in Copilot. For local use, copy `.env.example` to `.env`, set `ROBOFLOW_API_KEY` there, then restart the local backend (`npm run dev:server`, or `npm run desktop` for the Electron shell); both load the ignored local `.env` file and never send the key to browser code. For a deployed backend, set `ROBOFLOW_API_KEY` in its server environment instead. The default model is `qwen3vl-2b-instruct`; `OPENCREW_ROBOFLOW_VISION_MODEL` can override the alias. After you explicitly share a still or opt into live video, the server retains only the latest shared image in session memory. When you send a text prompt (or a final speech transcript), it sends that image and the prompt to Roboflow's `POST https://serverless.roboflow.com/infer/lmm` endpoint using a Bearer authorization header. The model's response becomes a screen observation for the selected provider-neutral planner and configured action policy. Microphone audio is not sent to Roboflow; if enabled, it is handled by local sherpa-onnx at `ws://127.0.0.1:6006` (override with `OPENCREW_SHERPA_ONNX_WS_URL`), and only the final transcript can be forwarded as a text prompt. The serverless image service is subject to Roboflow's service terms and limits. See Roboflow's [Qwen3-VL guide](https://docs.roboflow.com/models/supported-models/qwen3-vl) and [Inference Server API reference](https://docs.roboflow.com/reference/inference/inference-server-openapi) for the model and request details.

**Opt-in local OSS perception:** choose **Local OSS** in the Copilot view. Screen descriptions use Ollama with Qwen3-VL (default `qwen3-vl:2b`, override with `OPENCREW_COPILOT_VISION_MODEL`; Ollama defaults to `OLLAMA_URL=http://127.0.0.1:11434/v1`). Install/run Ollama locally, then use **Download qwen3-vl:2b** in Copilot or run `ollama pull qwen3-vl:2b` yourself. The 2B checkpoint is the lightweight default with lower memory/GPU demand than larger Qwen3-VL variants; a GPU is optional and CPU-only inference may be slower. Downloads are explicit and user-triggered—selecting Local OSS or starting a session does not fetch weights. After download, the vision model is requested/loaded only when you explicitly share a still or start live video; Ollama is asked to release it after 60 seconds without a frame. Downloads require the local Ollama service and remain subject to the model and Ollama licenses. If you enable the microphone, local streaming transcription optionally connects to a sherpa-onnx WebSocket server at `ws://127.0.0.1:6006` (override with `OPENCREW_SHERPA_ONNX_WS_URL`). Install/run that ASR server and its model assets separately; without it, local speech recognition will report that the server is unavailable. Check the license for each Qwen3-VL checkpoint and ASR model you use.

In every perception mode, select a non-team-only OpenCrew agent as the text planner. It receives the user prompt and text-only screen descriptions/transcripts through a temporary Copilot invocation with no attached OpenCrew MCP servers and no reused OpenCrew/provider session. Roboflow receives the explicitly shared image with each text/final-transcript request; Gemini Live can receive explicitly shared frames and microphone audio while enabled; Local OSS uses loopback Ollama and sherpa-onnx. Optional spoken replies use the host system's speech-synthesis voice. Copilot turns are not added to the agent's OpenCrew chat history; provider CLIs may still maintain their own logs or history. Use a local Ollama/LM Studio planner if you want planning to stay local.

Screen capture is off by default. Press **Start live screen** to opt in to sampled JPEG frames at a selectable 0.5, 1, or 2 fps, or capture/share a still manually. This is not raw video; stop it at any time. Microphone input is a separate opt-in. Send another instruction while planning to interrupt and redirect the current turn. **Assisted** action mode (default) automatically dispatches only scrolling and exact-label routine navigation; typing, key presses, ambiguous clicks, or requests/screen contexts involving sensitive or consequential operations require confirmation. Assisted continuation waits for a new screen observation and is capped at eight automatic steps per user request. Its **Careful**, **Balanced**, and **Fast** pace options add 1.5 seconds, 0.5 seconds, or no extra delay between routine dispatch and continuation; all three still wait for a fresh frame. **Manual** mode keeps approval before every action. The **Take control** button interrupts planning, clears queued continuation, and temporarily requires approval for every action; **Resume** returns to the selected policy. An input already dispatched can finish. The preview overlays a cursor/target annotation and keeps brief dispatch feedback tied to its captured frame; neither that marker nor a dispatch acknowledgement proves the action's semantic result.

### Evidence limits

Latest verification in this checkout: `npm run typecheck` passed across all workspaces, `npm test` passed with 185 tests passing and 1 skipped, `npm run build` passed, and `git diff --check` passed. Vite still reports its existing large-chunk warning. Copilot coverage uses mocked Gemini, Roboflow Qwen3-VL, Ollama/Qwen3-VL, sherpa-onnx, and planner endpoints; it checks server-only credentials, action-policy gating, fresh-frame auto-continuation, adjustable automation pace, manual takeover/resume, stale-action interruption, and isolated planner configuration. These tests do not contact real perception/planner providers. A headless Chromium smoke opened the compact Copilot route and verified its action-policy, automation-pace, and screen-sample controls; the Vite preview and same-origin Copilot status proxy returned HTTP 200.

No live Roboflow or Gemini inference, Ollama, sherpa-onnx, microphone, or native desktop action test has been performed; the real-provider request was not run because billing opt-in was not provided, so no latency results are available. Electron could not be launched in this sandbox because its runtime binary was unavailable and no display server is present, so the floating panel's hotkey/close behavior remains runtime-unverified. OS screen-recording/accessibility permissions and end-to-end desktop input are also unverified. The hosted preview can exercise the web UI and Virtual Browser mode, but it cannot access the host desktop. Virtual Browser screenshots are browser-tab evidence, not host-desktop evidence. A separate earlier Live Copilot probe could not launch Chromium because `libnspr4.so` was missing; its `LIVE_COPILOT_E2E_CHROMIUM` provider-probe runner is not included in this checkout. For the app's existing browser, use `OPENCREW_CHROMIUM_PATH` or the bundled fallback, which extracts Linux runtime libraries and sets `LD_LIBRARY_PATH`.
