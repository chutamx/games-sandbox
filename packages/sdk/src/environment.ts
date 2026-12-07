import * as THREE from 'three';
import type { SceneDefinition, ZoneDefinition } from '@games-sandbox/blueprint';

type SkyDef = SceneDefinition['sky'];
type LightDef = SceneDefinition['light'];
type MotesDef = NonNullable<SceneDefinition['effects']['motes']>;

/** Something in the scenery that moves with time. */
export interface Living {
  update(time: number, cameraPosition: THREE.Vector3): void;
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
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uNebula[3];
uniform int uNebulaCount;
uniform float uNebulaStrength;
uniform float uTime;
varying vec3 vDir;
${NOISE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(uHorizon, uTop, smoothstep(-0.05, 0.55, d.y));
  if (uNebulaCount > 0) {
    vec3 p = d * 2.2 + vec3(uTime * 0.004, 0.0, 0.0);
    float n1 = fbm3(p);
    float n2 = fbm3(p * 1.7 + 11.0);
    float n3 = fbm3(p * 0.8 - 5.0);
    float band = smoothstep(0.42, 0.78, n1);
    col += uNebula[0] * band * uNebulaStrength * 0.9;
    if (uNebulaCount > 1) col += uNebula[1] * smoothstep(0.5, 0.85, n2) * band * uNebulaStrength * 1.1;
    if (uNebulaCount > 2) col += uNebula[2] * smoothstep(0.55, 0.9, n3) * uNebulaStrength * 0.7;
    // A faint glowing lane across the sky, like a galaxy seen from inside.
    float lane = exp(-pow((d.y - 0.25 * sin(d.x * 2.0)) * 4.0, 2.0));
    col += uNebula[0] * lane * smoothstep(0.35, 0.75, n2) * uNebulaStrength * 0.5;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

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
      uTop: { value: new THREE.Color(sky.color) },
      uHorizon: { value: new THREE.Color(fogColor) },
      uNebula: { value: nebulaColors },
      uNebulaCount: { value: nebula.length },
      uNebulaStrength: { value: sky.nebula?.strength ?? 0 },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  timed.push(skyMat);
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
varying vec3 vWorld;
varying float vCrest;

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
  vCrest = h;
  world.y += h * uHeight * uDisplace;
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
varying vec3 vWorld;
varying float vCrest;
${NOISE_GLSL}

vec3 waterNormal(vec2 p, float t) {
  // Small ripples on top of the big swell, from two scrolling noise layers.
  float e = 0.15;
  vec3 q1 = vec3(p * 0.5 + vec2(t * 0.25, t * 0.15), t * 0.12);
  vec3 q2 = vec3(p * 1.4 - vec2(t * 0.2, -t * 0.3), t * 0.25);
  float h0 = noise3(q1) + 0.5 * noise3(q2);
  float hx = noise3(q1 + vec3(e, 0, 0)) + 0.5 * noise3(q2 + vec3(e * 2.3, 0, 0));
  float hz = noise3(q1 + vec3(0, e, 0)) + 0.5 * noise3(q2 + vec3(0, e * 2.3, 0));
  return normalize(vec3((h0 - hx) * 1.1, 1.0, (h0 - hz) * 1.1));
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
  float glint = step(0.985, noise3(vec3(vWorld.xz * 3.0, t * 2.0))) * pow(max(dot(n, hv), 0.0), 20.0);
  col += uSunColor * (spec * 2.2 + glint * 1.5);
  float foamNoise = fbm3(vec3(vWorld.xz * 1.3, t * 0.4));
  float foam = smoothstep(0.72, 0.98, vCrest * 0.55 + foamNoise * 0.75) * step(0.001, uHeight);
  foam *= 0.6 + 0.4 * noise3(vec3(vWorld.xz * 6.0, t));
  col = mix(col, uFoam, foam * 0.7);
  float alpha = mix(uOpacity, 1.0, clamp(fres + foam * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}
`;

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
): Living {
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
    },
  ]);
  const makeMat = (displace: number, minOpacity: number) => {
    const u = THREE.UniformsUtils.clone(uniforms);
    u.uDisplace!.value = displace;
    u.uOpacity!.value = Math.max(look.opacity, minOpacity);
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

  return {
    update(time) {
      for (const m of mats) m.uniforms.uTime!.value = time;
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
