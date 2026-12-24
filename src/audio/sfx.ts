import { MAX_SIMULTANEOUS_SOUNDS, SOUND_REPEAT_MS } from '../core/balance';
import type { SimEvent } from '../core/sim/events';
import type { World } from '../core/sim/world';
import { SOUNDS } from './sounds';
import type { SoundId } from './sounds';

/** Where the synthesised sound goes. The real one is ZzFX; tests use a fake. */
export interface SoundPlayer {
  play(params: readonly number[]): void;
}

/** What a resolver may ask about the world it is listening to. */
export interface SoundContext {
  isPlayerTank(tankId: number): boolean;
}

type Resolver = (event: never, context: SoundContext) => SoundId | null;
/** The events whose `type` can be `T`. `Extract` fails here: some events share a payload. */
type EventOf<T extends SimEvent['type']> = SimEvent extends infer Event
  ? Event extends { type: infer Type }
    ? T extends Type
      ? Event
      : never
    : never
  : never;

/** Sound for each event: a resolver, or `null` when it is deliberately silent. */
type SoundTable = {
  [T in SimEvent['type']]:
    ((event: EventOf<T>, context: SoundContext) => SoundId | null) | null;
};

/**
 * One entry for every event type, so a new event cannot be forgotten. Hits on
 * bricks, tanks and the base are voiced by the event that follows them.
 */
export const SOUND_TABLE: SoundTable = {
  tankFired: (event, context) =>
    context.isPlayerTank(event.tankId) ? 'playerShot' : 'enemyShot',
  projectileHit: (event) => {
    switch (event.target) {
      case 'steel':
        return 'steelHit';
      case 'border':
        return 'wallHit';
      case 'projectile':
        return 'shotsClash';
      default:
        return null;
    }
  },
  projectileRicocheted: () => 'ricochet',
  explosion: () => 'explosion',
  cellDestroyed: () => 'brickBreak',
  tankDamaged: () => 'tankHit',
  shieldAbsorbed: () => 'shield',
  tankDestroyed: (event, context) =>
    context.isPlayerTank(event.tankId) ? 'playerDestroyed' : 'enemyDestroyed',
  spawnAnnounced: () => 'spawnWarning',
  tankSpawned: () => 'spawn',
  sniperAiming: () => 'sniperAim',
  chargeStarted: () => 'sniperAim',
  chargeCrashed: () => 'wallHit',
  baseDamaged: () => 'baseHit',
  levelWon: () => 'win',
  levelLost: () => 'loss',
};

export interface SfxOptions {
  player: SoundPlayer;
  /** Milliseconds on a clock that never goes back. */
  now: () => number;
}

/**
 * Turns simulation events into sounds. It reads events and the world, never
 * changes either. At most `MAX_SIMULTANEOUS_SOUNDS` sound at once, and the same
 * sound does not restart within `SOUND_REPEAT_MS`.
 */
export class Sfx implements SoundContext {
  private readonly lastStart = new Map<SoundId, number>();
  /** When each sound that is still playing ends. */
  private active: number[] = [];
  private readonly playerTanks = new Set<number>();
  private enabled = true;

  constructor(private readonly options: SfxOptions) {}

  /** A muted Sfx still follows the events, so unmuting never plays stale ones. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isPlayerTank(tankId: number): boolean {
    return this.playerTanks.has(tankId);
  }

  handle(events: readonly SimEvent[], world: World): void {
    // A destroyed tank is already gone from the world, so remember who is who.
    for (const tank of world.tanks) {
      if (tank.kind === 'player') this.playerTanks.add(tank.id);
    }
    for (const event of events) {
      const resolver = SOUND_TABLE[event.type] as Resolver | null;
      const id = resolver?.(event as never, this) ?? null;
      if (id !== null) this.play(id);
    }
  }

  /** A sound for something that is not a simulation event: a screen or a choice. */
  cue(id: SoundId): void {
    this.play(id);
  }

  /** Forgets the tanks of a finished world. */
  reset(): void {
    this.playerTanks.clear();
    this.lastStart.clear();
    this.active = [];
  }

  private play(id: SoundId): void {
    if (!this.enabled) return;
    const now = this.options.now();
    const last = this.lastStart.get(id);
    if (last !== undefined && now - last < SOUND_REPEAT_MS) return;
    this.active = this.active.filter((end) => end > now);
    if (this.active.length >= MAX_SIMULTANEOUS_SOUNDS) return;
    const sound = SOUNDS[id];
    this.lastStart.set(id, now);
    this.active.push(now + sound.durationMs);
    this.options.player.play(sound.params);
  }
}
