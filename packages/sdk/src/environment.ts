import * as THREE from 'three';
import type { SceneDefinition, ZoneDefinition } from '@games-sandbox/blueprint';
import { fbm3, tileFbm2 } from './noise.ts';

type SkyDef = SceneDefinition['sky'];
type LightDef = SceneDefinition['light'];
type MotesDef = NonNullable<SceneDefinition['effects']['motes']>;

/** Something in the scenery that moves with time. */
export interface Living {
  update(time: number, cameraPosition: THREE.Vector3): void;
}

/** A body of water that can be pushed apart at a point for a while (`world.partWater`). */
export interface Water extends Living {
  part(x: number, z: number, radius: number, from: number, until: number): void;
}

/** Seconds the water takes to open, and to close again at the end. */
export const PART_OPEN_SECONDS = 0.35;
export const PART_CLOSE_SECONDS = 0.8;

/** How open the parted water is (0 closed .. 1 fully open) at `time`, for an opening from `from` to `until`. */
export function partStrength(time: number, from: number, until: number): number {
  if (time < from || time >= until) return 0;
  const ease = (k: number) => k * k * (3 - 2 * k);
  const open = ease(Math.min(1, (time - from) / PART_OPEN_SECONDS));
  const close = ease(Math.min(1, (until - time) / PART_CLOSE_SECONDS));
  return Math.min(open, close);
}

const SKY_RADIUS = 420;

/** Unit vector toward a direction given as compass angle around Y (0 = -Z) and height above the horizon. */
export function directionFrom(azimuth: number, elevation: number): THREE.Vector3 {
  return new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    -Math.cos(azimuth) * Math.cos(elevation),
  ).normalize();
}

const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise3(p); p *= 2.02; a *= 0.5; }
  return v;
}
`;

// ------------------------------------------------------------------------------------------ lights

export function buildLights(scene: THREE.Scene, light: LightDef, extent: number): THREE.DirectionalLight {
  scene.add(new THREE.HemisphereLight(light.sky, light.ground, light.ambient));
  const sun = new THREE.DirectionalLight(light.sun, light.sunIntensity);
  sun.position.copy(directionFrom(light.sunAzimuth, light.sunElevation).multiplyScalar(45));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = extent / 2 + 5;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 120 });
  scene.add(sun);
  return sun;
}

// --------------------------------------------------------------------------------------------- sky

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform sampler2D uSky;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
  gl_FragColor = vec4(texture2D(uSky, uv).rgb, 1.0);
  #include <colorspace_fragment>
}
`;

/**
 * Paints the sky (gradient + nebulae) once into an equirectangular texture. Doing the noise here, at
 * load time, instead of per pixel per frame keeps space skies cheap on tablets.
 */
