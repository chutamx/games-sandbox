type Handler = (payload?: unknown) => void;

/** Tiny synchronous event bus. Every emit is also counted, which powers blueprint goals. */
export class EventBus {
  private handlers = new Map<string, Set<Handler>>();
  private counts = new Map<string, number>();

  on(event: string, handler: Handler): () => void {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(handler);
    return () => set.delete(handler);
  }

  once(event: string, handler: Handler): () => void {
    const off = this.on(event, (p) => {
      off();
      handler(p);
    });
    return off;
  }

  emit(event: string, payload?: unknown): void {
    this.counts.set(event, (this.counts.get(event) ?? 0) + 1);
    for (const h of [...(this.handlers.get(event) ?? [])]) h(payload);
  }

  /** How many times an event has been emitted in this play session. */
  count(event: string): number {
    return this.counts.get(event) ?? 0;
  }

  clear(): void {
    this.handlers.clear();
    this.counts.clear();
  }
}

/** The public face of the bus that games see. */
export interface Events {
  on(event: string, handler: (payload?: unknown) => void): () => void;
  once(event: string, handler: (payload?: unknown) => void): () => void;
  emit(event: string, payload?: unknown): void;
  count(event: string): number;
}
