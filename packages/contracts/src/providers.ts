// Provider + model catalog.
// Covers CLI coding agents (OpenCode, Gemini, Claude, Codex, Qwen, Grok),
// local open-source runtimes (Ollama, LM Studio), API providers (Groq, NVIDIA NIM,
// DeepSeek, GLM, TokenRouter, Cloudflare Workers AI, OpenRouter), custom OpenAI-compatible endpoints, and ACP agents.

export const PROVIDER_IDS = [
  "opencode",
  "gemini",
  "claude",
  "codex",
  "qwen",
  "grok",
  "groq",
  "nvidia",
  "deepseek",
  "glm",
  "tokenrouter",
  "cloudflare",
  "openrouter",
  "ollama",
  "lmstudio",
  "openai-compatible",
  "acp",
] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

export type AuthKind = "none" | "api-key" | "oauth-device" | "oauth-browser" | "local";

export type ProviderTransport = "cli-json" | "cli-text" | "openai-http" | "acp";

export interface ProviderDescriptor {
  readonly id: ProviderId;
  readonly name: string;
  readonly cliName: string;
  /** Binary we look for on PATH. */
  readonly binary: string;
  readonly installHint: string;
  readonly authKind: AuthKind;
  readonly transport: ProviderTransport;
  /** Env var that holds the API key, when authKind is api-key. */
  readonly apiKeyEnv?: string;
  /** Optional secondary identifier needed by an API provider (e.g. Cloudflare account ID). */
  readonly accountIdEnv?: string;
  readonly accountIdLabel?: string;
  readonly accountIdRequired?: boolean;
  /** Extra env vars always set when spawning (e.g. NO_COLOR). */
  readonly env?: Readonly<Record<string, string>>;
  readonly docsUrl?: string;
}

