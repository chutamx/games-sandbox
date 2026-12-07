/**
 * @games-sandbox/sdk — the only engine surface a game may use.
 *
 *   import { defineGame } from '@games-sandbox/sdk';
 *   export default defineGame(({ blueprint, world, input, events, audio, fx, ui, storage, game, onUpdate }) => { … });
 *
 * Game code must NOT import three, @dimforge/rapier3d-compat or howler directly
 * (enforced by `npm run lint:games`). That keeps games portable to future engine targets.
 */
export { defineGame, mountGame } from './runtime.ts';
export type { GameContext, GameControl, GameModule, GameSetup, GameState, GoalProgress, EndResult, MountOptions, GameHandle, DebugInfo } from './runtime.ts';
export type { World, Entity, EntityFilter, ZoneInfo, ZoneHandlers } from './world.ts';
export type { Input, Vec2Like } from './input.ts';
export type { Audio } from './audio.ts';
export type { Fx, PositionLike } from './fx.ts';
export type { Ui } from './ui.ts';
export type { Events } from './events.ts';
export type { Storage } from './storage.ts';
export type { LeaderboardEntry } from './host-protocol.ts';
export { Stats } from './stats.ts';
export type { StandardAnimation } from './animation.ts';
export type { Blueprint } from '@games-sandbox/blueprint';