function bakeSkyTexture(top: THREE.Color, horizon: THREE.Color, nebula: THREE.Color[], strength: number): THREE.DataTexture {
  const W = 512, H = 256;
  const data = new Uint8Array(W * H * 4);
  const col = new THREE.Color();
  const smoothstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    const dy = Math.sin(lat), r = Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      const dx = Math.cos(lon) * r, dz = Math.sin(lon) * r;
      col.copy(horizon).lerp(top, smoothstep(-0.05, 0.55, dy));
      if (nebula.length) {
        const px = dx * 2.2, py = dy * 2.2, pz = dz * 2.2;
        const n1 = fbm3(px, py, pz);
        const n2 = fbm3(px * 1.7 + 11, py * 1.7 + 11, pz * 1.7 + 11);
        const band = smoothstep(0.42, 0.78, n1);
        col.add(nebula[0]!.clone().multiplyScalar(band * strength * 0.9));
        if (nebula[1]) col.add(nebula[1].clone().multiplyScalar(smoothstep(0.5, 0.85, n2) * band * strength * 1.1));
        if (nebula[2]) {
          const n3 = fbm3(px * 0.8 - 5, py * 0.8 - 5, pz * 0.8 - 5);
          col.add(nebula[2].clone().multiplyScalar(smoothstep(0.55, 0.9, n3) * strength * 0.7));
        }
        // A faint glowing lane across the sky, like a galaxy seen from inside.
        const lane = Math.exp(-Math.pow((dy - 0.25 * Math.sin(dx * 2)) * 4, 2));
        col.add(nebula[0]!.clone().multiplyScalar(lane * smoothstep(0.35, 0.75, n2) * strength * 0.5));
      }
      const k = (j * W + i) * 4;
      const srgb = col.clone().convertLinearToSRGB();
      data[k] = Math.min(255, srgb.r * 255);
      data[k + 1] = Math.min(255, srgb.g * 255);
      data[k + 2] = Math.min(255, srgb.b * 255);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const STAR_VERTEX = /* glsl */ `
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
varying float vTwinkle;
varying float vSeed;
void main() {
  vSeed = aSeed;
  vTwinkle = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 60.0);
  gl_PointSize = aSize * uPixelRatio * (0.7 + 0.3 * vTwinkle);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STAR_FRAGMENT = /* glsl */ `
varying float vTwinkle;
varying float vSeed;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float core = smoothstep(0.5, 0.0, d);
  float cross = max(smoothstep(0.08, 0.0, abs(c.x)), smoothstep(0.08, 0.0, abs(c.y))) * smoothstep(0.5, 0.1, d);
  vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), fract(vSeed * 7.3));
  float a = (core * core + cross * 0.35) * vTwinkle;
  if (a < 0.01) discard;
  gl_FragColor = vec4(tint * a * 1.6, a);
  #include <colorspace_fragment>
}
`;

const PLANET_VERTEX = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vView;
void main() {
  vLocal = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vView = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PLANET_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uSunDir;
uniform float uSeed;
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vView;
${NOISE_GLSL}
void main() {
  vec3 p = normalize(vLocal);
  float warp = fbm3(p * 3.0 + uSeed) * 2.0;
  float bands = sin(p.y * 14.0 + warp * 2.5 + uSeed);
  vec3 light = uColor * 1.25;
  vec3 dark = uColor * 0.45;
  vec3 col = mix(dark, light, 0.5 + 0.5 * bands);
  col = mix(col, vec3(1.0), smoothstep(0.75, 0.95, fbm3(p * 8.0 + uSeed * 3.0)) * 0.25);
  float lit = clamp(dot(normalize(vNormalW), uSunDir) * 0.9 + 0.25, 0.08, 1.0);
  float rim = pow(1.0 - max(dot(normalize(vNormalW), vView), 0.0), 3.0);
  gl_FragColor = vec4(col * lit + uColor * rim * 0.9, 1.0);
  #include <colorspace_fragment>
}
`;

