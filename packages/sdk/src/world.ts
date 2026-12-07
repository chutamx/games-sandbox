import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Blueprint, EntityDefinition, SceneDefinition, ZoneDefinition } from '@games-sandbox/blueprint';
import { Stats } from './stats.ts';
import { createRng } from './rng.ts';
import { MaterialLibrary, METAL_TILE_METERS } from './materials.ts';
import { buildJumpingFish, buildLights, buildMotes, buildSky, buildWater, directionFrom, type Area, type Living, type Water } from './environment.ts';
import { ClipAnimator, ProceduralAnimator, locomotionState, type Animator, type StandardAnimation } from './animation.ts';
import type { PositionLike } from './fx.ts';

type Rapier = typeof RAPIER_NS;

export interface Entity {
  readonly id: number;
  /** The key of this entity in blueprint.entities (e.g. 'velociraptor'). */
  readonly kind: string;
  /** Human-facing name from the blueprint (falls back to kind). */
  readonly name: string;
  readonly role: EntityDefinition['role'];
  readonly tags: readonly string[];
  /** Copy of blueprint stats with keyed multipliers (see Stats). */
  readonly stats: Stats;
  /** Free storage for game code (cooldowns, AI state…). */
  readonly data: Record<string, unknown>;
  readonly alive: boolean;
  readonly position: PositionLike;
  readonly velocity: PositionLike;
  readonly grounded: boolean;
  setPosition(p: PositionLike): void;
  /** Set horizontal velocity towards (dx, dz) × speed. Keeps vertical velocity (gravity, jumps). */
  move(dx: number, dz: number, speed: number): void;
  /** Jump with this upward velocity if standing on something. Returns whether it jumped. */
  jump(force: number): boolean;
  /** Add a velocity change (knockback). `stunSeconds` ignores move() for that long. */
  push(x: number, y: number, z: number, stunSeconds?: number): void;
  /** Horizontal (x/z) distance, which is what gameplay usually means by "near". */
  distanceTo(other: Entity | PositionLike): number;
  /** Normalised horizontal direction to the target ({ x, z }). */
  directionTo(other: Entity | PositionLike): { x: number; z: number };
  /** Blink the visual for a while (e.g. invulnerability after a hit). */
  flash(seconds: number): void;
  /**
   * Play a standard animation (attack_light, hit, celebrate…). One-shots return to the automatic
   * locomotion (idle / walk / run / jump / fall) by themselves. Returns its duration in seconds.
   */
  playAnimation(name: StandardAnimation, loop?: boolean): number;
  /** Hold an animation until cleared with null (e.g. 'swim' while in water, 'ko' when defeated). */
  setPose(name: StandardAnimation | null): void;
  /** Turn (smoothly) to face another entity or a point, without moving. */
  lookAt(target: Entity | PositionLike): void;
  /** Hide or show the entity's body. A hidden entity still collides; destroy() it to remove it. */
  visible: boolean;
  destroy(): void;
}

export interface ZoneInfo {
  readonly id: string;
  readonly name?: string;
  readonly params: Readonly<Record<string, number>>;
}

export interface ZoneHandlers {
  enter?(entity: Entity, zone: ZoneInfo): void;
  exit?(entity: Entity, zone: ZoneInfo): void;
}

export interface EntityFilter {
  kind?: string;
  role?: EntityDefinition['role'];
  tag?: string;
}

export interface World {
  /** The character the human controls right now (the camera follows it). */
  readonly player: Entity;
  /** Every playable character, in blueprint.party order (just [player] without a party). */
  readonly party: readonly Entity[];
  /** Hand control to another party member (entity or kind). Returns the new player. */
  setPlayer(member: Entity | string): Entity;
  /** Playable area on the ground (x/z). */
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn(kind: string, at: PositionLike): Entity;
  /** Alive entities matching a kind ('egg') or a filter ({ role: 'enemy' }). No argument = all. */
  find(filter?: string | EntityFilter): Entity[];
  onZone(zoneId: string, handlers: ZoneHandlers): void;
  /** Called once when an entity of kind A starts touching an entity of kind B. */
  onTouch(kindA: string, kindB: string, handler: (a: Entity, b: Entity) => void): void;
  /** Random point on the ground inside bounds (y = 0). */
  randomPoint(margin?: number): PositionLike;
  /**
   * Push the water apart around a point for a while: a calm bowl of `radius` meters with a wall of
   * foam around it (water zones with `look.style: 'water'`). It opens quickly and closes by itself.
   */
  partWater(at: PositionLike, radius: number, seconds: number): void;
}

