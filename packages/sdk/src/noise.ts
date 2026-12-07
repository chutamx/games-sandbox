/**
 * Small, deterministic value noise used to bake textures once at load time (sky nebulae, water
 * ripples) instead of computing noise for every pixel on every frame.
 */

function hashInt(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 & 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 3D value noise in [0, 1). */
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const c = (dx: number, dy: number, dz: number) => hashInt(ix + dx, iy + dy, iz + dz);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), fx), lerp(c(0, 1, 0), c(1, 1, 0), fx), fy),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), fx), lerp(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

/** Fractal 3D noise, roughly in [0, 1). */
export function fbm3(x: number, y: number, z: number, octaves = 5): number {
  let v = 0, a = 0.5;
  for (let i = 0; i < octaves; i++) {
    v += a * noise3(x, y, z);
    x *= 2.02; y *= 2.02; z *= 2.02;
    a *= 0.5;
  }
  return v;
}

/** 2D value noise that repeats every `period` units on both axes (for seamless textures). */
export function tileNoise2(x: number, y: number, period: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const w = (i: number) => ((i % period) + period) % period;
  const c = (dx: number, dy: number) => hashInt(w(ix + dx), w(iy + dy), seed);
  return lerp(lerp(c(0, 0), c(1, 0), fx), lerp(c(0, 1), c(1, 1), fx), fy);
}

/** Seamless fractal noise over the unit square (u, v in [0, 1)). */
export function tileFbm2(u: number, v: number, basePeriod: number, octaves = 4, seed = 0): number {
  let sum = 0, a = 0.5, period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += a * tileNoise2(u * period, v * period, period, seed + i);
    period *= 2;
    a *= 0.5;
  }
  return sum;
}
