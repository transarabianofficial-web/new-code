import WebSocket from "ws";
import type { ClientRequest, ResponseEnvelope, ServerEvent, Snapshot } from "@opencrew/contracts";
import { id } from "@opencrew/core";

export class CrewClient {
  #ws: WebSocket | null = null;
  #pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  #listeners = new Set<(event: ServerEvent) => void>();
  snapshot: Snapshot | null = null;

  constructor(private readonly url: string) {}

  connect(): Promise<Snapshot> {
    return new Promise((resolve, reject) => {
      const target = new URL(this.url);
      const originProtocol = target.protocol === "wss:" ? "https:" : "http:";
      const origin = `${originProtocol}//${target.host}`;
      const ws = new WebSocket(this.url, { origin });
      this.#ws = ws;
      const timeout = setTimeout(() => reject(new Error(`Could not connect to ${this.url}`)), 8_000);
      ws.on("open", () => {
        clearTimeout(timeout);
        void this.request({ type: "snapshot" }).then((snapshot) => {
          this.snapshot = snapshot as Snapshot;
          resolve(this.snapshot);
        });
      });
      ws.on("error", (error) => {
        clearTimeout(timeout);
        reject(error instanceof Error ? error : new Error(String(error)));
      });
      ws.on("message", (raw) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(raw));
        } catch {
          return;
        }
        const envelope = parsed as ResponseEnvelope;
        if (envelope && typeof envelope.requestId === "string" && "ok" in envelope) {
          const pending = this.#pending.get(envelope.requestId);
          if (pending) {
            this.#pending.delete(envelope.requestId);
            if (envelope.ok) pending.resolve(envelope.data);
            else pending.reject(new Error(envelope.error ?? "Request failed"));
            return;
          }
        }
        const event = parsed as ServerEvent;
        if (event.type === "snapshot") this.snapshot = event.data;
        for (const listener of this.#listeners) listener(event);
      });
      ws.on("close", () => {
        for (const pending of this.#pending.values()) pending.reject(new Error("Connection closed"));
        this.#pending.clear();
      });
    });
  }

  request<T = unknown>(request: ClientRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.#ws || this.#ws.readyState !== this.#ws.OPEN) {
        reject(new Error("Not connected"));
        return;
      }
      const requestId = id("req");
      this.#pending.set(requestId, { resolve: resolve as (v: unknown) => void, reject });
      this.#ws.send(JSON.stringify({ requestId, request }));
      setTimeout(() => {
        if (this.#pending.has(requestId)) {
          this.#pending.delete(requestId);
          reject(new Error("Request timed out"));
        }
      }, 120_000).unref();
    });
  }

  on(listener: (event: ServerEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  close(): void {
    this.#ws?.close();
  }
}

export function serverUrl(): string {
  const explicit = process.env.OPENCREW_URL;
  if (explicit) return explicit;
  const port = process.env.OPENCREW_PORT ?? "4777";
  return `ws://127.0.0.1:${port}/ws`;
}