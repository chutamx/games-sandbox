import { describe, expect, it } from 'vitest';
import { fbm3, noise3, tileFbm2, tileNoise2 } from '../src/noise.ts';

describe('baking noise', () => {
  it('is deterministic and stays in [0, 1)', () => {
    for (let i = 0; i < 200; i++) {
      const v = noise3(i * 0.37, i * 0.11, -i * 0.23);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(noise3(i * 0.37, i * 0.11, -i * 0.23)).toBe(v);
    }
    expect(fbm3(0.3, 0.7, 1.1)).toBeLessThan(1);
  });

  it('tiles seamlessly so baked textures repeat without seams', () => {
    for (const [x, y] of [[0.2, 0.9], [3.7, 1.1], [7.99, 0.01]] as const) {
      expect(tileNoise2(x, y, 8)).toBeCloseTo(tileNoise2(x + 8, y - 8, 8), 10);
    }
    for (const [u, v] of [[0.1, 0.4], [0.73, 0.02]] as const) {
      expect(tileFbm2(u, v, 4, 4, 3)).toBeCloseTo(tileFbm2(u + 1, v + 1, 4, 4, 3), 10);
    }
  });
});
