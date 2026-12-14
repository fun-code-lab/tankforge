import type { SoundPlayer } from './sfx';

interface ZzfxModule {
  ZZFX: {
    volume: number;
    audioContext: AudioContext;
    play(...parameters: number[]): unknown;
  };
}

/** ZzFX gain at 100 %. The default setting of 70 % gives about the original 0.3. */
const FULL_VOLUME_GAIN = 0.45;

/**
 * Plays sounds with ZzFX. The audio context is created only after the first
 * key or click, because browsers refuse to start it before. Until then, and if
 * the browser has no Web Audio, sounds are dropped silently.
 */
export class ZzfxPlayer implements SoundPlayer {
  private module: ZzfxModule | null = null;
  private loading = false;
  private percent = 100;

  /** Sets the volume, 0–100 %. It applies to the next sound. */
  setVolume(percent: number): void {
    this.percent = Math.min(100, Math.max(0, percent));
    if (this.module) this.module.ZZFX.volume = this.gain();
  }

  private gain(): number {
    return (FULL_VOLUME_GAIN * this.percent) / 100;
  }

  /** Call from a user gesture (key, click, gamepad button). */
  unlock(): void {
    if (this.loading) return;
    this.loading = true;
    import('zzfx')
      .then((loaded) => {
        loaded.ZZFX.volume = this.gain();
        this.module = loaded;
        return loaded.ZZFX.audioContext.resume();
      })
      .catch(() => {
        // No Web Audio, or the context was refused: the game stays silent.
        this.module = null;
      });
  }

  play(params: readonly number[]): void {
    const module = this.module;
    if (!module || this.percent === 0) return;
    if (module.ZZFX.audioContext.state !== 'running') return;
    try {
      module.ZZFX.play(...params);
    } catch {
      // A failed sound must never stop the game.
    }
  }
}