const RING_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uInner;
uniform float uOuter;
varying vec2 vUv2;
void main() {
  float r = (length(vUv2) - uInner) / (uOuter - uInner);
  float bands = 0.55 + 0.45 * sin(r * 60.0) * sin(r * 17.0 + 1.0);
  float edge = smoothstep(0.0, 0.08, r) * smoothstep(1.0, 0.85, r);
  float gap = 1.0 - 0.8 * exp(-pow((r - 0.62) * 30.0, 2.0));
  float a = edge * gap * bands * 0.85;
  gl_FragColor = vec4(uColor * (0.6 + 0.6 * bands), a);
  #include <colorspace_fragment>
}
`;

const RING_VERTEX = /* glsl */ `
varying vec2 vUv2;
void main() {
  vUv2 = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

let glowTexture: THREE.Texture | null = null;
function softGlowTexture(): THREE.Texture {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

/**
 * Builds the sky. 'plain' is just a background color; 'space' is a dome that follows the camera with a
 * gradient, nebulae, twinkling stars and planets (some with rings).
 */
export function buildSky(scene: THREE.Scene, sky: SkyDef, sunDir: THREE.Vector3, pixelRatio: number): Living | null {
  const fogColor = sky.horizon ?? sky.color;
  if (sky.fog) scene.fog = new THREE.Fog(fogColor, sky.fog.near, sky.fog.far);
  if (sky.style === 'plain' && !sky.horizon) {
    scene.background = new THREE.Color(sky.color);
    return null;
  }
  scene.background = new THREE.Color(fogColor);

  const dome = new THREE.Group();
  dome.renderOrder = -10;
  const timed: THREE.ShaderMaterial[] = [];

  const nebula = sky.style === 'space' ? (sky.nebula?.colors ?? []) : [];
  const nebulaColors = [0, 1, 2].map((i) => new THREE.Color(nebula[i] ?? '#000000'));
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: {
      uSky: { value: bakeSkyTexture(new THREE.Color(sky.color), new THREE.Color(fogColor), nebulaColors.slice(0, nebula.length), sky.nebula?.strength ?? 0) },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  dome.add(new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), skyMat));

  if (sky.style === 'space' && sky.stars > 0) {
    const n = sky.stars;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    const size = new Float32Array(n);
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      // Uniform on the sphere, a bit denser above the horizon.
      const y = Math.pow(rnd(), 0.8) * 1.1 - 0.1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      pos.set([Math.cos(a) * r * (SKY_RADIUS - 10), y * (SKY_RADIUS - 10), Math.sin(a) * r * (SKY_RADIUS - 10)], i * 3);
      seed[i] = rnd();
      const big = rnd();
      size[i] = big > 0.985 ? 9 : big > 0.9 ? 5 : 2.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    timed.push(starMat);
    const stars = new THREE.Points(geo, starMat);
    stars.frustumCulled = false;
    dome.add(stars);
  }

  if (sky.style === 'space') {
    sky.planets.forEach((pl, i) => {
      const dist = SKY_RADIUS * 0.8 - i * 8;
      const radius = Math.tan(pl.size / 2) * dist;
      const holder = new THREE.Group();
      holder.position.copy(directionFrom(pl.azimuth, pl.elevation).multiplyScalar(dist));
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 48, 32),
        new THREE.ShaderMaterial({
          vertexShader: PLANET_VERTEX,
          fragmentShader: PLANET_FRAGMENT,
          uniforms: { uColor: { value: new THREE.Color(pl.color) }, uSunDir: { value: sunDir.clone() }, uSeed: { value: i * 3.7 + 1 } },
          depthWrite: false,
          fog: false,
        }),
      );
      body.rotation.z = 0.3 - i * 0.25;
      holder.add(body);
      if (pl.rings) {
        const inner = radius * 1.35, outer = radius * 2.3;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(inner, outer, 96, 1),
          new THREE.ShaderMaterial({
            vertexShader: RING_VERTEX,
            fragmentShader: RING_FRAGMENT,
            uniforms: { uColor: { value: new THREE.Color(pl.rings) }, uInner: { value: inner }, uOuter: { value: outer } },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
          }),
        );
        ring.rotation.set(-Math.PI / 2 + 0.45, 0.25 * (i % 2 ? -1 : 1), 0.2);
        holder.add(ring);
      }
      if (pl.glow) {
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: softGlowTexture(), color: pl.color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
        );
        halo.scale.setScalar(radius * 3.4);
        holder.add(halo);
      }
      holder.lookAt(0, 0, 0);
      dome.add(holder);
    });
  }

  dome.traverse((o) => {
    o.frustumCulled = false;
    o.renderOrder = -10;
  });
  scene.add(dome);
  return {
    update(time, cam) {
      dome.position.copy(cam);
      for (const m of timed) m.uniforms.uTime!.value = time;
    },
  };
}

// ------------------------------------------------------------------------------------------- water

