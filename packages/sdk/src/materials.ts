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

/** Builds materials for blueprint finishes and animates the ones that need time. */
export class MaterialLibrary {
  private animated: THREE.ShaderMaterial[] = [];

  /**
   * @param metersPerUnit for models: how many meters one model unit is, so the galaxy pattern keeps
   * the same density whatever the model's native scale.
   */
  create(shape: ShapeDef, metersPerUnit = 1): THREE.Material {
    switch (shape.finish) {
      case 'glow':
        return new THREE.MeshStandardMaterial({ color: shape.color, emissive: shape.color, emissiveIntensity: 1.1, roughness: 0.4 });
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
      case 'matte':
      default:
        return new THREE.MeshStandardMaterial({ color: shape.color, roughness: 0.8, flatShading: shape.primitive === 'cone' });
    }
  }

  update(time: number): void {
    for (const m of this.animated) m.uniforms.uTime!.value = time;
  }
}
