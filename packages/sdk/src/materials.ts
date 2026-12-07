import * as THREE from 'three';
import type { EntityDefinition } from '@games-sandbox/blueprint';

type ShapeDef = EntityDefinition['shape'];

const GALAXY_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform float uScale;
varying vec3 vPos;
varying vec3 vNormalW;
varying vec3 vViewDir;
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  // Pattern lives in the bind pose (it sticks to the body while animating), measured in meters.
  vPos = position * uScale;
  vec4 world = modelMatrix * vec4(transformed, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * objectNormal);
  vViewDir = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const GALAXY_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uNebula;
uniform vec3 uNebula2;
uniform vec3 uRim;
varying vec3 vPos;
varying vec3 vNormalW;
varying vec3 vViewDir;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
float stars(vec3 p, float density, float size) {
  vec3 cell = floor(p);
  float h = hash(cell);
  vec3 offset = vec3(hash(cell + 1.3), hash(cell + 2.7), hash(cell + 4.1)) - 0.5;
  float d = length(fract(p) - 0.5 - offset * 0.6);
  float twinkle = 0.55 + 0.45 * sin(uTime * 3.0 + h * 40.0);
  return step(1.0 - density, h) * smoothstep(size, 0.0, d) * twinkle;
}
void main() {
  vec3 p = vPos * 1.6 + vec3(0.0, uTime * 0.05, uTime * 0.02);
  vec3 col = uNebula * 0.22;
  col = mix(col, uNebula * 1.35, smoothstep(0.32, 0.72, fbm(p * 1.4)));
  col = mix(col, uNebula2, smoothstep(0.5, 0.85, fbm(p * 2.2 + 7.0)) * 0.9);
  col += vec3(1.0) * stars(vPos * 12.0, 0.2, 0.16) * 1.3;
  col += vec3(0.85, 0.92, 1.0) * stars(vPos * 5.0 + 3.0, 0.08, 0.2) * 1.8;
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(vViewDir);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.4);
  float light = 0.75 + 0.25 * max(dot(n, normalize(vec3(0.4, 1.0, 0.3))), 0.0);
  gl_FragColor = vec4(col * light + uRim * rim, 1.0);
  #include <colorspace_fragment>
}
`;

/** Meters covered by one repeat of the metal texture (2 × 2 deck plates of 1 m). */
export const METAL_TILE_METERS = 2;

let metalMaps: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

/**
 * Paints sci-fi deck plates once: seams, rivets, one tread plate, scuffs and grime. `map` is tinted by
 * the shape color; `bump` gives the seams and rivets depth.
 */
function metalTextures() {
  if (metalMaps) return metalMaps;
  const S = 512, P = S / 2;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return [c, c.getContext('2d')!] as const;
  };
  const [cMap, g] = make();
  const [cBump, b] = make();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  g.fillStyle = '#c4c8d0';
  g.fillRect(0, 0, S, S);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, S, S);
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 2; px++) {
      const x0 = px * P, y0 = py * P;
      const shade = 190 + Math.floor(rnd() * 30);
      g.fillStyle = `rgb(${shade},${shade + 2},${shade + 8})`;
      g.fillRect(x0 + 4, y0 + 4, P - 8, P - 8);
      if (px === 1 && py === 0) {
        // Tread plate: little raised diamonds.
        for (let y = y0 + 18; y < y0 + P - 12; y += 22) {
          for (let x = x0 + 18 + ((y / 22) % 2) * 11; x < x0 + P - 12; x += 22) {
            g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
            g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-7, -2, 14, 4);
            g.restore();
            b.save(); b.translate(x, y); b.rotate(Math.PI / 4);
            b.fillStyle = '#c0c0c0'; b.fillRect(-7, -2, 14, 4);
            b.restore();
          }
        }
      }
      // Seams: dark groove with a light lip.
      g.strokeStyle = 'rgba(40,44,52,0.9)'; g.lineWidth = 4; g.strokeRect(x0 + 2, y0 + 2, P - 4, P - 4);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.strokeRect(x0 + 6, y0 + 6, P - 12, P - 12);
      b.strokeStyle = '#202020'; b.lineWidth = 6; b.strokeRect(x0 + 2, y0 + 2, P - 4, P - 4);
      // Rivets.
      for (const [rx, ry] of [[16, 16], [P - 16, 16], [16, P - 16], [P - 16, P - 16], [P / 2, 16], [P / 2, P - 16]] as const) {
        const grad = g.createRadialGradient(x0 + rx - 2, y0 + ry - 2, 1, x0 + rx, y0 + ry, 6);
        grad.addColorStop(0, 'rgba(255,255,255,0.9)'); grad.addColorStop(1, 'rgba(60,64,72,0.9)');
        g.fillStyle = grad; g.beginPath(); g.arc(x0 + rx, y0 + ry, 5, 0, Math.PI * 2); g.fill();
        b.fillStyle = '#f0f0f0'; b.beginPath(); b.arc(x0 + rx, y0 + ry, 5, 0, Math.PI * 2); b.fill();
      }
    }
  }
  // Scuffs and grime.
  for (let i = 0; i < 140; i++) {
    const x = rnd() * S, y = rnd() * S, len = 6 + rnd() * 30, a = rnd() * Math.PI;
    g.strokeStyle = `rgba(255,255,255,${0.08 + rnd() * 0.12})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
  for (let i = 0; i < 18; i++) {
    const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 70;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(30,30,40,0.18)'); grad.addColorStop(1, 'rgba(30,30,40,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(cBump);
  for (const t of [map, bump]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  metalMaps = { map, bump };
  return metalMaps;
}

/** Builds materials for blueprint finishes and animates the ones that need time. */
export class MaterialLibrary {
  private animated: THREE.ShaderMaterial[] = [];
  private glows = new Map<string, THREE.Material>();

  /**
   * @param metersPerUnit for models: how many meters one model unit is, so the galaxy pattern keeps
   * the same density whatever the model's native scale.
   */
  create(shape: ShapeDef, metersPerUnit = 1): THREE.Material {
    switch (shape.finish) {
      case 'glow':
        return this.glow(shape.color);
      case 'galaxy': {
        const mat = new THREE.ShaderMaterial({
          vertexShader: GALAXY_VERTEX,
          fragmentShader: GALAXY_FRAGMENT,
          uniforms: {
            uTime: { value: 0 },
            uScale: { value: metersPerUnit },
            uNebula: { value: new THREE.Color(shape.color) },
            uNebula2: { value: new THREE.Color('#2ad4ff') },
            uRim: { value: new THREE.Color('#c9a6ff') },
          },
        });
        this.animated.push(mat);
        return mat;
      }
      case 'metal': {
        const { map, bump } = metalTextures();
        return new THREE.MeshStandardMaterial({ color: shape.color, map, bumpMap: bump, bumpScale: 1.5, metalness: 0.35, roughness: 0.5 });
      }
      case 'matte':
      default:
        return new THREE.MeshStandardMaterial({ color: shape.color, roughness: 0.8, flatShading: shape.primitive === 'cone' });
    }
  }

  /** Self-lit material (neon, lamps, screens); shared per color. */
  glow(color: string): THREE.Material {
    let m = this.glows.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.1, roughness: 0.4 });
      this.glows.set(color, m);
    }
    return m;
  }

  update(time: number): void {
    for (const m of this.animated) m.uniforms.uTime!.value = time;
  }
}