const CHARACTER_ROLES = new Set(['player', 'enemy', 'npc']);
const gltfCache = new Map<string, Promise<GLTF>>();

function halfHeightOf(shape: EntityDefinition['shape'], scale: number): number {
  const [w, h] = shape.size;
  return (shape.primitive === 'sphere' ? w / 2 : h / 2) * scale;
}

class EntityImpl implements Entity {
  readonly tags: readonly string[];
  readonly stats: Stats;
  readonly data: Record<string, unknown> = {};
  readonly object = new THREE.Group();
  readonly halfHeight: number;
  alive = true;
  animator: Animator | null = null;
  private visual = new THREE.Group();
  /** Child of `visual` moved by the animator (procedural squash/bob), so facing stays separate. */
  private animRoot = new THREE.Group();
  private stunTime = 0;
  private flashTime = 0;
  private facing = 0;
  private targetFacing = 0;
  private bobPhase = Math.random() * Math.PI * 2;

  constructor(
    readonly id: number,
    readonly kind: string,
    readonly def: EntityDefinition,
    readonly body: RAPIER_NS.RigidBody,
    readonly collider: RAPIER_NS.Collider,
    private world: GameWorld,
    readonly scale: number,
  ) {
    this.tags = def.tags;
    this.stats = new Stats(def.stats);
    this.halfHeight = halfHeightOf(def.shape, scale);
    this.object.add(this.visual);
    this.visual.add(this.animRoot);
  }

  get isCharacter(): boolean {
    return CHARACTER_ROLES.has(this.def.role);
  }

  get role() {
    return this.def.role;
  }

  get name() {
    return this.def.name ?? this.kind;
  }

  get position(): PositionLike {
    const t = this.body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  get velocity(): PositionLike {
    const v = this.body.linvel();
    return { x: v.x, y: v.y, z: v.z };
  }

  get grounded(): boolean {
    return this.world.isGrounded(this);
  }

  get visualRoot(): THREE.Group {
    return this.animRoot;
  }

  setAnimator(animator: Animator): void {
    this.animator?.dispose();
    this.animRoot.position.set(0, 0, 0);
    this.animRoot.rotation.set(0, 0, 0);
    this.animRoot.scale.set(1, 1, 1);
    this.animator = animator;
  }

  playAnimation(name: StandardAnimation, loop?: boolean): number {
    return this.animator?.play(name, loop) ?? 0;
  }

  setPose(name: StandardAnimation | null): void {
    this.animator?.setPose(name);
  }

  setPosition(p: PositionLike): void {
    this.body.setTranslation(p, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  move(dx: number, dz: number, speed: number): void {
    if (!this.alive || this.stunTime > 0) return;
    const v = this.body.linvel();
    this.body.setLinvel({ x: dx * speed, y: v.y, z: dz * speed }, true);
    if (Math.hypot(dx, dz) > 0.05) this.targetFacing = Math.atan2(dx, dz);
  }

  jump(force: number): boolean {
    if (!this.alive || !this.grounded) return false;
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x, y: force, z: v.z }, true);
    return true;
  }

  push(x: number, y: number, z: number, stunSeconds = 0.3): void {
    if (!this.alive) return;
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + x, y: v.y + y, z: v.z + z }, true);
    this.stunTime = Math.max(this.stunTime, stunSeconds);
  }

  distanceTo(other: Entity | PositionLike): number {
    const a = this.position;
    const b = 'position' in other ? other.position : other;
    return Math.hypot(b.x - a.x, b.z - a.z);
  }

  directionTo(other: Entity | PositionLike): { x: number; z: number } {
    const a = this.position;
    const b = 'position' in other ? other.position : other;
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    return { x: dx / len, z: dz / len };
  }

  flash(seconds: number): void {
    this.flashTime = seconds;
  }

  setFacing(angle: number): void {
    this.facing = this.targetFacing = angle;
  }

  lookAt(target: Entity | PositionLike): void {
    const d = this.directionTo(target);
    if (d.x !== 0 || d.z !== 0) this.targetFacing = Math.atan2(d.x, d.z);
  }

  get visible(): boolean {
    return this.object.visible;
  }

  set visible(v: boolean) {
    this.object.visible = v;
  }

  destroy(): void {
    if (!this.alive) return;
    this.alive = false;
    this.world.queueRemoval(this);
  }

  /** Copies physics state into the visual. */
  sync(dt: number, time: number): void {
    const t = this.body.translation();
    this.object.position.set(t.x, t.y, t.z);
    this.stunTime = Math.max(0, this.stunTime - dt);

    if (this.role === 'collectible') {
      this.visual.position.y = Math.sin(time * 2.5 + this.bobPhase) * 0.15;
      this.visual.rotation.y += dt * 1.5;
    } else {
      let diff = this.targetFacing - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * Math.min(1, dt * 12);
      this.visual.rotation.y = this.facing;
    }

    if (this.animator) {
      const v = this.body.linvel();
      const speed = Math.hypot(v.x, v.z);
      const grounded = this.isCharacter ? this.grounded : true;
      const runThreshold = Math.max(2.5, this.stats.getBase('speed') * 0.55);
      this.animator.update(dt, locomotionState({ speed, runThreshold, grounded, verticalSpeed: v.y }), speed);
    }

    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.visual.visible = this.flashTime <= 0 || Math.floor(time * 12) % 2 === 0;
    } else {
      this.visual.visible = true;
    }
  }
}