export const PROVIDERS: readonly ProviderDescriptor[] = [
  {
    id: "opencode",
    name: "OpenCode",
    cliName: "OpenCode CLI",
    binary: "opencode",
    installHint: "curl -fsSL https://opencode.ai/install | bash",
    authKind: "none",
    transport: "cli-json",
    docsUrl: "https://opencode.ai/docs/cli/",
  },
  {
    id: "gemini",
    name: "Gemini",
    cliName: "Gemini CLI",
    binary: "gemini",
    installHint: "npm install -g @google/gemini-cli",
    authKind: "api-key",
    transport: "cli-json",
    apiKeyEnv: "GEMINI_API_KEY",
    env: { NO_COLOR: "1" },
    docsUrl: "https://geminicli.com/docs/",
  },
  {
    id: "claude",
    name: "Claude",
    cliName: "Claude Code",
    binary: "claude",
    installHint: "npm install -g @anthropic-ai/claude-code",
    authKind: "oauth-browser",
    transport: "cli-json",
    docsUrl: "https://docs.claude.com/en/docs/claude-code",
  },
  {
    id: "codex",
    name: "ChatGPT",
    cliName: "Codex CLI",
    binary: "codex",
    installHint: "npm install -g @openai/codex",
    authKind: "oauth-device",
    transport: "cli-json",
    docsUrl: "https://github.com/openai/codex",
  },
  {
    id: "qwen",
    name: "Qwen Code",
    cliName: "Qwen Code CLI",
    binary: "qwen",
    installHint: "npm install -g @qwen-code/qwen-code",
    authKind: "oauth-browser",
    transport: "cli-json",
    apiKeyEnv: "OPENAI_API_KEY",
    env: { NO_COLOR: "1" },
    docsUrl: "https://github.com/QwenLM/qwen-code",
  },
  {
    id: "grok",
    name: "Grok",
    cliName: "Grok CLI",
    binary: "grok",
    installHint: "npm install -g @vibe-kit/grok-cli",
    authKind: "api-key",
    transport: "cli-text",
    apiKeyEnv: "GROK_API_KEY",
  },
  {
    id: "groq",
    name: "Groq",
    cliName: "Groq API",
    binary: "",
    installHint: "Create a Groq API key. Uses Groq's OpenAI-compatible API.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "GROQ_API_KEY",
    docsUrl: "https://console.groq.com/docs/quickstart",
  },
  {
    id: "nvidia",
    name: "NVIDIA NIM",
    cliName: "NVIDIA API",
    binary: "",
    installHint: "Create an NVIDIA API key in the NVIDIA NIM catalog. Uses the OpenAI-compatible chat API.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "NVIDIA_API_KEY",
    docsUrl: "https://build.nvidia.com/",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    cliName: "DeepSeek API",
    binary: "",
    installHint: "Add a DeepSeek API key in Settings → Providers. OpenCode can also route DeepSeek models through ACP.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "DEEPSEEK_API_KEY",
    docsUrl: "https://platform.deepseek.com/",
  },
  {
    id: "glm",
    name: "GLM (Zhipu AI)",
    cliName: "GLM API",
    binary: "",
    installHint: "Add a Zhipu AI API key in Settings → Providers. OpenCode uses the OpenAI-compatible GLM endpoint through ACP.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "GLM_API_KEY",
    docsUrl: "https://open.bigmodel.cn/",
  },
  {
    id: "tokenrouter",
    name: "TokenRouter",
    cliName: "TokenRouter API",
    binary: "",
    installHint: "Add a TokenRouter API key in Settings → Providers. Override TOKENROUTER_BASE_URL if your account uses a different endpoint.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "TOKENROUTER_API_KEY",
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    cliName: "Cloudflare Workers AI API",
    binary: "",
    installHint: "Requires a Cloudflare Workers AI API token and Account ID.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "CLOUDFLARE_API_TOKEN",
    accountIdEnv: "CLOUDFLARE_ACCOUNT_ID",
    accountIdLabel: "Cloudflare Account ID",
    accountIdRequired: true,
    docsUrl: "https://developers.cloudflare.com/workers-ai/",
  },
  {
    id: "openrouter",
    name: "OpenRouter (Free OSS)",
    cliName: "OpenRouter API",
    binary: "",
    installHint: "Free :free open-source models (DeepSeek, Qwen3, Llama 3.3, Gemma 3) — also works inside OpenCode & Claude CLIs.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "OPENROUTER_API_KEY",
    docsUrl: "https://openrouter.ai/models?max_price=0",
  },
  {
    id: "ollama",
    name: "Ollama",
    cliName: "Ollama",
    binary: "ollama",
    installHint: "https://ollama.com/download (100% free local open-source weights; works with OpenCode, Codex --oss & Claude)",
    authKind: "local",
    transport: "openai-http",
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    cliName: "LM Studio",
    binary: "lms",
    installHint: "https://lmstudio.ai/",
    authKind: "local",
    transport: "openai-http",
  },
  {
    id: "openai-compatible",
    name: "OpenAI-compatible",
    cliName: "HTTP endpoint",
    binary: "",
    installHint: "Set a base URL and key in Settings > Providers.",
    authKind: "api-key",
    transport: "openai-http",
    apiKeyEnv: "OPENAI_API_KEY",
  },
  {
    id: "acp",
    name: "ACP agent",
    cliName: "Agent Client Protocol",
    binary: "",
    installHint: "Point OpenCrew at any ACP agent command (Goose, Qwen Code, REA...).",
    authKind: "none",
    transport: "acp",
    docsUrl: "https://agentclientprotocol.com/",
  },
] as const;

