import * as THREE from 'three';

export interface PositionLike {
  x: number;
  y: number;
  z: number;
}

export interface Fx {
  /** Burst of particles at a point. */
  burst(at: PositionLike, color?: string, count?: number): void;
  /** Shake the camera. */
  shake(intensity?: number, seconds?: number): void;
  /** Glowing ring flat on the ground that grows from the point out to `radius` meters and fades. */
  ring(at: PositionLike, color?: string, radius?: number, seconds?: number): void;
}

interface Ring {
  mesh: THREE.Mesh;
  radius: number;
  age: number;
  life: number;
}

/** Ring scale (meters) and opacity at `age` for a ring of `radius` living `life` seconds. */
export function ringAt(age: number, life: number, radius: number): { scale: number; opacity: number } {
  const k = Math.min(1, Math.max(0, age / life));
  const grow = 1 - (1 - k) * (1 - k) * (1 - k);
  return { scale: Math.max(0.01, radius * grow), opacity: 1 - k * k };
}

interface Burst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  life: number;
}

export class FxSystem implements Fx {
  private bursts: Burst[] = [];
  private rings: Ring[] = [];
  private ringGeometry: THREE.RingGeometry | null = null;
  private shakeTime = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;
  readonly shakeOffset = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {}

  burst(at: PositionLike, color = '#ffffff', count = 24): void {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions.set([at.x, at.y, at.z], i * 3);
      const theta = Math.random() * Math.PI * 2;
      const up = 2 + Math.random() * 4;
      const out = 1.5 + Math.random() * 3;
      velocities.set([Math.cos(theta) * out, up, Math.sin(theta) * out], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.25, transparent: true, depthWrite: false });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.bursts.push({ points, velocities, age: 0, life: 0.8 });
  }

  ring(at: PositionLike, color = '#ffffff', radius = 4, seconds = 0.6): void {
    this.ringGeometry ??= new THREE.RingGeometry(0.82, 1, 64).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(this.ringGeometry, mat);
    mesh.position.set(at.x, at.y, at.z);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    this.rings.push({ mesh, radius, age: 0, life: Math.max(0.05, seconds) });
    this.updateRing(this.rings[this.rings.length - 1]!);
  }

  /** Rings alive right now (for tests and the debug inspector). */
  get activeRings(): number {
    return this.rings.length;
  }

  private updateRing(r: Ring): void {
    const { scale, opacity } = ringAt(r.age, r.life, r.radius);
    r.mesh.scale.setScalar(scale);
    (r.mesh.material as THREE.MeshBasicMaterial).opacity = opacity;
  }

  shake(intensity = 0.4, seconds = 0.3): void {
    this.shakeIntensity = intensity;
    this.shakeDuration = seconds;
    this.shakeTime = seconds;
  }

  update(dt: number): void {
    this.bursts = this.bursts.filter((b) => {
      b.age += dt;
      const attr = b.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        b.velocities[i + 1]! -= 12 * dt;
        arr[i]! += b.velocities[i]! * dt;
        arr[i + 1]! += b.velocities[i + 1]! * dt;
        arr[i + 2]! += b.velocities[i + 2]! * dt;
      }
      attr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - b.age / b.life);
      if (b.age < b.life) return true;
      this.scene.remove(b.points);
      b.points.geometry.dispose();
      (b.points.material as THREE.Material).dispose();
      return false;
    });

    this.rings = this.rings.filter((r) => {
      r.age += dt;
      if (r.age < r.life) {
        this.updateRing(r);
        return true;
      }
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
      return false;
    });

    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const k = this.shakeIntensity * Math.max(0, this.shakeTime / this.shakeDuration);
      this.shakeOffset.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
    } else {
      this.shakeOffset.set(0, 0, 0);
    }
  }

  dispose(): void {
    for (const b of this.bursts) {
      this.scene.remove(b.points);
      b.points.geometry.dispose();
    }
    this.bursts = [];
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings = [];
    this.ringGeometry?.dispose();
    this.ringGeometry = null;
  }
}
