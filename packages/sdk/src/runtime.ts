import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { validateBlueprint, type Blueprint, type GoalDefinition } from '@games-sandbox/blueprint';
import { EventBus, type Events } from './events.ts';
import { InputManager, type Input } from './input.ts';
import { AudioManager, type Audio } from './audio.ts';
import { UiLayer, type Ui } from './ui.ts';
import { FxSystem, type Fx } from './fx.ts';
import { createStorage, notifyHost, type Storage } from './storage.ts';
import { GameWorld, type World } from './world.ts';
import { CameraRig } from './camera.ts';
import { PostFx } from './post.ts';
import { Timers } from './timers.ts';

export type GameState = 'title' | 'playing' | 'paused' | 'won' | 'lost' | 'error';

export interface GoalProgress {
  outcome: 'win' | 'lose';
  description: string;
  current: number;
  target: number;
}

export interface EndResult {
  outcome: 'won' | 'lost';
  /** Description of the goal that ended the game, or the reason passed to win()/lose(). */
  reason: string;
  elapsed: number;
}

export interface GameControl {
  readonly state: GameState;
  /** Seconds of play in this session (pauses excluded). */
  readonly elapsed: number;
  /** Progress of every blueprint goal, e.g. for the HUD. */
  goals(): GoalProgress[];
  /** Seconds left on the tightest 'lose' timer, or null if there is none. */
  timeLeft(): number | null;
  win(reason?: string): void;
  lose(reason?: string): void;
  /** Runs when the session ends. Call ui.banner() here to replace the default end screen. */
  onEnd(handler: (result: EndResult) => void | Promise<void>): void;
}

/** Everything a game gets. Game code must only touch the engine through this object. */
export interface GameContext {
  readonly blueprint: Blueprint;
  readonly world: World;
  readonly input: Input;
  readonly events: Events;
  readonly audio: Audio;
  readonly fx: Fx;
  readonly ui: Ui;
  readonly storage: Storage;
  readonly game: GameControl;
  /** Register per-frame logic. dt is in seconds (clamped to 1/20). Runs only while playing. */
  onUpdate(fn: (dt: number) => void): void;
  /** Run `fn` after `seconds` of play (pauses with the game). Returns a cancel function. */
  after(seconds: number, fn: () => void): () => void;
}

export type GameSetup = (ctx: GameContext) => void | Promise<void>;

export interface GameModule {
  readonly kind: 'games-sandbox/game';
  readonly setup: GameSetup;
}

/** Entry point of every game: `export default defineGame((ctx) => { ... })`. */
export function defineGame(setup: GameSetup): GameModule {
  return { kind: 'games-sandbox/game', setup };
}

export interface MountOptions {
  container: HTMLElement;
  /** Raw blueprint JSON; validated here. */
  blueprint: unknown;
  /** Base URL that blueprint asset paths (assets/…) resolve against. Defaults to the page URL. */
  assetBase?: string;
  /** Skip the title screen. Also enabled with ?autostart in the page URL. */
  autoStart?: boolean;
}

export interface GameHandle {
  readonly state: GameState;
  restart(): void;
  dispose(): void;
}

/** Debug surface read by the smoke test (scripts/smoke-test.ts) and handy in the console. */
export interface DebugInfo {
  state: GameState;
  frames: number;
  fps: number;
  /** 0 = full visual quality; each step up means the runtime lowered it because the device was slow. */
  quality: number;
  entities: number;
  player: { x: number; y: number; z: number } | null;
  errors: string[];
  /** Alive entities with their positions (for automated playtests). */
  inspect(): { id: number; kind: string; role: string; x: number; y: number; z: number; stats: Record<string, number> }[];
  /** Move the player (for automated playtests). */
  teleport(x: number, y: number, z: number): void;
  /** How many times a game event was emitted this session. */
  eventCount(event: string): number;
}

declare global {
  interface Window {
    __gs?: DebugInfo;
  }
}

