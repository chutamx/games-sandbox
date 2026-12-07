import * as THREE from 'three';
import { STANDARD_ANIMATIONS, type StandardAnimation } from '@games-sandbox/blueprint';

export type { StandardAnimation };

/** Name patterns used to guess which model clip plays each standard animation. Order matters. */
const PATTERNS: [StandardAnimation, RegExp][] = [
  ['hit', /(hit.?react|hurt|damage|get.?hit|receive|recoil|^hit$)/i],
  ['ko', /(death|die|dead|^ko$|knock.?out|defeat)/i],
  ['idle', /(idle|breath|stand)/i],
  ['walk', /walk/i],
  ['run', /(run|gallop|sprint|trot)/i],
  ['jump', /jump/i],
  ['fall', /(fall|in.?air|airborne)/i],
  ['swim', /swim/i],
  ['attack_heavy', /(heavy|strong|tail|charge|headbutt|stomp)/i],
  ['attack_light', /(attack|punch|bite|kick|slash|claw)/i],
  ['special', /(special|roar|power|cast)/i],
  ['celebrate', /(dance|wave|yes|celebrat|victory|cheer)/i],
];

/** If a standard animation has no clip, try these instead. */
const FALLBACKS: Partial<Record<StandardAnimation, StandardAnimation[]>> = {
  walk: ['run'],
  run: ['walk'],
  fall: ['jump'],
  jump: ['fall'],
  swim: ['walk', 'run'],
  attack_heavy: ['attack_light'],
  attack_light: ['attack_heavy'],
  special: ['attack_heavy', 'attack_light'],
  celebrate: ['special', 'jump'],
};

/**
 * Decides which clip plays each standard animation: explicit mapping first, then name guessing,
 * then fallbacks. Pure function (unit-tested).
 */
export function mapClips(clipNames: string[], explicit: Partial<Record<StandardAnimation, string>> = {}): Partial<Record<StandardAnimation, string>> {
  const result: Partial<Record<StandardAnimation, string>> = {};
  const used = new Set<string>();
  for (const [name, clip] of Object.entries(explicit) as [StandardAnimation, string][]) {
    if (clipNames.includes(clip)) {
      result[name] = clip;
      used.add(clip);
    }
  }
  for (const [name, re] of PATTERNS) {
    if (result[name]) continue;
    const clip = clipNames.find((c) => !used.has(c) && re.test(c)) ?? clipNames.find((c) => re.test(c));
    if (clip) {
      result[name] = clip;
      used.add(clip);
    }
  }
  for (const name of STANDARD_ANIMATIONS) {
    if (result[name]) continue;
    const alt = FALLBACKS[name]?.find((a) => result[a]);
    if (alt) result[name] = result[alt];
  }
  return result;
}

/** Animations that play once and then return to locomotion. */
export const ONE_SHOT = new Set<StandardAnimation>(['attack_light', 'attack_heavy', 'special', 'hit', 'celebrate']);

export interface LocomotionInput {
  speed: number;
  /** Speed at which walking becomes running. */
  runThreshold: number;
  grounded: boolean;
  verticalSpeed: number;
}

export function locomotionState(i: LocomotionInput): StandardAnimation {
  if (!i.grounded) return i.verticalSpeed > 0.5 ? 'jump' : 'fall';
  if (i.speed > i.runThreshold) return 'run';
  if (i.speed > 0.3) return 'walk';
  return 'idle';
}

export interface Animator {
  update(dt: number, locomotion: StandardAnimation, speed: number): void;
  /** Plays a one-shot (or loops it if `loop`). Returns its duration in seconds. */
  play(name: StandardAnimation, loop?: boolean): number;
  /** Sticky override (e.g. 'swim', 'ko'); null returns to locomotion. */
  setPose(name: StandardAnimation | null): void;
  dispose(): void;
}

