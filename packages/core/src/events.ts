import type { ServerEvent } from "@opencrew/contracts";

export type Listener = (event: ServerEvent) => void;

/** Tiny typed pub/sub. One bus per server process; clients subscribe over WS. */
export class EventBus {
  #listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  emit(event: ServerEvent): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(event);
      } catch {
        // A slow/broken consumer must never take down the producer.
      }
    }
  }

  get size(): number {
    return this.#listeners.size;
  }

  clear(): void {
    this.#listeners.clear();
  }
}