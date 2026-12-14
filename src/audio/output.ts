import type { SoundPlayer } from './sfx';

interface ZzfxModule {
  ZZFX: {
    volume: number;
    audioContext: AudioContext;
    play(...parameters: number[]): unknown;
  };
}

const MASTER_VOLUME = 0.3;

/**
 * Plays sounds with ZzFX. The audio context is created only after the first
 * key or click, because browsers refuse to start it before. Until then, and if
 * the browser has no Web Audio, sounds are dropped silently.
 */
export class ZzfxPlayer implements SoundPlayer {
  private module: ZzfxModule | null = null;
  private loading = false;

  /** Call from a user gesture (key, click, gamepad button). */
  unlock(): void {
    if (this.loading) return;
    this.loading = true;
    import('zzfx')
      .then((loaded) => {
        loaded.ZZFX.volume = MASTER_VOLUME;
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
    if (!module || module.ZZFX.audioContext.state !== 'running') return;
    try {
      module.ZZFX.play(...params);
    } catch {
      // A failed sound must never stop the game.
    }
  }
}
