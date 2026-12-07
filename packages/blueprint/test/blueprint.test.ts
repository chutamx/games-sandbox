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