/** Drives a rigged model's clips with cross-fades. */
export class ClipAnimator implements Animator {
  private mixer: THREE.AnimationMixer;
  private actions = new Map<StandardAnimation, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: StandardAnimation | null = null;
  private oneShotLeft = 0;
  private pose: StandardAnimation | null = null;

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[], explicit?: Partial<Record<StandardAnimation, string>>) {
    this.mixer = new THREE.AnimationMixer(root);
    const map = mapClips(clips.map((c) => c.name), explicit);
    for (const [name, clipName] of Object.entries(map) as [StandardAnimation, string][]) {
      const clip = clips.find((c) => c.name === clipName);
      if (clip) this.actions.set(name, this.mixer.clipAction(clip));
    }
    if (explicit) {
      for (const [name, clipName] of Object.entries(explicit)) {
        if (!clips.some((c) => c.name === clipName)) {
          console.warn(`[gs] animation '${name}' → clip '${clipName}' not found. Clips: ${clips.map((c) => c.name).join(', ')}`);
        }
      }
    }
  }

  private fadeTo(name: StandardAnimation, loop: boolean): number {
    const action = this.actions.get(name);
    if (!action) return 0;
    if (this.current === action && this.currentName === name && loop) return action.getClip().duration;
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !loop;
    action.enabled = true;
    action.fadeIn(0.15).play();
    if (this.current && this.current !== action) this.current.fadeOut(0.15);
    this.current = action;
    this.currentName = name;
    return action.getClip().duration;
  }

  play(name: StandardAnimation, loop = !ONE_SHOT.has(name) && name !== 'ko'): number {
    const d = this.fadeTo(name, loop);
    this.oneShotLeft = loop ? 0 : Math.max(0, d - 0.1);
    return d;
  }

  setPose(name: StandardAnimation | null): void {
    this.pose = name;
    if (name) this.fadeTo(name, name !== 'ko');
  }

  update(dt: number, locomotion: StandardAnimation, speed: number): void {
    this.mixer.update(dt);
    if (this.oneShotLeft > 0) {
      this.oneShotLeft -= dt;
      return;
    }
    const target = this.pose ?? locomotion;
    if (target !== this.currentName) this.fadeTo(target, target !== 'ko');
    if (this.current && (this.currentName === 'run' || this.currentName === 'walk')) {
      this.current.timeScale = THREE.MathUtils.clamp(speed / (this.currentName === 'run' ? 8 : 3), 0.7, 1.6);
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}

/**
 * Toy-like animation for primitive shapes (no rig): bounce while moving, stretch when jumping,
 * squash on landing, lunge to attack, shake when hit, lie down when knocked out.
 */
export class ProceduralAnimator implements Animator {
  private t = 0;
  private wasAirborne = false;
  private squash = 0;
  private action: StandardAnimation | null = null;
  private actionTime = 0;
  private actionDuration = 0;
  private pose: StandardAnimation | null = null;

  constructor(private root: THREE.Object3D, private height: number) {}

  play(name: StandardAnimation): number {
    const durations: Partial<Record<StandardAnimation, number>> = { attack_light: 0.25, attack_heavy: 0.45, special: 0.8, hit: 0.35, celebrate: 0.8 };
    this.action = name;
    this.actionTime = 0;
    this.actionDuration = durations[name] ?? 0.4;
    return this.actionDuration;
  }

  setPose(name: StandardAnimation | null): void {
    this.pose = name;
  }

  update(dt: number, locomotion: StandardAnimation, speed: number): void {
    this.t += dt;
    const r = this.root;
    r.position.set(0, 0, 0);
    r.rotation.set(0, 0, 0);
    let sy = 1;

    const airborne = locomotion === 'jump' || locomotion === 'fall';
    if (this.wasAirborne && !airborne) this.squash = 1;
    this.wasAirborne = airborne;
    this.squash = Math.max(0, this.squash - dt * 6);

    const state = this.pose ?? locomotion;
    if (state === 'ko') {
      r.rotation.z = Math.PI / 2;
      r.position.y = -this.height / 2 + 0.3;
      return;
    }
    if (state === 'swim') {
      r.position.y = Math.sin(this.t * 4) * 0.08;
      r.rotation.x = 0.35;
    } else if (state === 'run' || state === 'walk') {
      const freq = 4 + speed * 0.9;
      r.position.y = Math.abs(Math.sin(this.t * freq)) * Math.min(0.22, 0.05 + speed * 0.015);
      r.rotation.x = Math.min(0.18, speed * 0.015);
      r.rotation.z = Math.sin(this.t * freq) * 0.05;
    } else if (state === 'jump') {
      sy = 1.12;
    } else if (state === 'fall') {
      sy = 1.05;
    } else {
      sy = 1 + Math.sin(this.t * 2.2) * 0.02; // breathing
    }
    sy -= this.squash * 0.22;

    if (this.action) {
      this.actionTime += dt;
      const k = Math.min(1, this.actionTime / this.actionDuration);
      const pulse = Math.sin(k * Math.PI);
      switch (this.action) {
        case 'attack_light':
          r.position.z += pulse * 0.45;
          r.rotation.x += pulse * 0.25;
          break;
        case 'attack_heavy':
          r.position.z += pulse * 0.8;
          r.rotation.x += pulse * 0.45;
          sy *= 1 - pulse * 0.1;
          break;
        case 'special':
          r.rotation.y += k * Math.PI * 2;
          sy *= 1 + pulse * 0.25;
          break;
        case 'hit':
          r.position.x += Math.sin(this.actionTime * 60) * 0.12 * (1 - k);
          r.rotation.x -= pulse * 0.3;
          break;
        case 'celebrate':
          r.position.y += pulse * 0.8;
          r.rotation.y += k * Math.PI * 2;
          break;
      }
      if (k >= 1) this.action = null;
    }
    r.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
  }

  dispose(): void {}
}
