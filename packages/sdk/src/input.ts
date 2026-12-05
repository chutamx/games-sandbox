import { AXIS_BINDINGS } from '@games-sandbox/blueprint';

export interface Vec2Like {
  x: number;
  y: number;
}

export interface Input {
  /** Raw 2D axis for an action bound to WASD / Arrows / sticks. y > 0 means "up/forward". Length ≤ 1. */
  axis(action: string): Vec2Like;
  /**
   * World-space movement direction for an axis action, already relative to the camera:
   * returns { x, z } ready for `entity.move(dir.x, dir.z, speed)`. Length ≤ 1.
   */
  direction(action: string): { x: number; z: number };
  /** True while any binding of the action is down. */
  held(action: string): boolean;
  /** True only on the frame the action went down. */
  pressed(action: string): boolean;
}

const PAD_INDEX: Record<string, number> = {
  PadA: 0, PadB: 1, PadX: 2, PadY: 3, PadLB: 4, PadRB: 5, PadLT: 6, PadRT: 7,
  PadSelect: 8, PadStart: 9, PadUp: 12, PadDown: 13, PadLeft: 14, PadRight: 15,
};
const DEADZONE = 0.2;
const isAxis = (b: string) => (AXIS_BINDINGS as readonly string[]).includes(b);

/** Keyboard + Gamepad API. Call `beginFrame()` once per rendered frame before game code runs. */
export class InputManager implements Input {
  private down = new Set<string>();
  private downThisFrame = new Set<string>();
  private pressedEdges = new Set<string>();
  private padPrev = new Set<string>();
  private padNow = new Set<string>();
  private sticks = { LeftStick: { x: 0, y: 0 }, RightStick: { x: 0, y: 0 } };
  /** Rotation (radians around Y) of the camera, so `direction()` stays camera-relative. */
  cameraYaw = 0;

  constructor(
    private controls: Record<string, string[]>,
    target: Window = window,
  ) {
    target.addEventListener('keydown', (e) => {
      if (!e.repeat) this.downThisFrame.add(e.code);
      this.down.add(e.code);
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
  }

  beginFrame(): void {
    this.pressedEdges = this.downThisFrame;
    this.downThisFrame = new Set();
    this.padPrev = this.padNow;
    this.padNow = new Set();
    this.sticks.LeftStick = { x: 0, y: 0 };
    this.sticks.RightStick = { x: 0, y: 0 };
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      for (const [name, idx] of Object.entries(PAD_INDEX)) {
        if (pad.buttons[idx]?.pressed) this.padNow.add(name);
      }
      const dz = (v: number | undefined) => (v === undefined || Math.abs(v) < DEADZONE ? 0 : v);
      const lx = dz(pad.axes[0]), ly = dz(pad.axes[1]), rx = dz(pad.axes[2]), ry = dz(pad.axes[3]);
      if (lx || ly) this.sticks.LeftStick = { x: lx, y: -ly };
      if (rx || ry) this.sticks.RightStick = { x: rx, y: -ry };
    }
  }

  private bindings(action: string): string[] {
    const b = this.controls[action];
    if (!b) throw new Error(`unknown action '${action}': declare it in blueprint.controls`);
    return b;
  }

  private bindingHeld(b: string): boolean {
    return b.startsWith('Pad') ? this.padNow.has(b) : this.down.has(b);
  }

  private bindingPressed(b: string): boolean {
    return b.startsWith('Pad') ? this.padNow.has(b) && !this.padPrev.has(b) : this.pressedEdges.has(b);
  }

  /** Low-level check used by the runtime for built-in actions (start, pause). */
  anyPressed(bindings: string[]): boolean {
    return bindings.some((b) => this.bindingPressed(b));
  }

  axis(action: string): Vec2Like {
    let x = 0, y = 0;
    for (const b of this.bindings(action)) {
      if (!isAxis(b)) continue;
      if (b === 'WASD' || b === 'Arrows') {
        const [up, down, left, right] = b === 'WASD' ? ['KeyW', 'KeyS', 'KeyA', 'KeyD'] : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        x += (this.down.has(right!) ? 1 : 0) - (this.down.has(left!) ? 1 : 0);
        y += (this.down.has(up!) ? 1 : 0) - (this.down.has(down!) ? 1 : 0);
      } else {
        const s = this.sticks[b as 'LeftStick' | 'RightStick'];
        x += s.x;
        y += s.y;
      }
    }
    const len = Math.hypot(x, y);
    return len > 1 ? { x: x / len, y: y / len } : { x, y };
  }

  direction(action: string): { x: number; z: number } {
    const { x, y } = this.axis(action);
    // Forward (y+) is -Z in camera space; rotate by camera yaw into world space.
    const c = Math.cos(this.cameraYaw), s = Math.sin(this.cameraYaw);
    return { x: x * c - y * s, z: -y * c - x * s };
  }

  held(action: string): boolean {
    return this.bindings(action).some((b) => !isAxis(b) && this.bindingHeld(b));
  }

  pressed(action: string): boolean {
    return this.bindings(action).some((b) => !isAxis(b) && this.bindingPressed(b));
  }
}