interface ZoneInstance {
  info: ZoneInfo;
  occupants: Set<EntityImpl>;
}

type ShapeLike = Pick<EntityDefinition['shape'], 'primitive' | 'size' | 'color' | 'finish' | 'trim'>;

/**
 * Rescales a geometry's UVs so one texture repeat covers METAL_TILE_METERS on every face, whatever
 * the size: a 12 m deck shows 6 rows of plates instead of one stretched plate.
 */
function meterUVs(geo: THREE.BufferGeometry, primitive: ShapeLike['primitive'], w: number, h: number, d: number) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const k = 1 / METAL_TILE_METERS;
  if (primitive === 'box') {
    // BoxGeometry faces, 4 vertices each: +x, -x, +y, -y, +z, -z.
    const faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    faces.forEach(([fu, fv], f) => {
      for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * fu * k, uv.getY(i) * fv * k);
    });
  } else {
    const around = Math.PI * Math.max(w, d);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around * k, uv.getY(i) * h * k);
  }
  uv.needsUpdate = true;
}

/** Glowing strips along the top edges of a box, or a ring on top of a round shape. */
function trimFor(shape: ShapeLike, w: number, h: number, d: number, materials: MaterialLibrary): THREE.Object3D {
  const mat = materials.glow(shape.trim!);
  const g = new THREE.Group();
  const t = Math.min(0.09, Math.max(0.03, Math.min(w, h, d) * 0.06));
  if (shape.primitive === 'box') {
    const y = h / 2 + 0.005;
    for (const [sx, sz, lx, lz] of [[0, d / 2, w, t], [0, -d / 2, w, t], [w / 2, 0, t, d], [-w / 2, 0, t, d]] as const) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(lx + 0.01, t, lz + 0.01), mat);
      strip.position.set(sx, y - t / 2 + 0.01, sz);
      g.add(strip);
    }
  } else {
    const r = Math.max(w, d) / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t / 2, 6, 40), mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = shape.primitive === 'cylinder' ? h / 2 : 0;
    g.add(ring);
  }
  return g;
}

