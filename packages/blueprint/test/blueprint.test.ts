import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateBlueprint, type BlueprintInput } from '../src/index.ts';

const mateo = JSON.parse(readFileSync(join(import.meta.dirname, '../../../games/mateo-raptor/blueprint.json'), 'utf8')) as BlueprintInput;
const clone = (): any => structuredClone(mateo);

describe('blueprint v0.1', () => {
  it('accepts the example game and fills defaults', () => {
    const r = validateBlueprint(mateo);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.blueprint.entities.rock!.tags).toEqual([]);
    expect(r.blueprint.scenes[0]!.placements[2]!.scale).toBe(1);
  });

  it('defaults shape finish to matte and accepts glow/galaxy, rejecting others', () => {
    const r = validateBlueprint(mateo);
    expect(r.ok && r.blueprint.entities.rock!.shape.finish).toBe('matte');
    const bp = clone();
    bp.entities.velociraptor.shape.finish = 'galaxy';
    bp.entities.egg.shape.finish = 'glow';
    expect(validateBlueprint(bp).ok).toBe(true);
    bp.entities.rock.shape.finish = 'shiny';
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('accepts model transforms and partial standard animation maps, rejecting unknown names', () => {
    const bp = clone();
    bp.entities.velociraptor.model = 'assets/raptor.glb';
    bp.entities.velociraptor.modelTransform = { rotationY: 3.14 };
    bp.entities.velociraptor.animations = { run: 'Armature|Run', attack_light: 'Bite' };
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.blueprint.entities.velociraptor!.modelTransform).toEqual({ scale: 1, rotationY: 3.14, offsetY: 0 });
    bp.entities.velociraptor.animations = { sprint: 'Run' };
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('defaults scenes to a plain sunny sky with no effects', () => {
    const r = validateBlueprint(mateo);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const scene = r.blueprint.scenes[0]!;
    expect(scene.sky.style).toBe('plain');
    expect(scene.light.sunIntensity).toBe(2.2);
    expect(scene.effects.bloom).toBeUndefined();
    expect(scene.effects.vignette).toBe(0);
  });

  it('accepts a space sky with nebula, planets, mood light and effects', () => {
    const bp = clone();
    bp.scenes[0].sky = {
      color: '#0d0630', horizon: '#3b1d7a', style: 'space', stars: 3000,
      nebula: { colors: ['#ff3df0', '#2ad4ff'] },
      planets: [{ color: '#ff9a3c', size: 0.3, rings: '#ffd9a0' }],
    };
    bp.scenes[0].light = { sun: '#fff0fa', ambient: 1.1 };
    bp.scenes[0].effects = { bloom: { strength: 1 }, motes: { count: 200 }, vignette: 0.3 };
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const scene = r.blueprint.scenes[0]!;
    expect(scene.sky.nebula!.strength).toBe(0.6);
    expect(scene.sky.planets[0]!.glow).toBe(true);
    expect(scene.light.ground).toBe('#445533');
    expect(scene.effects.bloom!.threshold).toBe(0.75);
    expect(scene.effects.motes!.height).toEqual([0.5, 12]);
  });

  it('rejects unknown sky styles, too many nebula colors and out-of-range effects with paths', () => {
    const bp = clone();
    bp.scenes[0].sky = { color: '#000000', style: 'clouds' };
    bp.scenes[0].effects = { bloom: { strength: 9 } };
    let r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join('\n')).toContain('scenes[0].sky.style');
    expect(r.errors.join('\n')).toContain('scenes[0].effects.bloom.strength');
    bp.scenes[0].sky = { color: '#000000', style: 'space', nebula: { colors: ['#111111', '#222222', '#333333', '#444444'] } };
    bp.scenes[0].effects = {};
    r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
  });

  it('accepts living water zones and fills water defaults', () => {
    const bp = clone();
    const zoneId = Object.keys(bp.zones)[0]!;
    bp.zones[zoneId].look = { color: '#1fb5ff', style: 'water', toHorizon: true };
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const look = r.blueprint.zones[zoneId]!.look;
    expect(look.waveHeight).toBe(0.15);
    expect(look.waveSpeed).toBe(1);
    expect(look.foamColor).toBe('#e8f6ff');
    bp.zones[zoneId].look.style = 'lava';
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('accepts metal finish, neon trim and visual parts, filling part defaults', () => {
    const bp = clone();
    bp.entities.rock.shape.finish = 'metal';
    bp.entities.rock.shape.trim = '#2ad4ff';
    bp.entities.rock.parts = [{ primitive: 'sphere', size: [0.4, 0.4, 0.4], color: '#9ff3ff', finish: 'glow', at: [0, 1, 0] }];
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.blueprint.entities.rock!.parts[0]!.rotation).toEqual([0, 0, 0]);
    expect(r.blueprint.entities.egg!.parts).toEqual([]);
    bp.entities.rock.parts[0].collides = true;
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('accepts ambient life only in zones placed in the scene', () => {
    const bp = clone();
    const zoneId = bp.scenes[0].zones[0].zone;
    bp.scenes[0].life = [{ type: 'jumpingFish', zone: zoneId }];
    let r = validateBlueprint(bp);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.blueprint.scenes[0]!.life[0]!.count).toBe(6);
    bp.scenes[0].life = [{ type: 'jumpingFish', zone: 'lava' }];
    r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('scenes[0].life[0].zone');
    bp.scenes[0].life = [{ type: 'dragons', zone: zoneId }];
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('rejects references to unknown entities with a readable path', () => {
    const bp = clone();
    bp.scenes[0].placements.push({ entity: 'rok', at: [0, 0, 0] });
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.some((e) => e.startsWith('scenes[0].placements[6].entity') && e.includes("unknown entity 'rok'"))).toBe(true);
  });

  it('accepts a party of players and validates its members', () => {
    const bp = clone();
    bp.entities.raptor2 = structuredClone(bp.entities.velociraptor);
    expect(validateBlueprint(bp).ok).toBe(false); // two players, no party
    bp.party = ['velociraptor', 'raptor2'];
    expect(validateBlueprint(bp).ok).toBe(true);
    bp.party = ['velociraptor', 'trex'];
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join()).toContain("'trex' must have role 'player'");
    expect(r.errors.join()).toContain('missing: raptor2');
  });

  it('requires exactly one player', () => {
    const bp = clone();
    bp.entities.trex.role = 'player';
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
  });

  it('rejects typos in structural keys (strict objects)', () => {
    const bp = clone();
    bp.camera.distnace = 3;
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('requires capabilities for what the blueprint uses', () => {
    const bp = clone();
    bp.capabilities = ['physics3d', 'gamepad'];
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join()).toContain("add 'audio'");
  });

  it('keeps Profile B closed until phase 6', () => {
    const bp = clone();
    bp.profile = 'realtime';
    expect(validateBlueprint(bp).ok).toBe(false);
  });

  it('rejects assets outside assets/ and unknown bindings', () => {
    const bp = clone();
    bp.entities.egg.model = '../secret.glb';
    bp.controls.jump = ['Spacebar'];
    const r = validateBlueprint(bp);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.length).toBeGreaterThanOrEqual(2);
  });
});
