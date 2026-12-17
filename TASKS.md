# OpenCrew build checklist

- [x] Design OpenCrew architecture, workspace contracts, and CLI adapter specs
- [x] Monorepo scaffold (npm workspaces, tsconfig, gitignore)
- [x] contracts: provider and model catalogs, agents, messages, tasks, workflows, settings
- [x] core: JSON store, event bus, ids, paths, redaction
- [x] core providers: OpenCode (free catalog, ACP/CLI, verified provisioning), hosted model APIs, Gemini/Claude/Codex/Grok/Qwen CLIs, Ollama, LM Studio, custom compatible APIs, ACP
- [x] core: agents, workspaces, persistent conversations, task queue, channels, workflows, skills/MCP
- [x] core: HTTP + WebSocket server API
- [x] CLI app (chat, agents, tasks, workflows, providers, models, rea, serve, settings)
- [x] Web dashboard (React+Vite): sidebar, chat, steps, tasks, workflows, agents, REA, settings
- [x] Settings from brief: send shortcut, sort chats, unread group, show steps, compact actions, links, analytics, privacy, blur
- [x] REA integration (skill + MCP + one-shot analyze task)
- [x] Tests: 12 unit tests + 21-check E2E smoke
- [x] Build preview and verify
- [x] Dockerfile + compose for self-hosting
- [x] README + architecture notes
