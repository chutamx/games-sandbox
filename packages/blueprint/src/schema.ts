import { z } from 'zod';

/**
 * Blueprint v0.1 — the engine-agnostic, data-only description of a game.
 *
 * Rule of thumb (see docs/ARCHITECTURE.md, ADR-001):
 *   - The blueprint holds DATA: entities, stats, tuning numbers, scenes, controls, assets, goals.
 *   - Game code holds BEHAVIOUR and reads its numbers from the blueprint at runtime.
 *
 * Units: meters, seconds, radians. Y is up. Colors are #rrggbb.
 * Nothing in here may reference Three.js, Rapier or any other engine: a future Godot exporter
 * must be able to consume this file unchanged.
 */

export const BLUEPRINT_VERSION = '0.1' as const;

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be kebab-case: lowercase letters, digits and dashes');

const id = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, 'must start with a letter and contain only letters, digits and _');

export const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
export const Vec2 = z.tuple([z.number(), z.number()]);
export const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex color like #33aa55');

const assetPath = (exts: string[]) =>
  z
    .string()
    .regex(
      new RegExp(`^assets/[a-zA-Z0-9_\\-/]+\\.(${exts.join('|')})$`),
      `must be a relative path under assets/ ending in .${exts.join(' / .')}`,
    );

export const Capability = z.enum([
  'physics3d',
  'audio',
  'gamepad',
  'saves',
  'leaderboard',
  /** Reserved for Profile B (realtime multiplayer, roadmap phase 6). */
  'multiplayer',
]);