export function providerDescriptor(id: ProviderId): ProviderDescriptor {
  const found = PROVIDERS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown provider: ${id}`);
  return found;
}

export type ReasoningEffort = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelOption {
  readonly provider: ProviderId;
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly free?: boolean;
  readonly openSource?: boolean;
  readonly contextWindow?: number;
  readonly defaultReasoningEffort?: ReasoningEffort;
  readonly supportedReasoningEfforts?: readonly ReasoningEffort[];
  readonly reasoningEffortConfigurable?: boolean;
}

/**
 * OpenCode's free tier + live open-source models (`opencode models` + OSS CLI bridges).
 * Free models need no account on OpenCode, which makes them the zero-setup default for OpenCrew.
 */
export const OPENCODE_FREE_MODELS: readonly ModelOption[] = [
  {
    provider: "opencode",
    id: "opencode/big-pickle",
    name: "Big Pickle",
    description: "Free OpenCode default model. No account needed.",
    free: true,
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: ["medium"],
    reasoningEffortConfigurable: false,
  },
  {
    provider: "opencode",
    id: "opencode/beam-free",
    name: "Beam Free",
    description: "Free OpenCode reasoning model.",
    free: true,
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
  },
  {
    provider: "opencode",
    id: "opencode/deepseek-v4.1-flash-free",
    name: "DeepSeek V4.1 Flash Free",
    description: "Free open-weight DeepSeek V4.1 Flash via OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/deepseek-v4-flash-free",
    name: "DeepSeek V4 Flash Free",
    description: "Free open-weight DeepSeek V4 Flash model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/glm-5.3-flash-free",
    name: "GLM 5.3 Flash Free",
    description: "Free open-weight GLM 5.3 Flash model. Zero data retention.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/glm-5-free",
    name: "GLM 5 Free",
    description: "Free Z.AI GLM-5 reasoning & agentic coding model via OpenCode.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/glm-4.7-free",
    name: "GLM 4.7 Free",
    description: "Free Z.AI GLM-4.7 Flash coding & tool-calling model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/glm-4.5-air-free",
    name: "GLM 4.5 Air Free",
    description: "Free open-weight Z.AI GLM-4.5 Air model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "openrouter/z-ai/glm-4.5-air:free",
    name: "OpenRouter · GLM 4.5 Air (:free)",
    description: "Free open-weight Z.AI GLM 4.5 Air bridged into OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "openrouter/z-ai/glm-4.7-flash:free",
    name: "OpenRouter · GLM 4.7 Flash (:free)",
    description: "Free open-weight Z.AI GLM 4.7 Flash bridged into OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "ollama/glm4:9b",
    name: "Ollama · GLM-4 9B (OSS)",
    description: "Local open-weight GLM-4 9B running inside OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/mimo-v2.6-flash-free",
    name: "MiMo V2.6 Flash Free",
    description: "Free open-weight Xiaomi MiMo V2.6 Flash via OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/mimo-v2.5-free",
    name: "MiMo V2.5 Free",
    description: "Free open-weight Xiaomi MiMo V2.5 model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/nemotron-3.5-super-vl-free",
    name: "Nemotron 3.5 Super VL Free",
    description: "Free open-weight NVIDIA Nemotron 3.5 Vision-Language model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/nemotron-3.5-lightning-free",
    name: "Nemotron 3.5 Lightning Free",
    description: "Free open-weight NVIDIA Nemotron 3.5 fast model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/nemotron-3-ultra-free",
    name: "Nemotron 3 Ultra Free",
    description: "Free open-weight NVIDIA Nemotron 3 Ultra model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/hy4-flash-free",
    name: "HY4 Flash Free",
    description: "Free open-weight HY4 Flash model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/flint-40b-free",
    name: "Flint 40B Free",
    description: "Free open-weight 40B OpenCode model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/iceman-free",
    name: "Iceman Free",
    description: "Free stealth OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/inkling-2-small-free",
    name: "Inkling 2 Small Free",
    description: "Free fast OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/longcat-2.5-free",
    name: "LongCat 2.5 Free",
    description: "Free OpenCode LongCat 2.5 cloud model.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "opencode/longcat-2.5-free",
    name: "LongCat 2.5 Free",
    description: "Free long-context OpenCode model.",
    free: true,
  },
  // Open-source & :free providers bridged directly into OpenCode CLI via opencode.json
  {
    provider: "opencode",
    id: "ollama/qwen3:8b",
    name: "Ollama · Qwen3 8B",
    description: "Run local open-weight Qwen3 8B inside OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "ollama/qwen2.5-coder:7b",
    name: "Ollama · Qwen2.5 Coder 7B",
    description: "Run local open-weight Qwen2.5 Coder 7B inside OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "ollama/deepseek-r1:8b",
    name: "Ollama · DeepSeek R1 8B",
    description: "Run local open-weight DeepSeek R1 reasoning inside OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "ollama/gpt-oss:20b",
    name: "Ollama · GPT-OSS 20B",
    description: "Run local open-weight GPT-OSS 20B inside OpenCode CLI.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "openrouter/deepseek/deepseek-r1:free",
    name: "OpenRouter · DeepSeek R1 (:free)",
    description: "Free open-weight DeepSeek R1 bridged into OpenCode CLI (uses OPENROUTER_API_KEY).",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "openrouter/qwen/qwen3-coder:free",
    name: "OpenRouter · Qwen3 Coder (:free)",
    description: "Free open-weight Qwen3 Coder bridged into OpenCode CLI (uses OPENROUTER_API_KEY).",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "openrouter/meta-llama/llama-3.3-70b-instruct:free",
    name: "OpenRouter · Llama 3.3 70B (:free)",
    description: "Free open-weight Llama 3.3 70B bridged into OpenCode CLI (uses OPENROUTER_API_KEY).",
    free: true,
    openSource: true,
  },
] as const;

/**
 * Curated external providers that OpenCode can call through its ACP transport.
 * The OpenCrew provider remains `opencode`; the model prefix selects the upstream.
 */
export const OPENCODE_ACP_MODELS: readonly ModelOption[] = [
  {
    provider: "opencode",
    id: "deepseek/deepseek-chat",
    name: "DeepSeek · Chat (ACP)",
    description: "OpenCode ACP → DeepSeek. Add a DeepSeek key under Settings → Providers.",
    openSource: true,
  },
  {
    provider: "opencode",
    id: "deepseek/deepseek-reasoner",
    name: "DeepSeek · Reasoner (ACP)",
    description: "OpenCode ACP → DeepSeek reasoning API. Add a DeepSeek key under Settings → Providers.",
    openSource: true,
  },
  {
    provider: "opencode",
    id: "nvidia/meta/llama-3.3-70b-instruct",
    name: "NVIDIA NIM · Llama 3.3 70B (ACP)",
    description: "OpenCode ACP → NVIDIA NIM. Add an NVIDIA key under Settings → Providers.",
    openSource: true,
  },
  {
    provider: "opencode",
    id: "nvidia/deepseek-ai/deepseek-r1",
    name: "NVIDIA NIM · DeepSeek R1 (ACP)",
    description: "OpenCode ACP → NVIDIA NIM. Add an NVIDIA key under Settings → Providers.",
    openSource: true,
  },
  {
    provider: "opencode",
    id: "glm/glm-4-plus",
    name: "GLM · 4 Plus (ACP)",
    description: "OpenCode ACP → Zhipu AI. Add a GLM key under Settings → Providers.",
    openSource: true,
  },
  {
    provider: "opencode",
    id: "glm/glm-4-flash",
    name: "GLM · 4 Flash (ACP)",
    description: "OpenCode ACP → Zhipu AI. Add a GLM key under Settings → Providers.",
    openSource: true,
  },
  {
    provider: "opencode",
    id: "tokenrouter/auto",
    name: "TokenRouter · Auto (ACP)",
    description: "OpenCode ACP → TokenRouter. Add a TokenRouter key under Settings → Providers.",
  },
  {
    provider: "opencode",
    id: "tokenrouter/z-ai/glm-5.3-free",
    name: "TokenRouter · GLM 5.3 Free (ACP)",
    description: "OpenCode ACP → TokenRouter free route. Add a TokenRouter key under Settings → Providers.",
    free: true,
    openSource: true,
  },
  {
    provider: "opencode",
    id: "tokenrouter/minimax-3",
    name: "TokenRouter · MiniMax 3 (ACP)",
    description: "OpenCode ACP → TokenRouter. Add a TokenRouter key under Settings → Providers.",
  },
] as const;

export const OPENCODE_DEFAULT_FREE_MODEL = "opencode/big-pickle";

export const GEMINI_MODELS: readonly ModelOption[] = [
  { provider: "gemini", id: "auto", name: "Auto (Gemini chooses)", description: "Let Gemini CLI route each turn.", free: true },
  { provider: "gemini", id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", contextWindow: 1_048_576, free: true },
  { provider: "gemini", id: "gemini-3.5-flash", name: "Gemini 3.5 Flash", contextWindow: 1_048_576, free: true },
  { provider: "gemini", id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite", contextWindow: 1_048_576, free: true },
  { provider: "gemini", id: "gemini-3-pro-preview", name: "Gemini 3 Pro", contextWindow: 1_000_000 },
  { provider: "gemini", id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", contextWindow: 1_000_000, free: true },
  { provider: "gemini", id: "gemma-3-27b-it", name: "Gemma 3 27B (Open Weights)", description: "Google open-weight Gemma via Gemini / `gemini gemma`.", free: true, openSource: true },
  { provider: "gemini", id: "gemma-3-12b-it", name: "Gemma 3 12B (Open Weights)", description: "Google open-weight Gemma via Gemini / `gemini gemma`.", free: true, openSource: true },
] as const;

export const CLAUDE_MODELS: readonly ModelOption[] = [
  { provider: "claude", id: "sonnet", name: "Claude Sonnet" },
  { provider: "claude", id: "opus", name: "Claude Opus" },
  { provider: "claude", id: "haiku", name: "Claude Haiku" },
  { provider: "claude", id: "ollama/qwen3-coder:30b", name: "Ollama · Qwen3 Coder 30B (OSS)", description: "Run local open-source model inside Claude Code CLI via Ollama Anthropic API.", free: true, openSource: true },
  { provider: "claude", id: "ollama/deepseek-r1:8b", name: "Ollama · DeepSeek R1 8B (OSS)", description: "Run local open-source DeepSeek R1 inside Claude Code CLI.", free: true, openSource: true },
  { provider: "claude", id: "openrouter/deepseek/deepseek-r1:free", name: "OpenRouter · DeepSeek R1 (:free)", description: "Route Claude Code CLI to OpenRouter's free DeepSeek R1 endpoint.", free: true, openSource: true },
] as const;

export const CODEX_MODELS: readonly ModelOption[] = [
  { provider: "codex", id: "gpt-6-luna", name: "GPT-6 Luna" },
  { provider: "codex", id: "gpt-5.6-luna", name: "GPT-5.6 Luna" },
  { provider: "codex", id: "gpt-5.3-codex", name: "GPT-5.3 Codex" },
  { provider: "codex", id: "ollama/gpt-oss:20b", name: "Codex --oss · GPT-OSS 20B", description: "OpenAI open-weight model via `codex exec --oss --local-provider ollama`.", free: true, openSource: true },
  { provider: "codex", id: "ollama/qwen3:8b", name: "Codex --oss · Qwen3 8B", description: "Local open-weight Qwen3 via `codex exec --oss --local-provider ollama`.", free: true, openSource: true },
  { provider: "codex", id: "ollama/deepseek-r1:8b", name: "Codex --oss · DeepSeek R1 8B", description: "Local open-weight DeepSeek R1 via `codex exec --oss --local-provider ollama`.", free: true, openSource: true },
] as const;

export const QWEN_MODELS: readonly ModelOption[] = [
  { provider: "qwen", id: "qwen3-coder-plus", name: "Qwen3 Coder Plus", description: "Free Qwen OAuth coding model via Qwen Code CLI.", free: true, openSource: true },
  { provider: "qwen", id: "qwen3-coder-30b", name: "Qwen3 Coder 30B A3B", description: "Open-source Qwen3 Coder 30B model.", free: true, openSource: true },
  { provider: "qwen", id: "qwen3-235b-a22b", name: "Qwen3 235B A22B", description: "Open-source MoE Qwen3 flagship.", free: true, openSource: true },
  { provider: "qwen", id: "qwen2.5-coder-32b", name: "Qwen2.5 Coder 32B", description: "Apache-2.0 open-weight coder model.", free: true, openSource: true },
] as const;

export const GROK_MODELS: readonly ModelOption[] = [
  { provider: "grok", id: "grok-4", name: "Grok 4" },
  { provider: "grok", id: "grok-code-fast-1", name: "Grok Code Fast" },
] as const;

export const GROQ_MODELS: readonly ModelOption[] = [
  { provider: "groq", id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B Versatile (Groq)", openSource: true },
  { provider: "groq", id: "llama-3.1-8b-instant", name: "Llama 3.1 8B Instant (Groq)", openSource: true },
];

export const NVIDIA_MODELS: readonly ModelOption[] = [
  { provider: "nvidia", id: "meta/llama-3.3-70b-instruct", name: "Llama 3.3 70B Instruct (NVIDIA NIM)", openSource: true },
  { provider: "nvidia", id: "nvidia/llama-3.1-nemotron-70b-instruct", name: "Llama 3.1 Nemotron 70B (NVIDIA NIM)", openSource: true },
];

export const DEEPSEEK_MODELS: readonly ModelOption[] = [
  { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat", openSource: true },
  { provider: "deepseek", id: "deepseek-reasoner", name: "DeepSeek Reasoner", openSource: true },
];

export const GLM_MODELS: readonly ModelOption[] = [
  { provider: "glm", id: "glm-4-plus", name: "GLM-4 Plus", openSource: true },
  { provider: "glm", id: "glm-4-flash", name: "GLM-4 Flash", openSource: true },
];

export const TOKENROUTER_MODELS: readonly ModelOption[] = [
  { provider: "tokenrouter", id: "auto", name: "TokenRouter Auto" },
  { provider: "tokenrouter", id: "z-ai/glm-5.3-free", name: "GLM 5.3 Free (TokenRouter)", free: true, openSource: true },
  { provider: "tokenrouter", id: "minimax-3", name: "MiniMax 3 (TokenRouter)" },
];

export const CLOUDFLARE_MODELS: readonly ModelOption[] = [
  { provider: "cloudflare", id: "@cf/meta/llama-3.1-8b-instruct", name: "Llama 3.1 8B Instruct (Workers AI)", openSource: true },
];

export const OPENROUTER_FREE_MODELS: readonly ModelOption[] = [
  { provider: "openrouter", id: "z-ai/glm-4.5-air:free", name: "GLM 4.5 Air (:free)", description: "Free open-weight Z.AI GLM-4.5 Air on OpenRouter free tier.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "openrouter", id: "z-ai/glm-4.7-flash:free", name: "GLM 4.7 Flash (:free)", description: "Free fast Z.AI GLM-4.7 Flash on OpenRouter free tier.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "openrouter", id: "deepseek/deepseek-r1:free", name: "DeepSeek R1 (:free)", description: "MIT open-source reasoning model on OpenRouter free tier.", free: true, openSource: true, contextWindow: 163_840 },
  { provider: "openrouter", id: "deepseek/deepseek-chat-v3-0324:free", name: "DeepSeek V3 0324 (:free)", description: "Open-weight DeepSeek V3 on OpenRouter free tier.", free: true, openSource: true, contextWindow: 163_840 },
  { provider: "openrouter", id: "qwen/qwen3-coder:free", name: "Qwen3 Coder 480B (:free)", description: "Apache-2.0 Qwen3 Coder MoE on OpenRouter free tier.", free: true, openSource: true, contextWindow: 262_144 },
  { provider: "openrouter", id: "qwen/qwen3-235b-a22b:free", name: "Qwen3 235B A22B (:free)", description: "Apache-2.0 Qwen3 MoE on OpenRouter free tier.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "openrouter", id: "meta-llama/llama-3.3-70b-instruct:free", name: "Llama 3.3 70B Instruct (:free)", description: "Meta open-weight Llama 3.3 70B on OpenRouter free tier.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "openrouter", id: "google/gemma-3-27b-it:free", name: "Gemma 3 27B (:free)", description: "Google open-weight Gemma 3 27B on OpenRouter free tier.", free: true, openSource: true, contextWindow: 96_000 },
  { provider: "openrouter", id: "mistralai/mistral-small-3.1-24b-instruct:free", name: "Mistral Small 3.1 24B (:free)", description: "Apache-2.0 Mistral Small 3.1 on OpenRouter free tier.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "openrouter", id: "nvidia/nemotron-nano-9b-v2:free", name: "NVIDIA Nemotron Nano 9B (:free)", description: "Open-weight NVIDIA Nemotron Nano 9B free tier.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "openrouter", id: "openai/gpt-oss-20b:free", name: "OpenAI GPT-OSS 20B (:free)", description: "Apache-2.0 OpenAI open-weight model on OpenRouter free tier.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "openrouter", id: "moonshotai/kimi-k2:free", name: "Kimi K2 (:free)", description: "Open-weight Moonshot Kimi K2 agentic model.", free: true, openSource: true, contextWindow: 131_072 },
] as const;

export const OLLAMA_MODELS: readonly ModelOption[] = [
  { provider: "ollama", id: "glm4:9b", name: "GLM-4 9B", description: "Open-weight Z.AI GLM-4 9B local model (`ollama pull glm4:9b`).", free: true, openSource: true },
  { provider: "ollama", id: "qwen3:8b", name: "Qwen3 8B", description: "Apache-2.0 local open-source model (`ollama pull qwen3:8b`).", free: true, openSource: true },
  { provider: "ollama", id: "qwen2.5-coder:7b", name: "Qwen2.5 Coder 7B", description: "Apache-2.0 fast local coder (`ollama pull qwen2.5-coder:7b`).", free: true, openSource: true },
  { provider: "ollama", id: "deepseek-r1:8b", name: "DeepSeek R1 8B", description: "MIT local reasoning model (`ollama pull deepseek-r1:8b`).", free: true, openSource: true },
  { provider: "ollama", id: "llama3.3:8b", name: "Llama 3.3 8B", description: "Meta open-weight local model.", free: true, openSource: true },
  { provider: "ollama", id: "gemma3:12b", name: "Gemma 3 12B", description: "Google open-weight local model.", free: true, openSource: true },
  { provider: "ollama", id: "mistral:7b", name: "Mistral 7B", description: "Apache-2.0 Mistral local model.", free: true, openSource: true },
  { provider: "ollama", id: "phi4:14b", name: "Phi-4 14B", description: "MIT Microsoft Phi-4 local model.", free: true, openSource: true },
  { provider: "ollama", id: "codestral:22b", name: "Codestral 22B", description: "Mistral coding open-weight model.", free: true, openSource: true },
  { provider: "ollama", id: "gpt-oss:20b", name: "GPT-OSS 20B", description: "Apache-2.0 OpenAI open-weight local model.", free: true, openSource: true },
] as const;

export const LMSTUDIO_MODELS: readonly ModelOption[] = [
  { provider: "lmstudio", id: "qwen2.5-coder-7b-instruct", name: "Qwen2.5 Coder 7B Instruct", free: true, openSource: true },
  { provider: "lmstudio", id: "deepseek-r1-distill-qwen-7b", name: "DeepSeek R1 Distill Qwen 7B", free: true, openSource: true },
  { provider: "lmstudio", id: "llama-3.2-3b-instruct", name: "Llama 3.2 3B Instruct", free: true, openSource: true },
  { provider: "lmstudio", id: "mistral-nemo-12b", name: "Mistral Nemo 12B", free: true, openSource: true },
] as const;

/** Curated catalog. Live CLI & HTTP models are merged in at runtime. */
export const BUILTIN_MODELS: readonly ModelOption[] = [
  ...OPENCODE_FREE_MODELS,
  ...OPENCODE_ACP_MODELS,
  ...GEMINI_MODELS,
  ...CLAUDE_MODELS,
  ...CODEX_MODELS,
  ...QWEN_MODELS,
  ...GROK_MODELS,
  ...GROQ_MODELS,
  ...NVIDIA_MODELS,
  ...DEEPSEEK_MODELS,
  ...GLM_MODELS,
  ...TOKENROUTER_MODELS,
  ...CLOUDFLARE_MODELS,
  ...OPENROUTER_FREE_MODELS,
  ...OLLAMA_MODELS,
  ...LMSTUDIO_MODELS,
] as const;

export function isFreeOpencodeModelName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return /\bfree\b|:free$|^(?:opencode\/)?big[- ]pickle$/u.test(lower) || lower.startsWith("ollama/");
}

export function modelsForProvider(id: ProviderId): readonly ModelOption[] {
  return BUILTIN_MODELS.filter((m) => m.provider === id);
}

export function defaultModelForProvider(id: ProviderId): string {
  switch (id) {
    case "opencode":
      return OPENCODE_DEFAULT_FREE_MODEL;
    case "gemini":
      return "auto";
    case "claude":
      return "sonnet";
    case "codex":
      return "gpt-6-luna";
    case "qwen":
      return "qwen3-coder-plus";
    case "grok":
      return "grok-code-fast-1";
    case "groq":
      return "llama-3.3-70b-versatile";
    case "nvidia":
      return "meta/llama-3.3-70b-instruct";
    case "deepseek":
      return "deepseek-chat";
    case "glm":
      return "glm-4-flash";
    case "tokenrouter":
      return "auto";
    case "cloudflare":
      return "@cf/meta/llama-3.1-8b-instruct";
    case "openrouter":
      return "deepseek/deepseek-r1:free";
    case "ollama":
      return "qwen3:8b";
    case "lmstudio":
      return "qwen2.5-coder-7b-instruct";
    default:
      return "default";
  }
}
