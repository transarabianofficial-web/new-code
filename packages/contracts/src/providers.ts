// Provider and model catalog. Remote APIs are called directly by OpenCrew; local
// runtimes and coding CLIs remain independent selectable providers.

export const PROVIDER_IDS = [
  "opencode",
  "openrouter",
  "nvidia",
  "groq",
  "deepseek",
  "glm",
  "openai",
  "anthropic-api",
  "gemini-api",
  "gemini",
  "claude",
  "codex",
  "qwen",
  "grok",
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
export type ProviderTransport = "cli-json" | "cli-text" | "openai-http" | "anthropic-http" | "acp";

export interface ProviderDescriptor {
  readonly id: ProviderId;
  readonly name: string;
  readonly cliName: string;
  /** Binary looked up on PATH for CLI-backed providers. */
  readonly binary: string;
  readonly installHint: string;
  readonly authKind: AuthKind;
  readonly transport: ProviderTransport;
  /** Environment variable holding this provider's API key. */
  readonly apiKeyEnv?: string;
  /** Fixed API endpoint for first-party HTTP integrations. */
  readonly apiBaseUrl?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly docsUrl?: string;
}

export const PROVIDERS: readonly ProviderDescriptor[] = [
  {
    id: "opencode", name: "OpenCode", cliName: "OpenCode CLI", binary: "opencode",
    installHint: "curl -fsSL https://opencode.ai/install | bash", authKind: "none",
    transport: "cli-json", docsUrl: "https://opencode.ai/docs/cli/",
  },
  {
    id: "openrouter", name: "OpenRouter", cliName: "OpenRouter API", binary: "",
    installHint: "Add an API key to browse free and paid hosted models.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "OPENROUTER_API_KEY", apiBaseUrl: "https://openrouter.ai/api/v1",
    docsUrl: "https://openrouter.ai/models",
  },
  {
    id: "nvidia", name: "NVIDIA API Catalog", cliName: "NVIDIA NIM API", binary: "",
    installHint: "Add an NVIDIA API key to use hosted NIM models.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "NVIDIA_API_KEY", apiBaseUrl: "https://integrate.api.nvidia.com/v1",
    docsUrl: "https://build.nvidia.com/",
  },
  {
    id: "groq", name: "Groq Cloud", cliName: "Groq API", binary: "",
    installHint: "Add a Groq API key. Free-tier quotas and model availability vary by account; check Groq's current limits and pricing.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "GROQ_API_KEY", apiBaseUrl: "https://api.groq.com/openai/v1",
    docsUrl: "https://console.groq.com/docs/",
  },
  {
    id: "deepseek", name: "DeepSeek API", cliName: "DeepSeek API", binary: "",
    installHint: "Add a DeepSeek API key. Current account pricing and model availability are set by DeepSeek.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "DEEPSEEK_API_KEY", apiBaseUrl: "https://api.deepseek.com/v1",
    docsUrl: "https://platform.deepseek.com/",
  },
  {
    id: "glm", name: "Z.AI GLM API", cliName: "Z.AI API", binary: "",
    installHint: "Add a Z.AI / BigModel API key to use GLM models.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "ZAI_API_KEY", apiBaseUrl: "https://open.bigmodel.cn/api/paas/v4",
    docsUrl: "https://open.bigmodel.cn/",
  },
  {
    id: "openai", name: "OpenAI API", cliName: "OpenAI API", binary: "",
    installHint: "Add an OpenAI API key. Model usage is billed by OpenAI.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "OPENAI_API_KEY", apiBaseUrl: "https://api.openai.com/v1",
    docsUrl: "https://platform.openai.com/docs/",
  },
  {
    id: "anthropic-api", name: "Claude API", cliName: "Anthropic Messages API", binary: "",
    installHint: "Add an Anthropic API key. Model usage is billed by Anthropic.", authKind: "api-key",
    transport: "anthropic-http", apiKeyEnv: "ANTHROPIC_API_KEY", apiBaseUrl: "https://api.anthropic.com/v1",
    docsUrl: "https://docs.anthropic.com/",
  },
  {
    id: "gemini-api", name: "Gemini API", cliName: "Gemini OpenAI-compatible API", binary: "",
    installHint: "Add a Gemini API key to use Google's hosted Gemini models.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "GEMINI_API_KEY", apiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    docsUrl: "https://ai.google.dev/gemini-api/docs",
  },
  {
    id: "gemini", name: "Gemini CLI", cliName: "Gemini CLI", binary: "gemini",
    installHint: "npm install -g @google/gemini-cli", authKind: "api-key", transport: "cli-json",
    apiKeyEnv: "GEMINI_API_KEY", env: { NO_COLOR: "1" }, docsUrl: "https://geminicli.com/docs/",
  },
  {
    id: "claude", name: "Claude Code", cliName: "Claude Code", binary: "claude",
    installHint: "npm install -g @anthropic-ai/claude-code", authKind: "oauth-browser",
    transport: "cli-json", docsUrl: "https://docs.claude.com/en/docs/claude-code",
  },
  {
    id: "codex", name: "Codex CLI", cliName: "Codex CLI", binary: "codex",
    installHint: "npm install -g @openai/codex", authKind: "oauth-device",
    transport: "cli-json", docsUrl: "https://github.com/openai/codex",
  },
  {
    id: "qwen", name: "Qwen Code", cliName: "Qwen Code CLI", binary: "qwen",
    installHint: "npm install -g @qwen-code/qwen-code", authKind: "oauth-browser",
    transport: "cli-json", apiKeyEnv: "OPENAI_API_KEY", env: { NO_COLOR: "1" },
    docsUrl: "https://github.com/QwenLM/qwen-code",
  },
  {
    id: "grok", name: "Grok CLI", cliName: "Grok CLI", binary: "grok",
    installHint: "npm install -g @vibe-kit/grok-cli", authKind: "api-key",
    transport: "cli-text", apiKeyEnv: "GROK_API_KEY",
  },
  {
    id: "ollama", name: "Ollama", cliName: "Ollama HTTP API", binary: "ollama",
    installHint: "Run Ollama, pull a model with `ollama pull <model>`, then connect to its local API. Per-account endpoints can be configured below.", authKind: "local",
    transport: "openai-http", apiBaseUrl: "http://127.0.0.1:11434/v1",
  },
  {
    id: "lmstudio", name: "LM Studio", cliName: "LM Studio HTTP API", binary: "lms",
    installHint: "Load a model in LM Studio, start its local server, then connect to its API. Per-account endpoints can be configured below.", authKind: "local",
    transport: "openai-http", apiBaseUrl: "http://127.0.0.1:1234/v1",
  },
  {
    id: "openai-compatible", name: "OpenAI-compatible endpoint", cliName: "Custom HTTP API", binary: "",
    installHint: "Connect an OpenAI-compatible server (local or hosted) with its /v1 base URL and optional API key in Provider Accounts.", authKind: "api-key",
    transport: "openai-http", apiKeyEnv: "OPENAI_API_KEY",
  },
  {
    id: "acp", name: "ACP agent", cliName: "Agent Client Protocol", binary: "",
    installHint: "Use a supported ACP profile: qwen --acp, goose acp, rea-agents mcp, or npx -y rea-agents@latest mcp.", authKind: "none", transport: "acp",
    docsUrl: "https://agentclientprotocol.com/",
  },
] as const;

export function providerDescriptor(id: ProviderId): ProviderDescriptor {
  const found = PROVIDERS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown provider: ${String(id)}`);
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


export const OPENCODE_DEFAULT_FREE_MODEL = "opencode/big-pickle";

export const GEMINI_MODELS: readonly ModelOption[] = [
  { provider: "gemini", id: "auto", name: "Auto (Gemini chooses)", description: "Let Gemini CLI route each turn.", free: true, contextWindow: 1_048_576 },
  { provider: "gemini", id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", contextWindow: 1_048_576, free: true },
  { provider: "gemini", id: "gemini-3.5-flash", name: "Gemini 3.5 Flash", contextWindow: 1_048_576, free: true },
  { provider: "gemini", id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite", contextWindow: 1_048_576, free: true },
  { provider: "gemini", id: "gemini-3-pro-preview", name: "Gemini 3 Pro", contextWindow: 1_000_000 },
  { provider: "gemini", id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", contextWindow: 1_000_000, free: true },
  { provider: "gemini", id: "gemma-3-27b-it", name: "Gemma 3 27B (Open Weights)", description: "Google open-weight Gemma via Gemini / `gemini gemma`.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "gemini", id: "gemma-3-12b-it", name: "Gemma 3 12B (Open Weights)", description: "Google open-weight Gemma via Gemini / `gemini gemma`.", free: true, openSource: true, contextWindow: 131_072 },
] as const;

export const CLAUDE_MODELS: readonly ModelOption[] = [
  { provider: "claude", id: "sonnet", name: "Claude Sonnet", contextWindow: 200_000 },
  { provider: "claude", id: "opus", name: "Claude Opus", contextWindow: 200_000 },
  { provider: "claude", id: "haiku", name: "Claude Haiku", contextWindow: 200_000 },
  { provider: "claude", id: "ollama/qwen3-coder:30b", name: "Ollama · Qwen3 Coder 30B (OSS)", description: "Run local open-source model through the Claude Code CLI via Ollama Anthropic API.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "claude", id: "ollama/deepseek-r1:8b", name: "Ollama · DeepSeek R1 8B (OSS)", description: "Run local open-source DeepSeek R1 through the Claude Code CLI.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "claude", id: "openrouter/deepseek/deepseek-r1:free", name: "OpenRouter · DeepSeek R1 (:free)", description: "Route Claude Code CLI to OpenRouter's free DeepSeek R1 endpoint.", free: true, openSource: true, contextWindow: 163_840 },
] as const;

export const CODEX_MODELS: readonly ModelOption[] = [
  { provider: "codex", id: "gpt-6-luna", name: "GPT-6 Luna", contextWindow: 272_000 },
  { provider: "codex", id: "gpt-5.6-luna", name: "GPT-5.6 Luna", contextWindow: 272_000 },
  { provider: "codex", id: "gpt-5.3-codex", name: "GPT-5.3 Codex", contextWindow: 200_000 },
  { provider: "codex", id: "ollama/gpt-oss:20b", name: "Codex --oss · GPT-OSS 20B", description: "OpenAI open-weight model via `codex exec --oss --local-provider ollama`.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "codex", id: "ollama/qwen3:8b", name: "Codex --oss · Qwen3 8B", description: "Local open-weight Qwen3 via `codex exec --oss --local-provider ollama`.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "codex", id: "ollama/deepseek-r1:8b", name: "Codex --oss · DeepSeek R1 8B", description: "Local open-weight DeepSeek R1 via `codex exec --oss --local-provider ollama`.", free: true, openSource: true, contextWindow: 128_000 },
] as const;

export const QWEN_MODELS: readonly ModelOption[] = [
  { provider: "qwen", id: "qwen3-coder-plus", name: "Qwen3 Coder Plus", description: "Free Qwen OAuth coding model via Qwen Code CLI.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "qwen", id: "qwen3-coder-30b", name: "Qwen3 Coder 30B A3B", description: "Open-source Qwen3 Coder 30B model.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "qwen", id: "qwen3-235b-a22b", name: "Qwen3 235B A22B", description: "Open-source MoE Qwen3 flagship.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "qwen", id: "qwen2.5-coder-32b", name: "Qwen2.5 Coder 32B", description: "Apache-2.0 open-weight coder model.", free: true, openSource: true, contextWindow: 131_072 },
] as const;

export const GROK_MODELS: readonly ModelOption[] = [
  { provider: "grok", id: "grok-4", name: "Grok 4", contextWindow: 256_000 },
  { provider: "grok", id: "grok-code-fast-1", name: "Grok Code Fast", contextWindow: 256_000 },
] as const;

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
  { provider: "ollama", id: "glm4:9b", name: "GLM-4 9B", description: "Open-weight Z.AI GLM-4 9B local model (`ollama pull glm4:9b`).", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "ollama", id: "qwen3:8b", name: "Qwen3 8B", description: "Apache-2.0 local open-source model (`ollama pull qwen3:8b`).", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "ollama", id: "qwen2.5-coder:7b", name: "Qwen2.5 Coder 7B", description: "Apache-2.0 fast local coder (`ollama pull qwen2.5-coder:7b`).", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "ollama", id: "deepseek-r1:8b", name: "DeepSeek R1 8B", description: "MIT local reasoning model (`ollama pull deepseek-r1:8b`).", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "ollama", id: "llama3.3:8b", name: "Llama 3.3 8B", description: "Meta open-weight local model.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "ollama", id: "gemma3:12b", name: "Gemma 3 12B", description: "Google open-weight local model.", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "ollama", id: "mistral:7b", name: "Mistral 7B", description: "Apache-2.0 Mistral local model.", free: true, openSource: true, contextWindow: 32_768 },
  { provider: "ollama", id: "phi4:14b", name: "Phi-4 14B", description: "MIT Microsoft Phi-4 local model.", free: true, openSource: true, contextWindow: 16_384 },
  { provider: "ollama", id: "codestral:22b", name: "Codestral 22B", description: "Mistral coding open-weight model.", free: true, openSource: true, contextWindow: 32_768 },
  { provider: "ollama", id: "gpt-oss:20b", name: "GPT-OSS 20B", description: "Apache-2.0 OpenAI open-weight local model.", free: true, openSource: true, contextWindow: 128_000 },
] as const;

export const LMSTUDIO_MODELS: readonly ModelOption[] = [
  { provider: "lmstudio", id: "qwen2.5-coder-7b-instruct", name: "Qwen2.5 Coder 7B Instruct", free: true, openSource: true, contextWindow: 32_768 },
  { provider: "lmstudio", id: "deepseek-r1-distill-qwen-7b", name: "DeepSeek R1 Distill Qwen 7B", free: true, openSource: true, contextWindow: 32_768 },
  { provider: "lmstudio", id: "llama-3.2-3b-instruct", name: "Llama 3.2 3B Instruct", free: true, openSource: true, contextWindow: 131_072 },
  { provider: "lmstudio", id: "mistral-nemo-12b", name: "Mistral Nemo 12B", free: true, openSource: true, contextWindow: 128_000 },
] as const;


export const NVIDIA_MODELS: readonly ModelOption[] = [
  { provider: "nvidia", id: "meta/llama-3.3-70b-instruct", name: "Llama 3.3 70B Instruct", description: "NVIDIA-hosted open-weight model; availability and free quota vary by account.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "nvidia", id: "nvidia/llama-3.1-nemotron-70b-instruct", name: "Nemotron 70B Instruct", description: "NVIDIA NIM hosted model; account quota and model availability may change.", free: true, openSource: true, contextWindow: 128_000 },
  { provider: "nvidia", id: "qwen/qwen2.5-coder-32b-instruct", name: "Qwen2.5 Coder 32B", free: true, openSource: true, contextWindow: 128_000 },
] as const;

export const GROQ_MODELS: readonly ModelOption[] = [
  { provider: "groq", id: "openai/gpt-oss-20b", name: "GPT-OSS 20B (Groq)", description: "Groq-hosted open-weight model; API usage may be billed per token. Check your account's current pricing and limits.", free: false, openSource: true, contextWindow: 131_072 },
] as const;

export const DEEPSEEK_API_MODELS: readonly ModelOption[] = [
  { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat", contextWindow: 128_000 },
  { provider: "deepseek", id: "deepseek-reasoner", name: "DeepSeek Reasoner", contextWindow: 128_000 },
] as const;

export const GLM_API_MODELS: readonly ModelOption[] = [
  { provider: "glm", id: "glm-4.5-air", name: "GLM-4.5 Air", description: "Hosted GLM model; check the provider for current free quota and pricing.", contextWindow: 131_072 },
  { provider: "glm", id: "glm-4.5", name: "GLM-4.5", contextWindow: 131_072 },
] as const;

export const OPENAI_API_MODELS: readonly ModelOption[] = [
  { provider: "openai", id: "gpt-4.1-mini", name: "GPT-4.1 mini", contextWindow: 1_047_576 },
  { provider: "openai", id: "gpt-4.1", name: "GPT-4.1", contextWindow: 1_047_576 },
] as const;

export const ANTHROPIC_API_MODELS: readonly ModelOption[] = [
  { provider: "anthropic-api", id: "claude-sonnet-4-20250514", name: "Claude Sonnet 4", contextWindow: 200_000 },
  { provider: "anthropic-api", id: "claude-opus-4-20250514", name: "Claude Opus 4", contextWindow: 200_000 },
  { provider: "anthropic-api", id: "claude-3-7-sonnet-latest", name: "Claude 3.7 Sonnet", contextWindow: 200_000 },
] as const;

export const GEMINI_API_MODELS: readonly ModelOption[] = [
  { provider: "gemini-api", id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", description: "Google-hosted chat model with a free tier; project-specific quotas and model access can change.", free: true, contextWindow: 1_048_576 },
  { provider: "gemini-api", id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", description: "Google-hosted Flash model with free-tier access; check current project limits.", free: true, contextWindow: 1_048_576 },
  { provider: "gemini-api", id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", description: "Low-latency model with free-tier access; project-specific quotas apply.", free: true, contextWindow: 1_048_576 },
] as const;

/** Curated catalog. Live HTTP API models are merged in at runtime. */
export const BUILTIN_MODELS: readonly ModelOption[] = [
  ...OPENCODE_FREE_MODELS,
  ...OPENAI_API_MODELS,
  ...ANTHROPIC_API_MODELS,
  ...GEMINI_API_MODELS,
  ...NVIDIA_MODELS,
  ...GROQ_MODELS,
  ...DEEPSEEK_API_MODELS,
  ...GLM_API_MODELS,
  ...GEMINI_MODELS,
  ...CLAUDE_MODELS,
  ...CODEX_MODELS,
  ...QWEN_MODELS,
  ...GROK_MODELS,
  ...OPENROUTER_FREE_MODELS,
  ...OLLAMA_MODELS,
  ...LMSTUDIO_MODELS,
] as const;

export function isFreeModelName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return /:free$|(?:^|[-_ ])free(?:$|[-_ ])/u.test(lower);
}

export function isFreeOpencodeModelName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return /\bfree\b|:free$|^(?:opencode\/)?big[- ]pickle$/u.test(lower) || lower.startsWith("ollama/");
}

export function modelsForProvider(id: ProviderId): readonly ModelOption[] {
  return BUILTIN_MODELS.filter((m) => m.provider === id);
}

/** Maximum context window in tokens. Live/custom models use conservative family defaults. */
export function contextWindowForModel(provider: ProviderId, modelId?: string): number {
  const cleanId = (modelId ?? "").trim();
  const exact = BUILTIN_MODELS.find((m) => (m.provider === provider && m.id === cleanId) || m.id === cleanId);
  if (exact?.contextWindow) return exact.contextWindow;

  const lower = cleanId.toLowerCase();
  if (lower.includes("gemini")) return 1_048_576;
  if (lower.includes("gemma")) return 131_072;
  if (lower.includes("claude")) return 200_000;
  if (lower.includes("gpt-6") || lower.includes("gpt-5.6")) return 272_000;
  if (lower.includes("gpt-5") || lower.includes("gpt-4.1")) return 200_000;
  if (lower.includes("grok")) return 256_000;
  if (lower.includes("qwen3-coder")) return 262_144;
  if (lower.includes("deepseek")) return 163_840;
  if (lower.includes("glm-5") || lower.includes("mimo")) return 200_000;
  if (lower.includes("glm")) return 131_072;
  if (lower.includes("ollama")) return 128_000;

  switch (provider) {
    case "opencode": return 200_000;
    case "gemini":
    case "gemini-api": return 1_048_576;
    case "claude":
    case "anthropic-api": return 200_000;
    case "codex": return 272_000;
    case "grok": return 256_000;
    case "qwen":
    case "openrouter":
    case "nvidia":
    case "groq": return 131_072;
    case "ollama": return 128_000;
    case "lmstudio": return 32_768;
    default: return 128_000;
  }
}

export function formatCompactTokens(tokens: number): string {
  const safe = Math.max(0, Math.round(tokens));
  if (safe >= 1_000_000) {
    const val = safe / 1_000_000;
    return Number.isInteger(val) ? `${val}M` : `${val.toFixed(1)}M`;
  }
  if (safe >= 1_000) {
    const val = safe / 1_000;
    return val >= 100 || Number.isInteger(val) ? `${Math.round(val)}k` : `${val.toFixed(1)}k`;
  }
  return String(safe);
}

export function defaultModelForProvider(id: ProviderId): string {
  switch (id) {
    case "opencode": return OPENCODE_DEFAULT_FREE_MODEL;
    case "openrouter": return "deepseek/deepseek-r1:free";
    case "nvidia": return "meta/llama-3.3-70b-instruct";
    case "groq": return "openai/gpt-oss-20b";
    case "deepseek": return "deepseek-chat";
    case "glm": return "glm-4.5-air";
    case "openai": return "gpt-4.1-mini";
    case "anthropic-api": return "claude-sonnet-4-20250514";
    case "gemini-api": return "gemini-4-hydrogen";
    case "gemini": return "auto";
    case "claude": return "sonnet";
    case "codex": return "gpt-6-luna";
    case "qwen": return "qwen3-coder-plus";
    case "grok": return "grok-code-fast-1";
    case "ollama": return "qwen3:8b";
    case "lmstudio": return "qwen2.5-coder-7b-instruct";
    default: return "default";
  }
}