/** Composite axis bindings produce a 2D vector; everything else is a button. */
export const AXIS_BINDINGS = ['WASD', 'Arrows', 'LeftStick', 'RightStick'] as const;
export const PAD_BUTTONS = [
  'PadA', 'PadB', 'PadX', 'PadY', 'PadLB', 'PadRB', 'PadLT', 'PadRT',
  'PadSelect', 'PadStart', 'PadUp', 'PadDown', 'PadLeft', 'PadRight',
] as const;
const KEY_CODE =
  /^(Key[A-Z]|Digit[0-9]|Space|Enter|Escape|Tab|Backspace|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;

export const Binding = z.string().refine(
  (b) => (AXIS_BINDINGS as readonly string[]).includes(b) || (PAD_BUTTONS as readonly string[]).includes(b) || KEY_CODE.test(b),
  {
    message: `unknown binding. Use an axis (${AXIS_BINDINGS.join(', ')}), a pad button (PadA…PadRight) or a KeyboardEvent.code (KeyE, Space, ShiftLeft…)`,
  },
);

/**
 * Standard animation names every game and every engine target agree on. A model's own clip names
 * are mapped to these (automatically by name, or explicitly with `animations`).
 */
export const STANDARD_ANIMATIONS = [
  'idle', 'walk', 'run', 'jump', 'fall', 'swim',
  'attack_light', 'attack_heavy', 'special', 'hit', 'ko', 'celebrate',
] as const;
export const AnimationName = z.enum(STANDARD_ANIMATIONS);

export const Shape = z.strictObject({
  primitive: z.enum(['box', 'sphere', 'capsule', 'cylinder', 'cone']),
  /** Width (x), height (y), depth (z) in meters. Spheres use x as diameter. */
  size: Vec3,
  color: Color,
  /**
   * Surface finish, described by intent (not by engine):
   *  - matte:  regular lit surface.
   *  - glow:   emits its own light (neon, energy, screens).
   *  - galaxy: living starfield + nebula inside the body with a bright rim; `color` tints the nebula.
   *  - metal:  sci-fi deck plates with seams, rivets and wear; `color` tints the metal.
   */
  finish: z.enum(['matte', 'glow', 'galaxy', 'metal']).default('matte'),
  /** Neon strip along the top edges (boxes) or the top rim (round shapes), in this color. Visual only. */
  trim: Color.optional(),
});

/** Extra visual-only piece of an entity (lamp bulb, antenna, cockpit…). Moves with it, never collides. */
export const PartDef = Shape.extend({
  /** Center of the piece, relative to the entity's center, in meters. */
  at: Vec3.default([0, 0, 0]),
  /** Rotation around x, y, z, in radians. */
  rotation: Vec3.default([0, 0, 0]),
});

export const EntityDef = z.strictObject({
  /** Human-facing name, as it appears in the design document. */
  name: z.string().optional(),
  role: z.enum(['player', 'enemy', 'collectible', 'prop', 'npc']),
  /** Optional 3D model. When missing (or while loading) the shape is rendered instead. */
  model: assetPath(['glb', 'gltf']).optional(),
  /**
   * Fine-tuning of the model. It is auto-scaled to the shape's height first; then `scale`
   * multiplies it, `rotationY` turns it (radians) so its front faces +Z, `offsetY` lifts it (m).
   */
  modelTransform: z
    .strictObject({
      scale: z.number().positive().default(1),
      rotationY: z.number().default(0),
      offsetY: z.number().default(0),
    })
    .optional(),
  /** Map standard animation names to the model's clip names. Omitted ones are guessed by name. */
  animations: z.partialRecord(AnimationName, z.string().min(1)).optional(),
  /** Visual fallback AND collision volume. */
  shape: Shape,
  /** Extra pieces drawn with the shape (not with a model), to build richer objects without one. */
  parts: z.array(PartDef).max(32).default([]),
  physics: z
    .strictObject({
      body: z.enum(['dynamic', 'kinematic', 'static', 'sensor']),
      mass: z.number().positive().optional(),
    })
    .default({ body: 'dynamic' }),
  /** Free-form tunable numbers (speed, hp, jumpForce, damage, points…). Game code reads these. */
  stats: z.record(id, z.number()).default({}),
  tags: z.array(id).default([]),
});

export const ZoneDef = z.strictObject({
  name: z.string().optional(),
  look: z.strictObject({
    color: Color,
    opacity: z.number().min(0).max(1).default(0.5),
    /** 'flat' = plain translucent volume. 'water' = living surface: waves, foam, reflections. */
    style: z.enum(['flat', 'water']).default('flat'),
    /** water: color seen when looking straight down into it (defaults to a darker `color`). */
    deepColor: Color.optional(),
    /** water: color of the foam on wave crests. */
    foamColor: Color.default('#e8f6ff'),
    /** water: crest height in meters (visual only; does not move bodies). */
    waveHeight: z.number().min(0).max(3).default(0.15),
    /** water: how fast the waves travel (1 = calm sea). */
    waveSpeed: z.number().min(0).max(5).default(1),
    /** Visual only: the surface keeps going to the horizon beyond the playable area. */
    toHorizon: z.boolean().default(false),
  }),
  /** Tunable numbers for this kind of zone (e.g. speedMultiplier for water). */
  params: z.record(id, z.number()).default({}),
});

export const SoundDef = z
  .strictObject({
    file: assetPath(['ogg', 'mp3', 'wav']).optional(),
    /** Procedural fallback so games have sound before any asset exists. */
    synth: z
      .strictObject({
        wave: z.enum(['sine', 'square', 'sawtooth', 'triangle']).default('square'),
        freq: z.number().positive(),
        slideTo: z.number().positive().optional(),
        duration: z.number().positive().max(5),
      })
      .optional(),
    volume: z.number().min(0).max(1).default(0.5),
  })
  .refine((s) => s.file || s.synth, { message: 'a sound needs a file, a synth, or both' });

export const SceneDef = z.strictObject({
  id,
  name: z.string().optional(),
  ground: z.strictObject({ size: Vec2, color: Color }),
  sky: z
    .strictObject({
      /** Main sky color (the top of the sky when `horizon` is given). Fog uses `horizon` or this. */
      color: Color,
      fog: z.strictObject({ near: z.number().nonnegative(), far: z.number().positive() }).optional(),
      /** 'plain' = one color. 'space' = outer space: gradient, stars, nebulae, planets. */
      style: z.enum(['plain', 'space']).default('plain'),
      /** Color near the horizon; the sky fades from it to `color`. */
      horizon: Color.optional(),
      /** space: how many stars (they twinkle). */
      stars: z.number().int().min(0).max(20000).default(2500),
      /** space: clouds of colored gas. 1 to 3 colors; strength 0..1. */
      nebula: z
        .strictObject({ colors: z.array(Color).min(1).max(3), strength: z.number().min(0).max(1).default(0.6) })
        .optional(),
      /** space: planets and moons painted on the sky (not reachable). */
      planets: z
        .array(
          z.strictObject({
            color: Color,
            /** Apparent diameter, in radians (0.2 ≈ a big moon, 0.6 = huge). */
            size: z.number().min(0.01).max(1.5),
            /** Compass direction around Y (0 = toward -Z, i.e. "ahead" of the default camera). */
            azimuth: z.number().default(0),
            /** Height above the horizon. */
            elevation: z.number().min(-0.2).max(1.5).default(0.4),
            /** Rings around it, with this color. */
            rings: Color.optional(),
            /** Soft halo of light around it. */
            glow: z.boolean().default(true),
          }),
        )
        .max(8)
        .default([]),
    })
    .default({ color: '#87ceeb', style: 'plain', stars: 2500, planets: [] }),
  /** Mood lighting. Omit for a sunny day. */
  light: z
    .strictObject({
      /** Light coming from the sky above and bounced from the ground below. */
      sky: Color.default('#ffffff'),
      ground: Color.default('#445533'),
      ambient: z.number().min(0).max(5).default(1.4),
      /** Main light (sun, star, big lamp): color, strength and where it comes from. */
      sun: Color.default('#fff4e0'),
      sunIntensity: z.number().min(0).max(10).default(2.2),
      sunAzimuth: z.number().default(2.21),
      sunElevation: z.number().min(0.05).max(1.57).default(0.95),
    })
    .default({ sky: '#ffffff', ground: '#445533', ambient: 1.4, sun: '#fff4e0', sunIntensity: 2.2, sunAzimuth: 2.21, sunElevation: 0.95 }),
  /** Screen-wide atmosphere. Everything optional; omit for none. */
  effects: z
    .strictObject({
      /** Bright and glowing things spill light around them. strength 0..3. */
      bloom: z
        .strictObject({
          strength: z.number().min(0).max(3).default(0.8),
          radius: z.number().min(0).max(1).default(0.4),
          /** 0..1: how bright something must be to glow (lower = more things glow). */
          threshold: z.number().min(0).max(1).default(0.75),
        })
        .optional(),
      /** Tiny glowing specks floating in the air: dust, spores, sparks, plankton. */
      motes: z
        .strictObject({
          count: z.number().int().min(1).max(5000).default(400),
          color: Color.default('#bfe6ff'),
          size: z.number().positive().max(1).default(0.12),
          /** Height band (meters above the ground) where they float. */
          height: Vec2.default([0.5, 12]),
        })
        .optional(),
      /** Darkens the screen corners, 0..1. */
      vignette: z.number().min(0).max(1).default(0),
    })
    .default({ vignette: 0 }),
  map: assetPath(['glb', 'gltf']).optional(),
  playerSpawn: Vec3,
  placements: z
    .array(
      z.strictObject({
        entity: id,
        at: Vec3,
        rotationY: z.number().default(0),
        scale: z.number().positive().default(1),
      }),
    )
    .default([]),
  /** Random placement inside an area (x/z bounds). Deterministic for a given seed. */
  scatter: z
    .array(
      z.strictObject({
        entity: id,
        count: z.number().int().positive().max(500),
        area: z.strictObject({ min: Vec2, max: Vec2 }).optional(),
        seed: z.number().int().default(1),
      }),
    )
    .default([]),
  zones: z.array(z.strictObject({ zone: id, at: Vec3, size: Vec3 })).default([]),
  /**
   * Ambient life that is pure scenery (no collision, no events):
   *  - jumpingFish: fish that leap out of a zone's surface now and then (use it on water zones).
   */
  life: z
    .array(
      z.strictObject({
        type: z.enum(['jumpingFish']),
        /** Zone id (from blueprint.zones) whose placed areas they live in. */
        zone: id,
        count: z.number().int().min(1).max(60).default(6),
        color: Color.default('#ff9a3c'),
        /** Body length in meters. */
        size: z.number().positive().max(5).default(0.6),
        /** Average seconds between two jumps of the same fish. */
        every: z.number().positive().default(4),
      }),
    )
    .default([]),
});

export const GoalDef = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('event'),
    /** The goal triggers once the game code has emitted this event `count` times. */
    event: id,
    count: z.number().int().positive().default(1),
    description: z.string(),
  }),
  z.strictObject({
    type: z.literal('timer'),
    seconds: z.number().positive(),
    description: z.string(),
  }),
]);