const TEXT = {
  en: { start: 'Press Enter or Ⓐ to play', won: 'You win!', lost: 'Game over', again: 'Press Enter or Ⓐ to play again', paused: 'Paused', resume: 'Esc / Start to continue', error: 'Something broke', invalid: 'Invalid blueprint' },
  es: { start: 'Pulsa Enter o Ⓐ para jugar', won: '¡Ganaste!', lost: 'Fin del juego', again: 'Pulsa Enter o Ⓐ para jugar otra vez', paused: 'Pausa', resume: 'Esc / Start para continuar', error: 'Algo se rompió', invalid: 'Blueprint inválido' },
};
const START_BINDINGS = ['Enter', 'PadA', 'PadStart'];
/** Below this real frame rate the runtime lowers visual quality, one step at a time. */
const MIN_FPS = 28;
const WARMUP_FRAMES = 30;
const PAUSE_BINDINGS = ['Escape', 'PadStart'];

class Session {
  readonly scene = new THREE.Scene();
  readonly world: GameWorld;
  readonly fx: FxSystem;
  readonly events = new EventBus();
  readonly updates: ((dt: number) => void)[] = [];
  readonly timers = new Timers();
  readonly endHandlers: ((r: EndResult) => void | Promise<void>)[] = [];
  elapsed = 0;

  constructor(bp: Blueprint, resolveAsset: (p: string) => string, pixelRatio: number) {
    this.world = new GameWorld(RAPIER, this.scene, bp, bp.scenes[0]!, resolveAsset, pixelRatio);
    this.fx = new FxSystem(this.scene);
  }

  dispose() {
    this.fx.dispose();
    this.world.dispose();
    this.events.clear();
  }
}