const WATER_VERTEX = /* glsl */ `
#include <fog_pars_vertex>
uniform float uTime;
uniform float uHeight;
uniform float uSpeed;
uniform float uDisplace;
uniform vec4 uPart; // x, z, radius, strength: a crater pushed into the water
varying vec3 vWorld;
varying float vCrest;
varying float vRim;
varying float vHollow;

// Sum of directional waves; returns height, writes the slope.
float waves(vec2 p, float t, out vec2 slope) {
  vec4 dirsX = vec4(0.8, -0.45, 0.25, -0.9);
  vec4 dirsZ = vec4(0.6, 0.9, -0.95, -0.2);
  vec4 freq = vec4(0.28, 0.42, 0.7, 1.1);
  vec4 amp = vec4(1.0, 0.6, 0.35, 0.2);
  vec4 spd = vec4(1.0, 1.3, 1.7, 2.1);
  float h = 0.0;
  slope = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 d = normalize(vec2(dirsX[i], dirsZ[i]));
    float ph = dot(d, p) * freq[i] + t * spd[i];
    h += sin(ph) * amp[i];
    slope += d * cos(ph) * amp[i] * freq[i];
  }
  return h / 2.15;
}

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec2 slope;
  float h = waves(world.xz, uTime * uSpeed, slope);
  // Parted water: a calm bowl inside the radius and a raised wall of water around it.
  float r = max(uPart.z, 0.001);
  float dist = length(world.xz - uPart.xy);
  float part = uPart.w * uDisplace;
  float hollow = (1.0 - smoothstep(r * 0.55, r, dist)) * part;
  float rim = exp(-pow((dist - r) / (0.15 * r + 0.4), 2.0)) * part;
  h *= 1.0 - hollow;
  vCrest = h;
  vRim = rim;
  vHollow = hollow;
  world.y += h * uHeight * uDisplace + rim * (0.6 + 0.12 * r) - hollow * (1.2 + 0.25 * r);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const WATER_FRAGMENT = /* glsl */ `
#include <fog_pars_fragment>
uniform float uTime;
uniform float uHeight;
uniform float uSpeed;
uniform float uOpacity;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform sampler2D uRipples;
varying vec3 vWorld;
varying float vCrest;
varying float vRim;
varying float vHollow;

vec3 waterNormal(vec2 p, float t) {
  // Small ripples on top of the big swell: two layers of a baked ripple map scrolling apart.
  vec2 a = texture2D(uRipples, p * 0.045 + vec2(t * 0.012, t * 0.007)).rg * 2.0 - 1.0;
  vec2 b = texture2D(uRipples, p * 0.11 - vec2(t * 0.01, -t * 0.016)).rg * 2.0 - 1.0;
  vec2 g = a + b * 0.6;
  return normalize(vec3(g.x * 0.55, 1.0, g.y * 0.55));
}

