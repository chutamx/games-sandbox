import * as THREE from 'three';
import type { Blueprint } from '@games-sandbox/blueprint';
import type { PositionLike } from './fx.ts';

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  /** Yaw is fixed in v0.1 (camera looks towards -Z); input.direction() already reads it. */
  readonly yaw = 0;
  private focus = new THREE.Vector3();
  private initialised = false;

  constructor(private def: Blueprint['camera']) {
    this.camera = new THREE.PerspectiveCamera(def.fov, 16 / 9, 0.1, 500);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, target: PositionLike, shake: THREE.Vector3): void {
    const { mode, distance, height } = this.def;
    const t = mode === 'fixed' ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(target.x, target.y, target.z);
    const k = this.initialised ? 1 - Math.exp(-dt * 6) : 1;
    this.focus.lerp(t, k);
    const offset =
      mode === 'top-down' ? new THREE.Vector3(0, distance + height, 0.01) : new THREE.Vector3(0, height, distance);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.camera.position.copy(this.focus).add(offset).add(shake);
    this.camera.lookAt(this.focus.x, this.focus.y + 1, this.focus.z);
    this.initialised = true;
  }
}