function shapeMesh(shape: ShapeLike, scale: number, materials: MaterialLibrary): THREE.Object3D {
  const [w, h, d] = shape.size.map((n) => n * scale) as [number, number, number];
  let geo: THREE.BufferGeometry;
  switch (shape.primitive) {
    case 'box':
      geo = new THREE.BoxGeometry(w, h, d);
      break;
    case 'sphere':
      geo = new THREE.SphereGeometry(0.5, 24, 16);
      geo.scale(w, h, d);
      break;
    case 'capsule': {
      const r = Math.min(w, d) / 2;
      geo = new THREE.CapsuleGeometry(r, Math.max(0.01, h - 2 * r), 6, 16);
      break;
    }
    case 'cylinder':
      geo = new THREE.CylinderGeometry(w / 2, w / 2, h, 20);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(w / 2, h, 20);
      break;
  }
  if (shape.finish === 'metal') meterUVs(geo, shape.primitive, w, h, d);
  const mesh = new THREE.Mesh(geo, materials.create(shape as EntityDefinition['shape']));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (!shape.trim) return mesh;
  const g = new THREE.Group();
  g.add(mesh, trimFor(shape, w, h, d, materials));
  return g;
}

/** The entity's extra visual pieces (lamp bulbs, antennas, cockpits…), positioned relative to it. */
function partsMesh(parts: EntityDefinition['parts'], scale: number, materials: MaterialLibrary): THREE.Object3D | null {
  if (!parts.length) return null;
  const g = new THREE.Group();
  for (const p of parts) {
    const piece = shapeMesh(p, scale, materials);
    piece.position.set(p.at[0] * scale, p.at[1] * scale, p.at[2] * scale);
    piece.rotation.set(p.rotation[0], p.rotation[1], p.rotation[2]);
    g.add(piece);
  }
  return g;
}

/** Cartoon eyes on the +Z face so characters without a model show where they look. */
function eyes(shape: EntityDefinition['shape'], scale: number): THREE.Group {
  const [w, h, d] = shape.size.map((n) => n * scale) as [number, number, number];
  const front = (shape.primitive === 'box' ? d : Math.min(w, d)) / 2;
  const r = Math.max(0.07, Math.min(w, h) * 0.1);
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  const black = new THREE.MeshStandardMaterial({ color: '#111111' });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), white);
    eye.position.set(side * w * 0.22, h * 0.28, front * 0.92);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 10, 6), black);
    pupil.position.set(0, 0, r * 0.7);
    eye.add(pupil);
    g.add(eye);
  }
  return g;
}

export class GameWorld implements World {
  readonly physics: RAPIER_NS.World;
  private events: RAPIER_NS.EventQueue;
  private byCollider = new Map<number, EntityImpl>();
  private zonesByCollider = new Map<number, ZoneInstance>();
  private entities: EntityImpl[] = [];
  private removals: EntityImpl[] = [];
  private zoneHandlers = new Map<string, ZoneHandlers[]>();
  private touchHandlers: { a: string; b: string; fn: (a: Entity, b: Entity) => void }[] = [];
  private nextId = 1;
  private time = 0;
  private accumulator = 0;
  private loader = new GLTFLoader();
  private materials = new MaterialLibrary();
  private living: Living[] = [];
  private waters: Water[] = [];
  private sunDir = new THREE.Vector3(0, 1, 0);
  readonly bounds: World['bounds'];
  player!: EntityImpl;
  party: EntityImpl[] = [];
  private leaderRing: THREE.Mesh;