void main() {
  float t = uTime * uSpeed;
  vec3 n = waterNormal(vWorld.xz, t);
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 col = mix(uDeep, uShallow, 0.35 + 0.35 * vCrest);
  col = mix(col, uSky, clamp(fres, 0.0, 0.55));
  vec3 hv = normalize(uSunDir + v);
  float spec = pow(max(dot(n, hv), 0.0), 180.0);
  vec4 detail = texture2D(uRipples, vWorld.xz * 0.06 + vec2(t * 0.004, -t * 0.006));
  float sparkle = texture2D(uRipples, vWorld.xz * 0.35 + vec2(-t * 0.05, t * 0.03)).a;
  float glint = step(0.93, sparkle) * pow(max(dot(n, hv), 0.0), 20.0);
  col += uSunColor * (spec * 2.2 + glint * 1.5);
  float foam = smoothstep(0.72, 0.98, vCrest * 0.55 + detail.b * 0.75) * step(0.001, uHeight);
  foam *= 0.6 + 0.4 * sparkle;
  // Streaky foam on the wall of parted water; the bowl inside turns deep and calm.
  foam = max(foam, smoothstep(0.35, 1.0, vRim) * smoothstep(0.25, 0.75, detail.b + sparkle * 0.35) * 0.8);
  col = mix(col, uShallow * 1.25, smoothstep(0.1, 0.8, vRim) * 0.5);
  col = mix(col, uDeep * 0.7, vHollow * 0.6);
  col = mix(col, uFoam, foam * 0.7);
  float alpha = mix(uOpacity, 1.0, clamp(fres + foam * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

let rippleTexture: THREE.DataTexture | null = null;
/**
 * Seamless ripple map baked once: R,G = slope of a fractal height field (the ripples), B = the height
 * itself (drives foam), A = fine noise (drives sparkles).
 */
function ripples(): THREE.DataTexture {
  if (rippleTexture) return rippleTexture;
  const N = 256;
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = tileFbm2(x / N, y / N, 8, 4, 1);
  const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)]!;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      const sx = (at(x - 1, y) - at(x + 1, y)) * 12;
      const sy = (at(x, y - 1) - at(x, y + 1)) * 12;
      data[k] = Math.max(0, Math.min(255, (sx * 0.5 + 0.5) * 255));
      data[k + 1] = Math.max(0, Math.min(255, (sy * 0.5 + 0.5) * 255));
      data[k + 2] = Math.min(255, at(x, y) * 255);
      data[k + 3] = Math.min(255, tileFbm2(x / N, y / N, 32, 2, 7) * 1.33 * 255);
    }
  }
  rippleTexture = new THREE.DataTexture(data, N, N);
  rippleTexture.wrapS = rippleTexture.wrapT = THREE.RepeatWrapping;
  rippleTexture.magFilter = THREE.LinearFilter;
  rippleTexture.minFilter = THREE.LinearMipmapLinearFilter;
  rippleTexture.generateMipmaps = true;
  rippleTexture.needsUpdate = true;
  return rippleTexture;
}

/**
 * Living water surface for a zone with look.style 'water': swell, ripples, foam on crests, sun glints
 * and sky reflections. Visual only — the zone's sensor volume is untouched.
 */
export function buildWater(
  scene: THREE.Scene,
  def: ZoneDefinition,
  at: [number, number, number],
  size: [number, number, number],
  skyColor: THREE.Color,
  sunDir: THREE.Vector3,
  sunColor: THREE.Color,
): Water {
  const look = def.look;
  const shallow = new THREE.Color(look.color);
  const deep = look.deepColor ? new THREE.Color(look.deepColor) : shallow.clone().multiplyScalar(0.3);
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uHeight: { value: look.waveHeight },
      uSpeed: { value: look.waveSpeed },
      uDisplace: { value: 1 },
      uOpacity: { value: look.opacity },
      uShallow: { value: shallow },
      uDeep: { value: deep },
      uFoam: { value: new THREE.Color(look.foamColor) },
      uSky: { value: skyColor },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: sunColor },
      uRipples: { value: null },
      uPart: { value: new THREE.Vector4(0, 0, 1, 0) },
    },
  ]);
  const makeMat = (displace: number, minOpacity: number) => {
    const u = THREE.UniformsUtils.clone(uniforms);
    u.uDisplace!.value = displace;
    u.uOpacity!.value = Math.max(look.opacity, minOpacity);
    u.uRipples!.value = ripples();
    return new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      uniforms: u,
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
    });
  };
  const [x, y, z] = at;
  const [w, h, d] = size;
  const top = y + h / 2;
  const mats: THREE.ShaderMaterial[] = [];

  const segX = Math.min(256, Math.ceil(w * 2)), segZ = Math.min(256, Math.ceil(d * 2));
  const surfaceGeo = new THREE.PlaneGeometry(w, d, segX, segZ);
  surfaceGeo.rotateX(-Math.PI / 2);
  const surfaceMat = makeMat(1, 0);
  mats.push(surfaceMat);
  const surface = new THREE.Mesh(surfaceGeo, surfaceMat);
  surface.position.set(x, top, z);
  surface.renderOrder = 1;
  scene.add(surface);

  if (look.toHorizon) {
    // Flat skirt around the playable water out to the horizon (ripples only, no swell).
    const R = SKY_RADIUS * 0.95;
    const shape = new THREE.Shape();
    shape.moveTo(-R, -R).lineTo(R, -R).lineTo(R, R).lineTo(-R, R).lineTo(-R, -R);
    const hole = new THREE.Path();
    hole.moveTo(-w / 2, -d / 2).lineTo(-w / 2, d / 2).lineTo(w / 2, d / 2).lineTo(w / 2, -d / 2).lineTo(-w / 2, -d / 2);
    shape.holes.push(hole);
    const skirtGeo = new THREE.ShapeGeometry(shape);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = makeMat(0, 0.9);
    mats.push(skirtMat);
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.set(x, top, z);
    skirt.renderOrder = 1;
    scene.add(skirt);
  }

  const opening = { x: 0, z: 0, radius: 1, from: 0, until: 0 };
  return {
    update(time) {
      const strength = partStrength(time, opening.from, opening.until);
      for (const m of mats) {
        m.uniforms.uTime!.value = time;
        (m.uniforms.uPart!.value as THREE.Vector4).set(opening.x, opening.z, opening.radius, strength);
      }
    },
    part(x, z, radius, from, until) {
      Object.assign(opening, { x, z, radius, from, until });
    },
  };
}

