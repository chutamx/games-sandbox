import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FxSystem, ringAt } from '../src/fx.ts';
import { partStrength, PART_CLOSE_SECONDS, PART_OPEN_SECONDS } from '../src/environment.ts';

describe('fx.ring', () => {
  it('grows out to its radius while fading', () => {
    expect(ringAt(0, 1, 6).scale).toBeLessThan(0.1);
    expect(ringAt(0.5, 1, 6).scale).toBeGreaterThan(4);
    expect(ringAt(1, 1, 6).scale).toBeCloseTo(6);
    expect(ringAt(0, 1, 6).opacity).toBe(1);
    expect(ringAt(1, 1, 6).opacity).toBe(0);
  });

  it('removes the ring from the scene once it is over', () => {
    const scene = new THREE.Scene();
    const fx = new FxSystem(scene);
    fx.ring({ x: 0, y: 1, z: 0 }, '#7fffd4', 5, 0.5);
    expect(fx.activeRings).toBe(1);
    expect(scene.children).toHaveLength(1);
    fx.update(0.3);
    expect(fx.activeRings).toBe(1);
    fx.update(0.3);
    expect(fx.activeRings).toBe(0);
    expect(scene.children).toHaveLength(0);
  });
});

describe('partWater', () => {
  it('opens quickly, stays open, then closes by itself', () => {
    expect(partStrength(9.9, 10, 14)).toBe(0);
    expect(partStrength(10 + PART_OPEN_SECONDS / 2, 10, 14)).toBeCloseTo(0.5);
    expect(partStrength(12, 10, 14)).toBe(1);
    expect(partStrength(14 - PART_CLOSE_SECONDS / 2, 10, 14)).toBeCloseTo(0.5);
    expect(partStrength(14, 10, 14)).toBe(0);
  });
});