  constructor(
    private R: Rapier,
    readonly scene: THREE.Scene,
    private bp: Blueprint,
    private sceneDef: SceneDefinition,
    private resolveAsset: (path: string) => string,
    private pixelRatio = 1,
  ) {
    this.physics = new R.World({ x: 0, y: bp.tuning.gravity ?? -20, z: 0 });
    this.physics.timestep = 1 / 60;
    this.events = new R.EventQueue(true);
    const [gw, gd] = sceneDef.ground.size;
    this.bounds = { minX: -gw / 2, maxX: gw / 2, minZ: -gd / 2, maxZ: gd / 2 };
    this.buildEnvironment();
    this.buildContent();
    this.buildLife();
    this.leaderRing = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.95, 32),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false }),
    );
    this.leaderRing.rotation.x = -Math.PI / 2;
    this.leaderRing.visible = this.party.length > 1;
    this.scene.add(this.leaderRing);
  }

  // ---------------------------------------------------------------- construction

  private buildEnvironment() {
    const { ground, sky, map, light, effects } = this.sceneDef;
    const [gw, gd] = ground.size;
    this.sunDir = directionFrom(light.sunAzimuth, light.sunElevation);
    buildLights(this.scene, light, Math.max(gw, gd));
    const skyLife = buildSky(this.scene, sky, this.sunDir, this.pixelRatio);
    if (skyLife) this.living.push(skyLife);
    if (effects.motes) this.living.push(buildMotes(this.scene, effects.motes, this.bounds, this.pixelRatio));

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), new THREE.MeshStandardMaterial({ color: ground.color, roughness: 1 }));
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = true;
    this.scene.add(plane);

    const R = this.R;
    const fixed = (x: number, y: number, z: number) => this.physics.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    this.physics.createCollider(R.ColliderDesc.cuboid(gw / 2, 0.5, gd / 2), fixed(0, -0.5, 0));
    // Invisible walls keep everything on the island.
    const wallH = 10;
    this.physics.createCollider(R.ColliderDesc.cuboid(0.5, wallH, gd / 2 + 1), fixed(-gw / 2 - 0.5, wallH, 0));
    this.physics.createCollider(R.ColliderDesc.cuboid(0.5, wallH, gd / 2 + 1), fixed(gw / 2 + 0.5, wallH, 0));
    this.physics.createCollider(R.ColliderDesc.cuboid(gw / 2 + 1, wallH, 0.5), fixed(0, wallH, -gd / 2 - 0.5));
    this.physics.createCollider(R.ColliderDesc.cuboid(gw / 2 + 1, wallH, 0.5), fixed(0, wallH, gd / 2 + 0.5));

    if (map) {
      // Phase 0: maps are visual only; collision comes from the ground + entities.
      this.loadModel(map).then(
        (gltf) => this.scene.add(gltf.scene.clone(true)),
        (err) => console.warn(`[gs] could not load map ${map}:`, err),
      );
    }
  }

  private buildContent() {
    const sd = this.sceneDef;
    for (const z of sd.zones) {
      const def = this.bp.zones[z.zone]!;
      this.addZone(z.zone, def, z.at, z.size);
    }
    const members = this.bp.party ?? [Object.keys(this.bp.entities).find((k) => this.bp.entities[k]!.role === 'player')!];
    const [px, py, pz] = sd.playerSpawn;
    // Leader at playerSpawn, the rest in a V behind it (+Z is "behind" for the default camera).
    this.party = members.map((kind, i) => {
      const row = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
      return this.spawnInternal(kind, { x: px + side * 2.2, y: py, z: pz + row * 2.5 });
    });
    this.player = this.party[0]!;

    for (const p of sd.placements) {
      const [x, y, z] = p.at;
      const e = this.spawnInternal(p.entity, { x, y, z }, p.scale);
      e.setFacing(p.rotationY);
      if (e.def.physics.body !== 'dynamic') {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rotationY);
        e.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
      }
    }

    for (const s of sd.scatter) {
      const rng = createRng(s.seed);
      const margin = 2;
      const area = s.area ?? { min: [this.bounds.minX + margin, this.bounds.minZ + margin], max: [this.bounds.maxX - margin, this.bounds.maxZ - margin] };
      const def = this.bp.entities[s.entity]!;
      const lift = halfHeightOf(def.shape, 1) + (def.role === 'collectible' ? 0.4 : 0.02);
      for (let i = 0; i < s.count; i++) {
        const x = area.min[0] + rng() * (area.max[0] - area.min[0]);
        const z = area.min[1] + rng() * (area.max[1] - area.min[1]);
        this.spawnInternal(s.entity, { x, y: lift, z });
      }
    }
  }

  /** Ambient creatures: scenery only, they never touch physics or game events. */
  private buildLife() {
    const sd = this.sceneDef;
    if (!sd.life.length) return;
    const obstacles: Area[] = this.entities
      .filter((e) => e.def.physics.body === 'static' || e.def.physics.body === 'kinematic')
      .map((e) => {
        const b = new THREE.Box3().setFromObject(e.object);
        return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z, y: b.max.y };
      });
    for (const l of sd.life) {
      const areas: Area[] = sd.zones
        .filter((z) => z.zone === l.zone)
        .map((z) => ({ minX: z.at[0] - z.size[0] / 2, maxX: z.at[0] + z.size[0] / 2, minZ: z.at[2] - z.size[2] / 2, maxZ: z.at[2] + z.size[2] / 2, y: z.at[1] + z.size[1] / 2 }));
      this.living.push(buildJumpingFish(this.scene, l, areas, obstacles));
    }
  }

  private addZone(id: string, def: ZoneDefinition, at: [number, number, number], size: [number, number, number]) {
    const [x, y, z] = at;
    const [w, h, d] = size;
    if (def.look.style === 'water') {
      const sky = this.sceneDef.sky;
      // What the water mirrors at grazing angles: the horizon, tinted by the first nebula color in space.
      const reflect = new THREE.Color(sky.horizon ?? sky.color);
      if (sky.style === 'space' && sky.nebula) reflect.lerp(new THREE.Color(sky.nebula.colors[0]), 0.3);
      const water = buildWater(this.scene, def, at, size, reflect, this.sunDir, new THREE.Color(this.sceneDef.light.sun));
      this.waters.push(water);
      this.living.push(water);
    } else {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: def.look.color, transparent: true, opacity: def.look.opacity, depthWrite: false, roughness: 0.2 }),
      );
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    const body = this.physics.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const collider = this.physics.createCollider(
      this.R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setSensor(true)
        .setActiveEvents(this.R.ActiveEvents.COLLISION_EVENTS)
        .setActiveCollisionTypes(this.R.ActiveCollisionTypes.ALL),
      body,
    );
    this.zonesByCollider.set(collider.handle, { info: { id, name: def.name, params: def.params }, occupants: new Set() });
  }

  private colliderDesc(shape: EntityDefinition['shape'], scale: number): RAPIER_NS.ColliderDesc {
    const R = this.R;
    const [w, h, d] = shape.size.map((n) => n * scale) as [number, number, number];
    switch (shape.primitive) {
      case 'box':
        return R.ColliderDesc.cuboid(w / 2, h / 2, d / 2);
      case 'sphere':
        return R.ColliderDesc.ball(w / 2);
      case 'capsule': {
        const r = Math.min(w, d) / 2;
        return R.ColliderDesc.capsule(Math.max(0.01, h / 2 - r), r);
      }
      case 'cylinder':
        return R.ColliderDesc.cylinder(h / 2, w / 2);
      case 'cone':
        return R.ColliderDesc.cone(h / 2, w / 2);
    }
  }

  private spawnInternal(kind: string, at: PositionLike, scale = 1): EntityImpl {
    const def = this.bp.entities[kind];
    if (!def) throw new Error(`unknown entity '${kind}': declare it in blueprint.entities`);
    const R = this.R;
    const bodyType = def.physics.body;
    const bodyDesc =
      bodyType === 'dynamic'
        ? R.RigidBodyDesc.dynamic().lockRotations().setCcdEnabled(true)
        : bodyType === 'kinematic'
          ? R.RigidBodyDesc.kinematicVelocityBased()
          : R.RigidBodyDesc.fixed();
    const body = this.physics.createRigidBody(bodyDesc.setTranslation(at.x, at.y, at.z));
    let cdesc = this.colliderDesc(def.shape, scale).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
    if (bodyType === 'sensor') cdesc = cdesc.setSensor(true).setActiveCollisionTypes(R.ActiveCollisionTypes.ALL);
    if (bodyType === 'dynamic') {
      cdesc = cdesc.setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min);
      if (def.physics.mass) cdesc = cdesc.setMass(def.physics.mass);
    }
    const collider = this.physics.createCollider(cdesc, body);

    const entity = new EntityImpl(this.nextId++, kind, def, body, collider, this, scale);
    const primitive = new THREE.Group();
    primitive.add(shapeMesh(def.shape, scale, this.materials));
    const parts = partsMesh(def.parts, scale, this.materials);
    if (parts) primitive.add(parts);
    if (CHARACTER_ROLES.has(def.role)) primitive.add(eyes(def.shape, scale));
    entity.visualRoot.add(primitive);
    if (entity.isCharacter) entity.setAnimator(new ProceduralAnimator(entity.visualRoot, halfHeightOf(def.shape, scale) * 2));
    if (def.model) this.attachModel(entity, def, primitive, scale);

    entity.object.position.set(at.x, at.y, at.z);
    this.scene.add(entity.object);
    this.byCollider.set(collider.handle, entity);
    this.entities.push(entity);
    return entity;
  }

  private loadModel(path: string): Promise<GLTF> {
    let p = gltfCache.get(path);
    if (!p) gltfCache.set(path, (p = this.loader.loadAsync(this.resolveAsset(path))));
    return p;
  }

  private attachModel(entity: EntityImpl, def: EntityDefinition, primitive: THREE.Group, scale: number) {
    this.loadModel(def.model!).then(
      (gltf) => {
        if (!entity.alive) return;
        const t = def.modelTransform ?? { scale: 1, rotationY: 0, offsetY: 0 };
        const model = cloneSkinned(gltf.scene);
        const holder = new THREE.Group();
        holder.add(model);
        model.rotation.y = t.rotationY;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model, true);
        const size = box.getSize(new THREE.Vector3());
        const targetH = halfHeightOf(def.shape, scale) * 2;
        const k = (size.y > 0 ? targetH / size.y : 1) * t.scale;
        holder.scale.setScalar(k);
        holder.position.y = -box.min.y * k - targetH / 2 + t.offsetY;
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.frustumCulled = false; // skinned bounds are unreliable while animating
          if (def.shape.finish !== 'matte') mesh.material = this.materials.create(def.shape, k);
        });
        primitive.visible = false;
        entity.visualRoot.add(holder);
        if (gltf.animations.length) entity.setAnimator(new ClipAnimator(model, gltf.animations, def.animations));
      },
      (err) => console.warn(`[gs] could not load model ${def.model} for '${entity.kind}', using its shape:`, err),
    );
  }

  // ---------------------------------------------------------------- public API

  spawn(kind: string, at: PositionLike): Entity {
    const def = this.bp.entities[kind];
    if (def?.role === 'player') throw new Error('players are spawned automatically: use world.player / world.party');
    return this.spawnInternal(kind, at);
  }

  setPlayer(member: Entity | string): Entity {
    const target = typeof member === 'string' ? this.party.find((e) => e.kind === member) : this.party.find((e) => e === member);
    if (!target) throw new Error(`'${typeof member === 'string' ? member : member.kind}' is not in the party (${this.party.map((e) => e.kind).join(', ')})`);
    if (!target.alive) throw new Error(`'${target.kind}' is not alive`);
    this.player = target;
    return target;
  }

  find(filter?: string | EntityFilter): Entity[] {
    const f: EntityFilter = typeof filter === 'string' ? { kind: filter } : (filter ?? {});
    return this.entities.filter(
      (e) => e.alive && (!f.kind || e.kind === f.kind) && (!f.role || e.role === f.role) && (!f.tag || e.tags.includes(f.tag)),
    );
  }

  onZone(zoneId: string, handlers: ZoneHandlers): void {
    if (!this.bp.zones[zoneId]) throw new Error(`unknown zone '${zoneId}': declare it in blueprint.zones`);
    const list = this.zoneHandlers.get(zoneId) ?? [];
    list.push(handlers);
    this.zoneHandlers.set(zoneId, list);
  }

  onTouch(kindA: string, kindB: string, handler: (a: Entity, b: Entity) => void): void {
    for (const k of [kindA, kindB]) {
      if (!this.bp.entities[k]) throw new Error(`unknown entity '${k}' in onTouch: declare it in blueprint.entities`);
    }
    this.touchHandlers.push({ a: kindA, b: kindB, fn: handler });
  }

  randomPoint(margin = 2): PositionLike {
    const b = this.bounds;
    return {
      x: b.minX + margin + Math.random() * (b.maxX - b.minX - 2 * margin),
      y: 0,
      z: b.minZ + margin + Math.random() * (b.maxZ - b.minZ - 2 * margin),
    };
  }

  // ---------------------------------------------------------------- runtime internals

  partWater(at: PositionLike, radius: number, seconds: number): void {
    for (const w of this.waters) w.part(at.x, at.z, Math.max(0.5, radius), this.time, this.time + Math.max(0, seconds));
  }

  isGrounded(e: EntityImpl): boolean {
    const t = e.body.translation();
    const ray = new this.R.Ray({ x: t.x, y: t.y, z: t.z }, { x: 0, y: -1, z: 0 });
    const hit = this.physics.castRay(ray, e.halfHeight + 0.15, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, e.body);
    return hit !== null && Math.abs(e.body.linvel().y) < 2.5;
  }

  queueRemoval(e: EntityImpl): void {
    this.removals.push(e);
  }

  /** Fixed-timestep physics + collision dispatch. */
  step(dt: number): void {
    this.accumulator = Math.min(this.accumulator + dt, 4 / 60);
    while (this.accumulator >= 1 / 60) {
      this.physics.step(this.events);
      this.events.drainCollisionEvents((h1, h2, started) => this.dispatch(h1, h2, started));
      this.flushRemovals();
      this.accumulator -= 1 / 60;
    }
  }

  private dispatch(h1: number, h2: number, started: boolean) {
    const z1 = this.zonesByCollider.get(h1), z2 = this.zonesByCollider.get(h2);
    if (z1 || z2) {
      const zone = (z1 ?? z2)!;
      const entity = this.byCollider.get(z1 ? h2 : h1);
      if (!entity || !entity.alive) return;
      const handlers = this.zoneHandlers.get(zone.info.id) ?? [];
      if (started && !zone.occupants.has(entity)) {
        zone.occupants.add(entity);
        handlers.forEach((h) => h.enter?.(entity, zone.info));
      } else if (!started && zone.occupants.has(entity)) {
        zone.occupants.delete(entity);
        handlers.forEach((h) => h.exit?.(entity, zone.info));
      }
      return;
    }
    if (!started) return;
    const a = this.byCollider.get(h1), b = this.byCollider.get(h2);
    if (!a || !b) return;
    for (const t of this.touchHandlers) {
      if (!a.alive || !b.alive) return;
      if (a.kind === t.a && b.kind === t.b) t.fn(a, b);
      else if (b.kind === t.a && a.kind === t.b) t.fn(b, a);
    }
  }

  private flushRemovals() {
    if (!this.removals.length) return;
    for (const e of this.removals) {
      for (const zone of this.zonesByCollider.values()) zone.occupants.delete(e);
      this.byCollider.delete(e.collider.handle);
      this.physics.removeRigidBody(e.body);
      this.scene.remove(e.object);
    }
    const dead = new Set(this.removals);
    this.entities = this.entities.filter((e) => !dead.has(e));
    this.removals = [];
  }

  /** Copy physics into visuals; called every rendered frame. */
  sync(dt: number, cameraPosition?: THREE.Vector3): void {
    this.flushRemovals();
    this.time += dt;
    this.materials.update(this.time);
    const cam = cameraPosition ?? this.player.object.position;
    for (const l of this.living) l.update(this.time, cam);
    for (const e of this.entities) e.sync(dt, this.time);
    if (this.leaderRing.visible) {
      const p = this.player.object.position;
      this.leaderRing.position.set(p.x, p.y - this.player.halfHeight + 0.06, p.z);
      (this.leaderRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.25 * Math.sin(this.time * 5);
    }
  }

  get entityCount(): number {
    return this.entities.length;
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const m = mesh.material;
        (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      }
    });
    this.events.free();
    this.physics.free();
  }
}