export const CameraDef = z
  .strictObject({
    mode: z.enum(['follow', 'top-down', 'fixed']).default('follow'),
    distance: z.number().positive().default(10),
    height: z.number().default(6),
    fov: z.number().min(20).max(120).default(60),
  })
  .default({ mode: 'follow', distance: 10, height: 6, fov: 60 });

export const BlueprintSchema = z
  .strictObject({
    /** Optional pointer to blueprint.schema.json for editor autocomplete. */
    $schema: z.string().optional(),
    blueprintVersion: z.literal(BLUEPRINT_VERSION),
    game: z.strictObject({
      slug,
      title: z.string().min(1),
      /** Language of the few texts the SDK shows by itself (start / pause / win / lose screens). */
      locale: z.enum(['es', 'en']).default('en'),
    }),
    /** 'local' = Profile A (everything in the browser). 'realtime' = Profile B (not available yet). */
    profile: z.enum(['local', 'realtime']).default('local'),
    capabilities: z.array(Capability).default([]),
    controls: z.record(id, z.array(Binding).min(1)),
    /**
     * Squad of playable characters (all with role 'player'). The first one starts as the active
     * player; the rest spawn next to it. Omit for single-character games.
     */
    party: z.array(id).min(1).optional(),
    camera: CameraDef,
    /** Global tunable numbers (gravity, difficulty multipliers, spawn rates…). */
    tuning: z.record(id, z.number()).default({}),
    entities: z.record(id, EntityDef),
    zones: z.record(id, ZoneDef).default({}),
    sounds: z.record(id, SoundDef).default({}),
    scenes: z.array(SceneDef).min(1),
    goals: z.strictObject({
      win: z.array(GoalDef).min(1),
      lose: z.array(GoalDef).default([]),
    }),
  })
  .superRefine((bp, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });

    if (bp.profile === 'realtime') {
      issue(['profile'], "'realtime' (Profile B, multiplayer) is not available yet — roadmap phase 6. Use 'local'.");
    }
    if (bp.capabilities.includes('multiplayer')) {
      issue(['capabilities'], "'multiplayer' is reserved for roadmap phase 6.");
    }

    const entityIds = Object.keys(bp.entities);
    const players = entityIds.filter((e) => bp.entities[e]?.role === 'player');
    if (bp.party) {
      bp.party.forEach((member, i) => {
        if (!bp.entities[member]) issue(['party', i], `unknown entity '${member}' — available: ${entityIds.join(', ')}`);
        else if (bp.entities[member]?.role !== 'player') issue(['party', i], `'${member}' must have role 'player' to be in the party`);
      });
      if (new Set(bp.party).size !== bp.party.length) issue(['party'], 'party members must be unique');
      const outside = players.filter((p) => !bp.party!.includes(p));
      if (outside.length) issue(['party'], `every 'player' entity must be in the party; missing: ${outside.join(', ')}`);
    } else if (players.length !== 1) {
      issue(['entities'], `exactly one entity must have role 'player' (found ${players.length}: ${players.join(', ') || 'none'}). For a squad, list them in 'party'.`);
    }

    const needsPhysics = Object.values(bp.entities).some((e) => e.physics.body !== 'static');
    if (needsPhysics && !bp.capabilities.includes('physics3d')) {
      issue(['capabilities'], "entities use non-static bodies: add 'physics3d' to capabilities");
    }
    if (Object.keys(bp.sounds).length > 0 && !bp.capabilities.includes('audio')) {
      issue(['capabilities'], "sounds are declared: add 'audio' to capabilities");
    }
    const usesPad = Object.values(bp.controls).flat().some((b) => b.startsWith('Pad') || b.endsWith('Stick'));
    if (usesPad && !bp.capabilities.includes('gamepad')) {
      issue(['capabilities'], "controls use gamepad bindings: add 'gamepad' to capabilities");
    }

    const known = (list: string[]) => `available: ${list.join(', ') || '(none)'}`;
    const zoneIds = Object.keys(bp.zones);
    const sceneIds = new Set<string>();
    bp.scenes.forEach((scene, si) => {
      if (sceneIds.has(scene.id)) issue(['scenes', si, 'id'], `duplicate scene id '${scene.id}'`);
      sceneIds.add(scene.id);
      scene.placements.forEach((p, pi) => {
        if (!bp.entities[p.entity]) issue(['scenes', si, 'placements', pi, 'entity'], `unknown entity '${p.entity}' — ${known(entityIds)}`);
        else if (bp.entities[p.entity]?.role === 'player') issue(['scenes', si, 'placements', pi, 'entity'], 'players are placed with playerSpawn (the party spawns around it), not placements');
      });
      scene.scatter.forEach((s, i) => {
        if (!bp.entities[s.entity]) issue(['scenes', si, 'scatter', i, 'entity'], `unknown entity '${s.entity}' — ${known(entityIds)}`);
      });
      scene.zones.forEach((z, zi) => {
        if (!bp.zones[z.zone]) issue(['scenes', si, 'zones', zi, 'zone'], `unknown zone '${z.zone}' — ${known(zoneIds)}`);
      });
      const placedZones = scene.zones.map((z) => z.zone);
      scene.life.forEach((l, li) => {
        if (!placedZones.includes(l.zone)) {
          issue(['scenes', si, 'life', li, 'zone'], `zone '${l.zone}' is not placed in this scene — placed: ${placedZones.join(', ') || '(none)'}`);
        }
      });
    });
  });

/** What authors (humans/agents) write: defaults may be omitted. */
export type BlueprintInput = z.input<typeof BlueprintSchema>;
/** What the runtime receives after parsing: every default filled in. */
export type Blueprint = z.output<typeof BlueprintSchema>;
export type EntityDefinition = Blueprint['entities'][string];
export type ZoneDefinition = Blueprint['zones'][string];
export type SoundDefinition = Blueprint['sounds'][string];
export type SceneDefinition = Blueprint['scenes'][number];
export type GoalDefinition = Blueprint['goals']['win'][number];
export type CapabilityName = z.infer<typeof Capability>;
export type StandardAnimation = z.infer<typeof AnimationName>;
