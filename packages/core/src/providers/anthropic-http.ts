import type { ProviderId } from "@opencrew/contracts";
import type { ProviderAdapter, RunContext, RunResult } from "./types";

/** Direct Anthropic Messages API transport, separate from the local CLI provider. */
export class AnthropicHttpAdapter implements ProviderAdapter {
  readonly id: ProviderId = "anthropic-api";

  constructor(private readonly baseUrl: string, private readonly apiKey?: string) {}

  private headers(json = false): Record<string, string> {
    return {
      "anthropic-version": "2023-06-01",
      ...(json ? { "content-type": "application/json" } : {}),
      ...(this.apiKey ? { "x-api-key": this.apiKey } : {}),
    };
  }

  async detect(): Promise<{ installed: boolean; version?: string; detail?: string }> {
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/models?limit=1`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) return { installed: false, detail: `HTTP ${response.status}` };
      return { installed: true, version: "Anthropic Messages API" };
    } catch (error) {
      return { installed: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async run(ctx: RunContext): Promise<RunResult> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/messages`;
    const started = Date.now();
    let text = "";
    let inputTokens = 0;
    let outputTokens = 0;

    ctx.onStep({
      id: `s_${Math.random().toString(36).slice(2, 9)}`,
      kind: "thinking",
      title: "Requesting Claude API",
      status: "running",
      startedAt: new Date().toISOString(),
      turn: 1,
    });

    const response = await fetch(url, {
      method: "POST",
      headers: this.headers(true),
      body: JSON.stringify({
        model: ctx.agent.model,
        max_tokens: 8192,
        stream: true,
        ...(ctx.agent.instructions ? { system: ctx.agent.instructions } : {}),
        messages: [{ role: "user", content: ctx.prompt }],
      }),
      signal: ctx.signal,
    });

    if (!response.ok || !response.body) {
      const body = await response.text().catch(() => "");
      throw new Error(`Claude API HTTP ${response.status}: ${body.slice(0, 500)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let eventName = "";
    const consume = (frame: string) => {
      let data = "";
      for (const line of frame.split(/\r?\n/)) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) data += `${line.slice(5).trim()}\n`;
      }
      if (!data.trim() || data.trim() === "[DONE]") return;
      let event: Record<string, any>;
      try {
        event = JSON.parse(data.trim()) as Record<string, any>;
      } catch {
        return;
      }
      const type = String(event.type ?? eventName);
      if (type === "error") {
        const message = event.error?.message ?? event.message ?? "Anthropic API stream error";
        throw new Error(String(message).slice(0, 500));
      }
      if (type === "message_start") {
        inputTokens = Number(event.message?.usage?.input_tokens ?? 0);
      } else if (type === "content_block_delta" && typeof event.delta?.text === "string") {
        text += event.delta.text;
        ctx.onText(text);
      } else if (type === "message_delta") {
        outputTokens = Number(event.usage?.output_tokens ?? outputTokens);
      }
      eventName = "";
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

export async function listAnthropicModels(baseUrl: string, apiKey?: string): Promise<{ id: string; name: string }[]> {
  if (!apiKey) return [];
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/models?limit=100`, {
      headers: {
        "anthropic-version": "2023-06-01",
        "x-api-key": apiKey,
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as { data?: { id?: string; display_name?: string }[] };
    return (json.data ?? [])
      .filter((model): model is { id: string; display_name?: string } => typeof model.id === "string" && model.id.length > 0)
      .map((model) => ({ id: model.id, name: model.display_name?.trim() || model.id }));
  } catch {
    return [];
  }
}