// ------------------------------------------------------------------------------------------- motes

const MOTE_VERTEX = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform vec2 uBand;
varying float vAlpha;
void main() {
  vec3 p = position;
  float t = uTime * (0.2 + aSeed * 0.3);
  p.x += sin(t + aSeed * 40.0) * 1.2;
  p.z += cos(t * 0.8 + aSeed * 17.0) * 1.2;
  float span = uBand.y - uBand.x;
  p.y = uBand.x + mod(p.y - uBand.x + uTime * (0.15 + aSeed * 0.25), span);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float edge = smoothstep(0.0, 0.15, (p.y - uBand.x) / span) * smoothstep(1.0, 0.8, (p.y - uBand.x) / span);
  vAlpha = edge * (0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 30.0));
  gl_PointSize = uSize * uPixelRatio * 260.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const MOTE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor * 1.8 * a, a);
  #include <colorspace_fragment>
}
`;

/** Glowing specks drifting up and around over the playable area. */
export function buildMotes(scene: THREE.Scene, def: MotesDef, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, pixelRatio: number): Living {
  const n = def.count;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  let s = 987;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const [lo, hi] = def.height;
  for (let i = 0; i < n; i++) {
    pos.set([bounds.minX + rnd() * (bounds.maxX - bounds.minX), lo + rnd() * (hi - lo), bounds.minZ + rnd() * (bounds.maxZ - bounds.minZ)], i * 3);
    seed[i] = rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: MOTE_VERTEX,
    fragmentShader: MOTE_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: def.size },
      uPixelRatio: { value: pixelRatio },
      uBand: { value: new THREE.Vector2(lo, Math.max(hi, lo + 0.1)) },
      uColor: { value: new THREE.Color(def.color) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  return {
    update(time) {
      mat.uniforms.uTime!.value = time;
    },
  };
}

// -------------------------------------------------------------------------------------------- life

type LifeDef = SceneDefinition['life'][number];
export interface Area {
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Height of the surface they jump from. */
  y: number;
}

/**
 * Fish that leap out of the water now and then, with a splash ring where they leave and land.
 * They avoid jumping through anything listed in `obstacles` (horizontal boxes).
 */
export function buildJumpingFish(scene: THREE.Scene, def: LifeDef, areas: Area[], obstacles: Area[]): Living {
  const L = def.size;
  const bodyMat = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.2 });
  const finMat = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.8, roughness: 0.4 });
  const bodyGeo = new THREE.SphereGeometry(0.5, 16, 10);
  bodyGeo.scale(L * 0.34, L * 0.38, L);
  const tailGeo = new THREE.ConeGeometry(L * 0.22, L * 0.35, 4);
  tailGeo.rotateX(-Math.PI / 2);
  tailGeo.scale(0.25, 1, 1);
  const ringGeo = new THREE.RingGeometry(0.8, 1, 32);
  ringGeo.rotateX(-Math.PI / 2);

  let seed = 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blocked = (x: number, z: number) => obstacles.some((o) => x > o.minX - 1 && x < o.maxX + 1 && z > o.minZ - 1 && z < o.maxZ + 1);

  interface Splash { mesh: THREE.Mesh; age: number }
  const splashes: Splash[] = [];
  const splash = (x: number, y: number, z: number) => {
    let s = splashes.find((sp) => sp.age >= 0.7);
    if (!s) {
      s = { mesh: new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#e8f6ff', transparent: true, depthWrite: false })), age: 0 };
      scene.add(s.mesh);
      splashes.push(s);
    }
    s.age = 0;
    s.mesh.visible = true;
    s.mesh.position.set(x, y + 0.03, z);
  };

  interface Fish { obj: THREE.Group; wait: number; t: number; dur: number; from: THREE.Vector3; dir: THREE.Vector2; dist: number; height: number }
  const fish: Fish[] = [];
  for (let i = 0; i < def.count; i++) {
    const obj = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const tail = new THREE.Mesh(tailGeo, finMat);
    tail.position.z = -L * 0.6;
    obj.add(body, tail);
    obj.rotation.order = 'YXZ';
    obj.visible = false;
    scene.add(obj);
    fish.push({ obj, wait: rnd() * def.every * 2, t: 0, dur: 1, from: new THREE.Vector3(), dir: new THREE.Vector2(), dist: 0, height: 0 });
  }

  let last = 0;
  return {
    update(time) {
      const dt = Math.min(0.1, Math.max(0, time - last));
      last = time;
      if (!areas.length) return;
      for (const f of fish) {
        if (!f.obj.visible) {
          f.wait -= dt;
          if (f.wait > 0) continue;
          const a = areas[Math.floor(rnd() * areas.length)]!;
          let x = 0, z = 0, ok = false;
          for (let tries = 0; tries < 8 && !ok; tries++) {
            x = a.minX + rnd() * (a.maxX - a.minX);
            z = a.minZ + rnd() * (a.maxZ - a.minZ);
            ok = !blocked(x, z);
          }
          if (!ok) { f.wait = 1; continue; }
          const ang = rnd() * Math.PI * 2;
          f.dir.set(Math.sin(ang), Math.cos(ang));
          f.dist = L * (2.5 + rnd() * 2.5);
          if (blocked(x + f.dir.x * f.dist, z + f.dir.y * f.dist)) { f.wait = 0.5; continue; }
          f.height = L * (1.6 + rnd() * 1.8);
          f.dur = 0.7 + Math.sqrt(f.height) * 0.45;
          f.from.set(x, a.y, z);
          f.t = 0;
          f.obj.visible = true;
          splash(x, a.y, z);
        }
        f.t += dt / f.dur;
        if (f.t >= 1) {
          f.obj.visible = false;
          f.wait = def.every * (0.5 + rnd());
          splash(f.from.x + f.dir.x * f.dist, f.from.y, f.from.z + f.dir.y * f.dist);
          continue;
        }
        const u = f.t;
        f.obj.position.set(f.from.x + f.dir.x * f.dist * u, f.from.y - L * 0.3 + 4 * f.height * u * (1 - u), f.from.z + f.dir.y * f.dist * u);
        f.obj.rotation.y = Math.atan2(f.dir.x, f.dir.y);
        f.obj.rotation.x = -Math.atan((4 * f.height * (1 - 2 * u)) / f.dist);
        f.obj.rotation.z = Math.sin(time * 18) * 0.15;
      }
      for (const s of splashes) {
        if (s.age >= 0.7) { s.mesh.visible = false; continue; }
        s.age += dt;
        const k = s.age / 0.7;
        s.mesh.scale.setScalar(L * (0.6 + k * 2.2));
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
      }
    },
  };
}
