import * as THREE from 'three';
import type { SceneDefinition } from '@games-sandbox/blueprint';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';

type Effects = SceneDefinition['effects'];

/** Screen-wide effects (bloom, vignette). Falls back to a plain render when a scene asks for none. */
export class PostFx {
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloom: UnrealBloomPass | null = null;

  constructor(private renderer: THREE.WebGLRenderer, effects: Effects) {
    if (!effects.bloom && effects.vignette <= 0) return;
    const size = renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.renderPass);
    if (effects.bloom) {
      const b = effects.bloom;
      this.bloom = new UnrealBloomPass(size, b.strength, b.radius, b.threshold);
      this.composer.addPass(this.bloom);
    }
    if (effects.vignette > 0) {
      const v = new ShaderPass(VignetteShader);
      v.uniforms.offset!.value = 1.0;
      v.uniforms.darkness!.value = 0.6 + effects.vignette * 1.4;
      this.composer.addPass(v);
    }
    this.composer.addPass(new OutputPass());
  }

  /** Quality level, from 0 (full) up. */
  level = 0;

  /**
   * Lowers the cost one step when the device cannot keep up: first the resolution on high-density
   * screens, then the bloom, then the resolution again. Returns false when there is nothing left to drop.
   */
  degrade(): boolean {
    const pr = this.renderer.getPixelRatio();
    if (pr > 1) this.renderer.setPixelRatio(1);
    else if (this.bloom?.enabled) this.bloom.enabled = false;
    else if (pr > 0.5) this.renderer.setPixelRatio(pr - 0.25);
    else return false;
    this.level++;
    return true;
  }

  setSize(width: number, height: number): void {
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(width, height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.composer || !this.renderPass) {
      this.renderer.render(scene, camera);
      return;
    }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render();
  }
}
