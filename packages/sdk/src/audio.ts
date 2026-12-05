import { Howl } from 'howler';
import type { SoundDefinition } from '@games-sandbox/blueprint';

export interface Audio {
  /** Play a sound declared in blueprint.sounds. Uses its file if present, else its synth. */
  play(soundId: string): void;
  setMuted(muted: boolean): void;
}

export class AudioManager implements Audio {
  private ctx: AudioContext | null = null;
  private howls = new Map<string, Howl>();
  private failed = new Set<string>();
  private muted = false;

  constructor(
    private sounds: Record<string, SoundDefinition>,
    private resolveAsset: (path: string) => string,
    private enabled: boolean,
  ) {}

  /** Browsers only allow audio after a user gesture; the runtime calls this on "start". */
  unlock(): void {
    if (!this.enabled) return;
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  play(soundId: string): void {
    if (!this.enabled) throw new Error("audio.play needs the 'audio' capability in the blueprint");
    const def = this.sounds[soundId];
    if (!def) throw new Error(`unknown sound '${soundId}': declare it in blueprint.sounds`);
    if (this.muted) return;
    if (def.file && !this.failed.has(soundId)) {
      let howl = this.howls.get(soundId);
      if (!howl) {
        howl = new Howl({
          src: [this.resolveAsset(def.file)],
          volume: def.volume,
          onloaderror: () => this.failed.add(soundId),
        });
        this.howls.set(soundId, howl);
      }
      howl.play();
      return;
    }
    if (def.synth) this.synth(def.synth, def.volume);
  }

  private synth(s: NonNullable<SoundDefinition['synth']>, volume: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = s.wave;
    osc.frequency.setValueAtTime(s.freq, t);
    if (s.slideTo) osc.frequency.exponentialRampToValueAtTime(s.slideTo, t + s.duration);
    gain.gain.setValueAtTime(volume * 0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + s.duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + s.duration + 0.02);
  }
}