export async function mountGame(game: GameModule, options: MountOptions): Promise<GameHandle> {
  const { container } = options;
  container.style.position ||= 'relative';
  const debug: DebugInfo = {
    state: 'title', frames: 0, fps: 0, quality: 0, entities: 0, player: null, errors: [],
    inspect: () => session.world.find().map((e) => ({ id: e.id, kind: e.kind, role: e.role, ...e.position, stats: e.stats.snapshot() })),
    teleport: (x, y, z) => session.world.player.setPosition({ x, y, z }),
    eventCount: (event) => session.events.count(event),
  };
  window.__gs = debug;

  const ui = new UiLayer(container);
  const parsed = validateBlueprint(options.blueprint);
  if (!parsed.ok) {
    ui.banner(TEXT.en.invalid, parsed.errors.join('\n'));
    debug.state = 'error';
    debug.errors.push(...parsed.errors);
    notifyHost('error', parsed.errors.join('; '));
    throw new Error(`Invalid blueprint:\n${parsed.errors.join('\n')}`);
  }
  const bp = parsed.blueprint;
  const t = TEXT[bp.game.locale];
  document.title ||= bp.game.title;

  await RAPIER.init();

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = 'block';
  container.prepend(renderer.domElement);

  const assetBase = options.assetBase ?? document.baseURI;
  const resolveAsset = (p: string) => new URL(p, assetBase).toString();
  const input = new InputManager(bp.controls);
  const audio = new AudioManager(bp.sounds, resolveAsset, bp.capabilities.includes('audio'));
  const storage = createStorage(bp.game.slug, bp.capabilities);
  const rig = new CameraRig(bp.camera);
  input.cameraYaw = rig.yaw;
  const post = new PostFx(renderer, bp.scenes[0]!.effects);

  const resize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    post.setSize(w, h);
    rig.resize(w, h);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let state = 'title' as GameState;
  let session!: Session;
  let clickedStart = false;
  container.addEventListener('pointerdown', () => (clickedStart = true));

  const fail = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[gs] game error:', err);
    debug.errors.push(msg);
    state = 'error';
    ui.banner(t.error, msg);
    notifyHost('error', msg);
  };

  const goalMet = (g: GoalDefinition, s: Session) =>
    g.type === 'event' ? s.events.count(g.event) >= g.count : s.elapsed >= g.seconds;

  const end = (outcome: 'won' | 'lost', reason: string) => {
    if (state !== 'playing') return;
    state = outcome;
    const result: EndResult = { outcome, reason, elapsed: session.elapsed };
    ui.banner(outcome === 'won' ? t.won : t.lost, `${reason}\n\n${t.again}`);
    notifyHost(outcome);
    for (const h of session.endHandlers) {
      Promise.resolve()
        .then(() => h(result))
        .catch(fail);
    }
  };

  const control: GameControl = {
    get state() {
      return state;
    },
    get elapsed() {
      return session.elapsed;
    },
    goals() {
      const list = (outcome: 'win' | 'lose', goals: GoalDefinition[]) =>
        goals.map<GoalProgress>((g) => ({
          outcome,
          description: g.description,
          current: g.type === 'event' ? session.events.count(g.event) : session.elapsed,
          target: g.type === 'event' ? g.count : g.seconds,
        }));
      return [...list('win', bp.goals.win), ...list('lose', bp.goals.lose)];
    },
    timeLeft() {
      const timers = bp.goals.lose.filter((g) => g.type === 'timer');
      if (!timers.length) return null;
      return Math.max(0, Math.min(...timers.map((g) => g.seconds)) - session.elapsed);
    },
    win: (reason) => end('won', reason ?? bp.goals.win[0]!.description),
    lose: (reason) => end('lost', reason ?? bp.goals.lose[0]?.description ?? t.lost),
    onEnd: (h) => session.endHandlers.push(h),
  };

  const newSession = async () => {
    session?.dispose();
    ui.clearHud();
    session = new Session(bp, resolveAsset, renderer.getPixelRatio());
    const ctx: GameContext = {
      blueprint: bp,
      world: session.world,
      input,
      events: session.events,
      audio,
      fx: session.fx,
      ui,
      storage,
      game: control,
      onUpdate: (fn) => session.updates.push(fn),
      after: (seconds, fn) => session.timers.after(seconds, fn),
    };
    await game.setup(ctx);
  };

  const startPlaying = () => {
    audio.unlock();
    ui.banner(null);
    state = 'playing';
    notifyHost('started');
  };

  try {
    await newSession();
  } catch (e) {
    fail(e);
  }

  const autoStart = options.autoStart ?? new URLSearchParams(location.search).has('autostart');
  if (state !== 'error') {
    if (autoStart) startPlaying();
    else ui.banner(bp.game.title, t.start);
  }
  notifyHost('ready');

  const timer = new THREE.Timer();
  timer.connect(document);
  let raf = 0;
  let fpsAcc = 0, fpsFrames = 0, slowWindows = 0;
  let restarting = false;

  const frame = () => {
    raf = requestAnimationFrame(frame);
    timer.update();
    const rawDt = timer.getDelta();
    const dt = Math.min(rawDt, 1 / 20);
    input.beginFrame();
    const startPressed = input.anyPressed(START_BINDINGS) || clickedStart;
    clickedStart = false;

    try {
      if (state === 'title' && startPressed) {
        startPlaying();
      } else if ((state === 'won' || state === 'lost') && startPressed && !restarting) {
        restarting = true;
        newSession()
          .then(startPlaying, fail)
          .finally(() => (restarting = false));
      } else if (state === 'paused' && input.anyPressed(PAUSE_BINDINGS)) {
        ui.banner(null);
        state = 'playing';
      } else if (state === 'playing' && input.anyPressed(PAUSE_BINDINGS)) {
        state = 'paused';
        ui.banner(t.paused, t.resume);
      } else if (state === 'playing') {
        session.elapsed += dt;
        for (const fn of session.updates) fn(dt);
        session.timers.update(dt);
        ui.update(dt);
        session.world.step(dt);
        const win = bp.goals.win.find((g) => goalMet(g, session));
        if (win) end('won', win.description);
        const lose = bp.goals.lose.find((g) => goalMet(g, session));
        if (lose) end('lost', lose.description);
      }
    } catch (e) {
      fail(e);
    }

    if (!restarting) {
      session.fx.update(dt);
      rig.update(dt, session.world.player.position, session.fx.shakeOffset);
      session.world.sync(dt, rig.camera.position);
      post.render(session.scene, rig.camera);
    }

    // Real frame rate (not the capped simulation step) drives automatic quality.
    fpsAcc += rawDt;
    fpsFrames++;
    if (fpsAcc >= 0.5) {
      debug.fps = Math.round(fpsFrames / fpsAcc);
      fpsAcc = 0;
      fpsFrames = 0;
      slowWindows = debug.fps < MIN_FPS ? slowWindows + 1 : 0;
      if (debug.frames > WARMUP_FRAMES && slowWindows >= 2 && post.degrade()) {
        slowWindows = 0;
        debug.quality = post.level;
        resize();
      }
    }
    debug.frames++;
    debug.state = state;
    debug.entities = session.world.entityCount;
    debug.player = session.world.player.position;
  };
  raf = requestAnimationFrame(frame);

  return {
    get state() {
      return state;
    },
    restart() {
      void newSession().then(startPlaying, fail);
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      session.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      ui.root.remove();
    },
  };
}
