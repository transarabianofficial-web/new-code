import type { ProviderId } from "@opencrew/contracts";
import type { ProviderAdapter, RunContext, RunResult } from "./types";

/**
 * Adapter for OpenAI-compatible HTTP endpoints: Ollama, LM Studio, OpenRouter, vLLM,
 * and any custom base URL. Streams /chat/completions with SSE.
 */
export class OpenAiHttpAdapter implements ProviderAdapter {
  constructor(
    readonly id: ProviderId,
    private readonly baseUrl: string,
    private readonly apiKey?: string,
    private readonly configurationError?: string,
  ) {}

  async detect(): Promise<{ installed: boolean; version?: string; detail?: string }> {
    if (this.configurationError) return { installed: false, detail: this.configurationError };
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/models`, {
        headers: this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {},
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) return { installed: false, detail: `HTTP ${response.status}` };
      return { installed: true, version: "openai-compatible" };
    } catch (error) {
      return { installed: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async run(ctx: RunContext): Promise<RunResult> {
    if (this.configurationError) throw new Error(this.configurationError);
    const url = `${this.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const started = Date.now();
    let text = "";
    let inputTokens = 0;
    let outputTokens = 0;

    ctx.onStep({
      id: `s_${Math.random().toString(36).slice(2, 9)}`,
      kind: "thinking",
      title: `POST ${url}`,
      status: "running",
      startedAt: new Date().toISOString(),
      turn: 1,
    });

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: ctx.agent.model,
        ...(ctx.agent.temperature !== undefined ? { temperature: ctx.agent.temperature } : {}),
        stream: true,
        messages: [
          ...(ctx.agent.instructions ? [{ role: "system", content: ctx.agent.instructions }] : []),
          { role: "user", content: ctx.prompt },
        ],
      }),
      signal: ctx.signal,
    });

    if (!response.ok || !response.body) {
      const body = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}: ${body.slice(0, 500)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") continue;
        try {
          const json = JSON.parse(payload) as Record<string, any>;
          const delta = json.choices?.[0]?.delta?.content;
          if (typeof delta === "string") {
            text += delta;
            ctx.onText(text);
          }
          if (json.usage) {
            inputTokens = Number(json.usage.prompt_tokens ?? 0);
            outputTokens = Number(json.usage.completion_tokens ?? 0);
          }
        } catch {
          // ignore keep-alive frames
        }
      }
    }

    const usage = {
      inputTokens,
      outputTokens,
      cachedTokens: 0,
      costUsd: 0,
      durationMs: Date.now() - started,
      model: ctx.agent.model,
      provider: this.id,
    };
    ctx.onUsage(usage);
    return { text: text.trim(), usage, exitCode: 0, stoppedEarly: /\?\s*$/.test(text.trim().slice(-300)) };
  }
}

export async function listOpenAiModels(
  baseUrl: string,
  apiKey?: string,
  fetcher: typeof fetch = fetch,
): Promise<{ id: string; name: string }[]> {
  if (!baseUrl.trim()) return [];
  try {
    const response = await fetcher(`${baseUrl.replace(/\/$/, "")}/models`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as { data?: { id: string }[] };
    return (json.data ?? []).map((m) => ({ id: m.id, name: m.id }));
  } catch {
    return [];
  }
}