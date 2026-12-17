import type { ProviderId } from "@opencrew/contracts";
import type { ProviderAdapter, RunContext, RunResult } from "./types";

/**
 * OpenCrew's direct OpenAI Chat Completions transport. It covers the OpenAI API,
 * Groq, OpenRouter, NVIDIA NIM, DeepSeek, GLM, Gemini's OpenAI-compatible API,
 * local runtimes, and user-configured compatible endpoints without a provider CLI.
 */
export class OpenAiHttpAdapter implements ProviderAdapter {
  constructor(
    readonly id: ProviderId,
    private readonly baseUrl: string,
    private readonly apiKey?: string,
    private readonly extraHeaders: Readonly<Record<string, string>> = {},
  ) {}

  private headers(json = false): Record<string, string> {
    return {
      ...(json ? { "content-type": "application/json" } : {}),
      ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
      ...this.extraHeaders,
    };
  }

  async detect(): Promise<{ installed: boolean; version?: string; detail?: string }> {
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/models`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) return { installed: false, detail: `HTTP ${response.status}` };
      return { installed: true, version: "OpenAI-compatible API" };
    } catch (error) {
      return { installed: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async run(ctx: RunContext): Promise<RunResult> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const started = Date.now();
    let text = "";
    let inputTokens = 0;
    let outputTokens = 0;

    ctx.onStep({
      id: `s_${Math.random().toString(36).slice(2, 9)}`,
      kind: "thinking",
      title: `Requesting ${this.id} API`,
      status: "running",
      startedAt: new Date().toISOString(),
      turn: 1,
    });

    const response = await fetch(url, {
      method: "POST",
      headers: this.headers(true),
      body: JSON.stringify({
        model: ctx.agent.model,
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          ...(ctx.agent.instructions ? [{ role: "system", content: ctx.agent.instructions }] : []),
          { role: "user", content: ctx.prompt },
        ],
      }),
      signal: ctx.signal,
    });

    if (!response.ok || !response.body) {
      const body = await response.text().catch(() => "");
      throw new Error(`${this.id} API HTTP ${response.status}: ${body.slice(0, 500)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const consume = (frame: string) => {
      const data = frame.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
      if (!data || data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as Record<string, any>;
        if (json.error) throw new Error(String(json.error.message ?? json.error));
        const delta = json.choices?.[0]?.delta?.content;
        if (typeof delta === "string") {
          text += delta;
          ctx.onText(text);
        } else if (Array.isArray(delta)) {
          for (const part of delta) {
            if (typeof part?.text === "string") {
              text += part.text;
              ctx.onText(text);
            }
          }
        }
        if (json.usage) {
          inputTokens = Number(json.usage.prompt_tokens ?? json.usage.input_tokens ?? 0);
          outputTokens = Number(json.usage.completion_tokens ?? json.usage.output_tokens ?? 0);
        }
      } catch (error) {
        if (error instanceof Error && error.message !== "Unexpected end of JSON input") throw error;
        // Ignore keep-alive frames and incomplete provider extensions.
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";
        for (const frame of frames) consume(frame);
      }
      buffer += decoder.decode();
      if (buffer.trim()) consume(buffer);
    } finally {
      reader.releaseLock();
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
  extraHeaders: Readonly<Record<string, string>> = {},
): Promise<{ id: string; name: string }[]> {
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/models`, {
      headers: {
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        ...extraHeaders,
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as { data?: { id?: string; name?: string }[]; models?: { id?: string; name?: string }[] };
    const data = json.data ?? json.models ?? [];
    return data
      .filter((model): model is { id: string; name?: string } => typeof model.id === "string" && model.id.length > 0)
      .map((model) => ({ id: model.id, name: model.name?.trim() || model.id }));
  } catch {
    return [];
  }
}
