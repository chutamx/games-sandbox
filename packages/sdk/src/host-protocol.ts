/**
 * Messages between a game (running in a sandboxed iframe with an opaque origin) and the platform
 * page that hosts it. The game never talks to the network itself: the host adds game_id/user_id
 * and performs the request. See docs/ARCHITECTURE.md, ADR-003.
 *
 * Host side MUST check `event.source === iframe.contentWindow` before handling a request.
 * Game side checks `event.source === window.parent` before accepting a response.
 */

export const PROTOCOL = 'gs/1' as const;

export type StorageRequest =
  | { op: 'save'; key: string; value: unknown }
  | { op: 'load'; key: string }
  | { op: 'leaderboard.submit'; score: number; name?: string }
  | { op: 'leaderboard.top'; limit: number };

export interface GameToHost {
  protocol: typeof PROTOCOL;
  kind: 'request';
  requestId: number;
  request: StorageRequest;
}

export interface GameLifecycle {
  protocol: typeof PROTOCOL;
  kind: 'lifecycle';
  event: 'ready' | 'started' | 'won' | 'lost' | 'error';
  detail?: string;
}

export interface HostToGame {
  protocol: typeof PROTOCOL;
  kind: 'response';
  requestId: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  at: string;
}

export function isHostToGame(data: unknown): data is HostToGame {
  return typeof data === 'object' && data !== null && (data as HostToGame).protocol === PROTOCOL && (data as HostToGame).kind === 'response';
}
