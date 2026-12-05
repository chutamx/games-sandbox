import type { CapabilityName } from '@games-sandbox/blueprint';
import { PROTOCOL, isHostToGame, type GameLifecycle, type GameToHost, type LeaderboardEntry, type StorageRequest } from './host-protocol.ts';

export interface Storage {
  /** Persist a JSON-serialisable value for the current player. Needs the 'saves' capability. */
  save(key: string, value: unknown): Promise<void>;
  load<T = unknown>(key: string): Promise<T | undefined>;
  leaderboard: {
    /** Needs the 'leaderboard' capability. */
    submit(score: number, name?: string): Promise<void>;
    top(limit?: number): Promise<LeaderboardEntry[]>;
  };
}

interface Transport {
  send(request: StorageRequest): Promise<unknown>;
}

const inIframe = () => {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
};

/** Talks to the platform host via postMessage (production: sandboxed iframe). */
class HostTransport implements Transport {
  private next = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor() {
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || !isHostToGame(e.data)) return;
      const p = this.pending.get(e.data.requestId);
      if (!p) return;
      this.pending.delete(e.data.requestId);
      if (e.data.ok) p.resolve(e.data.result);
      else p.reject(new Error(e.data.error ?? 'host error'));
    });
  }

  send(request: StorageRequest): Promise<unknown> {
    const requestId = this.next++;
    const msg: GameToHost = { protocol: PROTOCOL, kind: 'request', requestId, request };
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      // An opaque-origin iframe cannot know the host origin; the host validates event.source.
      window.parent.postMessage(msg, '*');
      setTimeout(() => {
        if (this.pending.delete(requestId)) reject(new Error('host did not answer in 5s'));
      }, 5000);
    });
  }
}

/** Standalone development: the game runs top-level, so localStorage stands in for the platform. */
class LocalTransport implements Transport {
  constructor(private ns: string) {}

  private read<T>(key: string): T | undefined {
    const raw = localStorage.getItem(`${this.ns}:${key}`);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  }

  private write(key: string, value: unknown) {
    localStorage.setItem(`${this.ns}:${key}`, JSON.stringify(value));
  }

  async send(r: StorageRequest): Promise<unknown> {
    switch (r.op) {
      case 'save':
        this.write(`save:${r.key}`, r.value);
        return undefined;
      case 'load':
        return this.read(`save:${r.key}`);
      case 'leaderboard.submit': {
        const board = this.read<LeaderboardEntry[]>('leaderboard') ?? [];
        board.push({ name: r.name ?? 'Jugador', score: r.score, at: new Date().toISOString() });
        board.sort((a, b) => b.score - a.score);
        this.write('leaderboard', board.slice(0, 100));
        return undefined;
      }
      case 'leaderboard.top':
        return (this.read<LeaderboardEntry[]>('leaderboard') ?? []).slice(0, r.limit);
    }
  }
}

export function notifyHost(event: GameLifecycle['event'], detail?: string): void {
  if (!inIframe()) return;
  const msg: GameLifecycle = { protocol: PROTOCOL, kind: 'lifecycle', event, detail };
  window.parent.postMessage(msg, '*');
}

export function createStorage(slug: string, capabilities: CapabilityName[]): Storage {
  const transport: Transport = inIframe() ? new HostTransport() : new LocalTransport(`gs:${slug}`);
  const need = (cap: CapabilityName) => {
    if (!capabilities.includes(cap)) {
      throw new Error(`storage needs the '${cap}' capability: add it to blueprint.capabilities`);
    }
  };
  return {
    async save(key, value) {
      need('saves');
      await transport.send({ op: 'save', key, value });
    },
    async load<T>(key: string) {
      need('saves');
      return (await transport.send({ op: 'load', key })) as T | undefined;
    },
    leaderboard: {
      async submit(score, name) {
        need('leaderboard');
        await transport.send({ op: 'leaderboard.submit', score, name });
      },
      async top(limit = 10) {
        need('leaderboard');
        return ((await transport.send({ op: 'leaderboard.top', limit })) as LeaderboardEntry[]) ?? [];
      },
    },
  };
}
