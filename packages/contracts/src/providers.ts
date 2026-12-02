// Provider + model catalog.
// Reverse-engineered from OpenBot's provider descriptors (packages/contracts/src/agent-providers.ts)
// and OpenCode's public model catalog, then simplified to the providers OpenCrew drives directly.

export const PROVIDER_IDS = [
  "opencode",
  "gemini",
  "claude",
  "codex",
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
    id: "ollama",
    name: "Ollama",
    cliName: "Ollama",
    binary: "ollama",
    installHint: "https://ollama.com/download",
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
  readonly contextWindow?: number;
  readonly defaultReasoningEffort?: ReasoningEffort;
  readonly supportedReasoningEfforts?: readonly ReasoningEffort[];
  readonly reasoningEffortConfigurable?: boolean;
}

/**
 * OpenCode's free tier. Free models need no account on OpenCode, which makes them the
 * zero-setup default for OpenCrew. IDs come from OpenCode's public Zen/console catalog.
 */
export const OPENCODE_FREE_MODELS: readonly ModelOption[] = [
  {
    provider: "opencode",
    id: "opencode/big-pickle",
    name: "Big Pickle",
    description: "Free OpenCode model. No account needed.",
    free: true,
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: ["medium"],
    reasoningEffortConfigurable: false,
  },
  {
    provider: "opencode",
    id: "opencode/deepseek-v4-flash-free",
    name: "DeepSeek V4 Flash Free",
    description: "Free OpenCode model. Zero data retention.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/glm-5.3-flash-free",
    name: "GLM 5.3 Flash Free",
    description: "Free OpenCode model. Zero data retention.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/mimo-v2.5-free",
    name: "MiMo V2.5 Free",
    description: "Free OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/nemotron-3-ultra-free",
    name: "Nemotron 3 Ultra Free",
    description: "Free OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/nemotron-3.5-lightning-free",
    name: "Nemotron 3.5 Lightning Free",
    description: "Free OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/beam-free",
    name: "Beam Free",
    description: "Free OpenCode model.",
    free: true,
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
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
    id: "opencode/flint-40b-free",
    name: "Flint 40B Free",
    description: "Free OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/inkling-2-small-free",
    name: "Inkling 2 Small Free",
    description: "Free OpenCode model.",
    free: true,
  },
  {
    provider: "opencode",
    id: "opencode/longcat-2.5-free",
    name: "LongCat 2.5 Free",
    description: "Free OpenCode model.",
    free: true,
  },
] as const;

export const OPENCODE_DEFAULT_FREE_MODEL = "opencode/big-pickle";

export const GEMINI_MODELS: readonly ModelOption[] = [
  { provider: "gemini", id: "gemini-3-pro-preview", name: "Gemini 3 Pro", contextWindow: 1_000_000 },
  { provider: "gemini", id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", contextWindow: 1_000_000 },
  { provider: "gemini", id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", contextWindow: 1_000_000 },
  { provider: "gemini", id: "auto", name: "Auto (Gemini chooses)", description: "Let Gemini CLI route each turn." },
] as const;

export const CLAUDE_MODELS: readonly ModelOption[] = [
  { provider: "claude", id: "sonnet", name: "Claude Sonnet" },
  { provider: "claude", id: "opus", name: "Claude Opus" },
  { provider: "claude", id: "haiku", name: "Claude Haiku" },
] as const;

export const CODEX_MODELS: readonly ModelOption[] = [
  { provider: "codex", id: "gpt-6-luna", name: "GPT-6 Luna" },
  { provider: "codex", id: "gpt-5.6-luna", name: "GPT-5.6 Luna" },
] as const;

export const GROK_MODELS: readonly ModelOption[] = [
  { provider: "grok", id: "grok-4", name: "Grok 4" },
  { provider: "grok", id: "grok-code-fast-1", name: "Grok Code Fast" },
] as const;

/** Curated catalog. Live OpenCode models are merged in at runtime from `opencode models`. */
export const BUILTIN_MODELS: readonly ModelOption[] = [
  ...OPENCODE_FREE_MODELS,
  ...GEMINI_MODELS,
  ...CLAUDE_MODELS,
  ...CODEX_MODELS,
  ...GROK_MODELS,
] as const;

export function isFreeOpencodeModelName(name: string): boolean {
  return /\bfree$/iu.test(name.trim()) || /^big pickle$/iu.test(name.trim());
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
    case "grok":
      return "grok-code-fast-1";
    default:
      return "default";
  }
}