import {
  EXPLOSIVE_BLAST_RADIUS,
  MAX_FLASHES_PER_SECOND,
  MAX_PARTICLES,
  MAX_SHAKE_MS,
  MAX_SHAKE_PX,
  PARTICLE_RESERVE,
} from '../core/balance';
import { CELL_SIZE, DIRECTION_VECTORS } from '../core/geometry';
import type { SimEvent } from '../core/sim/events';
import type { World } from '../core/sim/world';
import { PALETTE } from './palette';

/** A tank is two cells wide; events that carry a tank position give its corner. */
const TANK_HALF = CELL_SIZE;
const BASE_HALF = CELL_SIZE;
const FLASH_WINDOW_MS = 1000;
const DAMAGE_FLASH_MS = 90;
const SCREEN_FLASH_MS = 140;
const SCREEN_FLASH_ALPHA = 0.22;
const RECOIL_PX = 4;
const RECOIL_MS = 90;
const TREAD_SPACING_PX = 14;
const TREAD_LIFE_MS = 1600;

export type ParticleShape = 'square' | 'circle' | 'ring';

export interface Particle {
  active: boolean;
  shape: ParticleShape;
  x: number;
  y: number;
  /** Pixels per second. */
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
  size: number;
  endSize: number;
  color: number;
  alpha: number;
}

export interface EffectsOptions {
  /** Read on every use, so a change of the system setting applies at once. */
  reducedMotion: () => boolean;
  /**
   * The screen shake setting. When given it alone decides about shake, so a
   * player can turn shake on despite reduced motion; flashes and recoil still
   * follow `reducedMotion`. When absent, shake follows `reducedMotion`.
   */
  shake?: () => boolean;
}

export interface Point {
  x: number;
  y: number;
}

/** The events whose `type` can be `T`. `Extract` fails here: some events share a payload. */
type EventOf<T extends SimEvent['type']> = SimEvent extends infer Event
  ? Event extends { type: infer Type }
    ? T extends Type
      ? Event
      : never
    : never
  : never;
type EffectTable = {
  [T in SimEvent['type']]:
    ((effects: Effects, event: EventOf<T>) => void) | null;
};

/**
 * One entry for every event type, so a new event cannot be forgotten.
 * Impacts on bricks and tanks are drawn by the events that follow them.
 */
export const EFFECT_TABLE: EffectTable = {
  tankFired: (effects, event) => {
    effects.muzzleFlash(event.x, event.y, event.tankId);
  },
  projectileHit: (effects, event) => {
    switch (event.target) {
      case 'steel':
        effects.sparks(event.x, event.y, PALETTE.steel, 7);
        break;
      case 'border':
        effects.sparks(event.x, event.y, PALETTE.groundDark, 4);
        break;
      case 'projectile':
        effects.sparks(event.x, event.y, PALETTE.projectilePlayer, 6);
        break;
      default:
        break;
    }
  },
  projectileRicocheted: (effects, event) => {
    effects.sparks(event.x, event.y, PALETTE.stripe, 8);
  },
  explosion: (effects, event) => {
    // Bigger with more stacks; a ring as wide as the blast shows what it reached.
    effects.explosion(
      event.x,
      event.y,
      event.radius / EXPLOSIVE_BLAST_RADIUS[0],
    );
    effects.ring(event.x, event.y, PALETTE.projectilePlayer, event.radius);
    effects.shake(4);
  },
  cellDestroyed: (effects, event) => {
    effects.debris(
      event.x + CELL_SIZE / 2,
      event.y + CELL_SIZE / 2,
      PALETTE.brick,
    );
  },
  tankDamaged: (effects, event) => {
    effects.damageFlash(event.tankId);
    effects.sparks(event.x + TANK_HALF, event.y + TANK_HALF, PALETTE.stripe, 5);
  },
  shieldAbsorbed: (effects, event) => {
    effects.ring(event.x, event.y, PALETTE.waterLight, 44);
  },
  tankDestroyed: (effects, event) => {
    const isPlayer = effects.isPlayerTank(event.tankId);
    effects.explosion(event.x + TANK_HALF, event.y + TANK_HALF, 1);
    effects.shake(isPlayer ? 5 : 3);
    if (isPlayer) effects.screenFlash();
  },
  spawnAnnounced: (effects, event) => {
    effects.ring(event.x + TANK_HALF, event.y + TANK_HALF, PALETTE.marker, 48);
  },
  tankSpawned: (effects, event) => {
    effects.ring(event.x + TANK_HALF, event.y + TANK_HALF, PALETTE.stripe, 64);
    effects.sparks(event.x + TANK_HALF, event.y + TANK_HALF, PALETTE.marker, 8);
  },
  sniperAiming: (effects, event) => {
    effects.ring(event.x, event.y, PALETTE.sniper, 36);
  },
  chargeStarted: (effects, event) => {
    effects.ring(event.x, event.y, PALETTE.butcherEye, 48);
  },
  chargeCrashed: (effects, event) => {
    effects.sparks(event.x, event.y, PALETTE.butcherEye, 10);
    effects.shake(4);
  },
  baseDamaged: (effects, event) => {
    const x = event.x + BASE_HALF;
    const y = event.y + BASE_HALF;
    effects.explosion(x, y, 1.4);
    effects.debris(x, y, PALETTE.base);
    effects.shake(MAX_SHAKE_PX);
    effects.screenFlash();
  },
  levelWon: (effects, event) => {
    effects.sparks(event.x, event.y, PALETTE.baseGold, 14);
  },
  levelLost: (effects, event) => {
    effects.explosion(event.x, event.y, 1.6);
  },
};

function emptyParticle(): Particle {
  return {
    active: false,
    shape: 'square',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ageMs: 0,
    lifeMs: 1,
    size: 1,
    endSize: 1,
    color: 0,
    alpha: 1,
  };
}

/**
 * Short-lived visual feedback for simulation events: particles from a fixed
 * pool, screen shake, flashes and recoil. It listens to events and reads the
 * world; it never changes either. It has no Phaser inside, so the limits (at
 * most `MAX_PARTICLES` particles, shake within `MAX_SHAKE_PX` and
 * `MAX_SHAKE_MS`, at most `MAX_FLASHES_PER_SECOND` flashes) are unit-tested.
 */
export class Effects {
  private readonly pool: Particle[] = Array.from(
    { length: MAX_PARTICLES },
    emptyParticle,
  );
  private live = 0;
  private clock = 0;
  private randomState = 0x9e3779b9;
  private shakeAmplitude = 0;
  private shakeLeftMs = 0;
  private shakeOffset: Point = { x: 0, y: 0 };
  private screenFlashLeftMs = 0;
  private readonly flashStarts: number[] = [];
  private readonly damageFlashLeft = new Map<number, number>();
  private readonly recoil = new Map<
    number,
    { dx: number; dy: number; left: number }
  >();
  private readonly playerTanks = new Set<number>();
  private readonly lastTread = new Map<number, Point>();

  constructor(private readonly options: EffectsOptions) {}

  /** Number of particles alive. */
  get particleCount(): number {
    return this.live;
  }

  /** Calls `visit` for every live particle. */
  forEachParticle(visit: (particle: Particle) => void): void {
    for (const particle of this.pool) {
      if (particle.active) visit(particle);
    }
  }

  get shakeOffsetPx(): Readonly<Point> {
    return this.shakeOffset;
  }

  /** Opacity of the full-screen flash, 0 when none. */
  get screenFlashAlpha(): number {
    if (this.screenFlashLeftMs <= 0) return 0;
    return SCREEN_FLASH_ALPHA * (this.screenFlashLeftMs / SCREEN_FLASH_MS);
  }

  isPlayerTank(tankId: number): boolean {
    return this.playerTanks.has(tankId);
  }

  /** True for a moment after a tank is hit, so it is drawn white. */
  isDamageFlashing(tankId: number): boolean {
    return (this.damageFlashLeft.get(tankId) ?? 0) > 0;
  }

  /** How far to draw a tank from where it is, kicked back by its last shot. */
  recoilOffset(tankId: number): Readonly<Point> {
    const kick = this.recoil.get(tankId);
    if (!kick || kick.left <= 0) return { x: 0, y: 0 };
    const strength = (RECOIL_PX * kick.left) / RECOIL_MS;
    return { x: kick.dx * strength, y: kick.dy * strength };
  }

  /** Reacts to the events of one simulation step. */
  handle(events: readonly SimEvent[], world: World): void {
    // A destroyed tank is already gone from the world, so remember who is who.
    for (const tank of world.tanks) {
      if (tank.kind === 'player') this.playerTanks.add(tank.id);
    }
    for (const event of events) {
      const effect = EFFECT_TABLE[event.type] as
        ((effects: Effects, event: never) => void) | null;
      if (event.type === 'tankFired') this.startRecoil(event.tankId, world);
      effect?.(this, event as never);
    }
  }

  /** Moves everything on by `elapsedMs` of display time and lays tread marks. */
  update(elapsedMs: number, world: World | null): void {
    const dt = Math.max(0, Math.min(elapsedMs, 100));
    this.clock += dt;
    for (const particle of this.pool) {
      if (!particle.active) continue;
      particle.ageMs += dt;
      if (particle.ageMs >= particle.lifeMs) {
        particle.active = false;
        this.live--;
        continue;
      }
      particle.x += (particle.vx * dt) / 1000;
      particle.y += (particle.vy * dt) / 1000;
    }
    this.tick(this.damageFlashLeft, dt);
    for (const [tankId, kick] of this.recoil) {
      kick.left -= dt;
      if (kick.left <= 0) this.recoil.delete(tankId);
    }
    this.screenFlashLeftMs = Math.max(0, this.screenFlashLeftMs - dt);
    this.updateShake(dt);
    if (world) this.layTreads(world);
  }

  /** Forgets everything, for a new world. */
  reset(): void {
    for (const particle of this.pool) particle.active = false;
    this.live = 0;
    this.shakeAmplitude = 0;
    this.shakeLeftMs = 0;
    this.shakeOffset = { x: 0, y: 0 };
    this.screenFlashLeftMs = 0;
    this.flashStarts.length = 0;
    this.damageFlashLeft.clear();
    this.recoil.clear();
    this.playerTanks.clear();
    this.lastTread.clear();
  }

  // Effect building blocks, used by the table above.

  muzzleFlash(x: number, y: number, tankId: number): void {
    const color = this.isPlayerTank(tankId)
      ? PALETTE.projectilePlayer
      : PALETTE.projectileEnemy;
    this.spawn({
      shape: 'circle',
      x,
      y,
      size: 10,
      endSize: 2,
      lifeMs: 70,
      color,
    });
    this.sparks(x, y, color, 3);
  }

  sparks(x: number, y: number, color: number, count: number): void {
    for (let index = 0; index < count; index++) {
      const angle = this.random() * Math.PI * 2;
      const speed = 60 + this.random() * 140;
      this.spawn({
        shape: 'square',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3,
        endSize: 1,
        lifeMs: 140 + this.random() * 140,
        color,
      });
    }
  }

  debris(x: number, y: number, color: number): void {
    for (let index = 0; index < 8; index++) {
      const angle = this.random() * Math.PI * 2;
      const speed = 40 + this.random() * 120;
      this.spawn({
        shape: 'square',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + this.random() * 4,
        endSize: 2,
        lifeMs: 260 + this.random() * 220,
        color: index % 3 === 0 ? PALETTE.brickMortar : color,
      });
    }
  }

  explosion(x: number, y: number, scale: number): void {
    this.spawn({
      shape: 'circle',
      x,
      y,
      size: 20 * scale,
      endSize: 56 * scale,
      lifeMs: 260,
      color: PALETTE.projectileEnemy,
      alpha: 0.9,
    });
    this.spawn({
      shape: 'circle',
      x,
      y,
      size: 10 * scale,
      endSize: 34 * scale,
      lifeMs: 200,
      color: PALETTE.projectilePlayer,
    });
    this.sparks(x, y, PALETTE.projectilePlayer, Math.round(8 * scale));
    this.sparks(x, y, PALETTE.projectileEnemy, Math.round(6 * scale));
  }

  ring(x: number, y: number, color: number, radius: number): void {
    this.spawn({
      shape: 'ring',
      x,
      y,
      size: radius * 0.3,
      endSize: radius,
      lifeMs: 320,
      color,
      alpha: 0.9,
    });
  }

  /** Shake of `amplitude` pixels. It never exceeds the limits and never plays with reduced motion. */
  shake(amplitude: number): void {
    if (!this.shakeAllowed()) return;
    this.shakeAmplitude = Math.max(
      this.shakeLeftMs > 0 ? this.shakeAmplitude : 0,
      Math.min(amplitude, MAX_SHAKE_PX),
    );
    this.shakeLeftMs = MAX_SHAKE_MS;
  }

  damageFlash(tankId: number): void {
    if (!this.allowFlash()) return;
    this.damageFlashLeft.set(tankId, DAMAGE_FLASH_MS);
  }

  screenFlash(): void {
    if (!this.allowFlash()) return;
    this.screenFlashLeftMs = SCREEN_FLASH_MS;
  }

  // Internals.

  private shakeAllowed(): boolean {
    const { shake, reducedMotion } = this.options;
    return shake ? shake() : !reducedMotion();
  }

  /** Flashes are off with reduced motion, and never more than three a second. */
  private allowFlash(): boolean {
    if (this.options.reducedMotion()) return false;
    while (
      this.flashStarts.length > 0 &&
      this.clock - this.flashStarts[0] >= FLASH_WINDOW_MS
    ) {
      this.flashStarts.shift();
    }
    if (this.flashStarts.length >= MAX_FLASHES_PER_SECOND) return false;
    this.flashStarts.push(this.clock);
    return true;
  }

  private startRecoil(tankId: number, world: World): void {
    if (this.options.reducedMotion()) return;
    const tank = world.tanks.find((candidate) => candidate.id === tankId);
    if (!tank) return;
    const vector = DIRECTION_VECTORS[tank.facing];
    this.recoil.set(tankId, { dx: -vector.x, dy: -vector.y, left: RECOIL_MS });
  }

  private layTreads(world: World): void {
    const alive = new Set<number>();
    for (const tank of world.tanks) {
      alive.add(tank.id);
      const last = this.lastTread.get(tank.id);
      if (!last) {
        this.lastTread.set(tank.id, { x: tank.x, y: tank.y });
        continue;
      }
      const moved = Math.hypot(tank.x - last.x, tank.y - last.y);
      if (moved < TREAD_SPACING_PX) continue;
      last.x = tank.x;
      last.y = tank.y;
      // Tread marks are decoration: they never take the room kept for impacts.
      if (this.live >= MAX_PARTICLES - PARTICLE_RESERVE) continue;
      this.spawn({
        shape: 'square',
        x: tank.x + TANK_HALF,
        y: tank.y + TANK_HALF,
        size: 8,
        endSize: 8,
        lifeMs: TREAD_LIFE_MS,
        color: PALETTE.groundDark,
        alpha: 0.5,
      });
    }
    for (const id of this.lastTread.keys()) {
      if (!alive.has(id)) this.lastTread.delete(id);
    }
  }

  private tick(map: Map<number, number>, dt: number): void {
    for (const [key, left] of map) {
      if (left - dt <= 0) map.delete(key);
      else map.set(key, left - dt);
    }
  }

  private updateShake(dt: number): void {
    if (this.shakeLeftMs <= 0 || !this.shakeAllowed()) {
      this.shakeLeftMs = 0;
      this.shakeOffset = { x: 0, y: 0 };
      return;
    }
    this.shakeLeftMs = Math.max(0, this.shakeLeftMs - dt);
    const fade = this.shakeLeftMs / MAX_SHAKE_MS;
    const amplitude = Math.min(this.shakeAmplitude * fade, MAX_SHAKE_PX);
    this.shakeOffset = {
      x: (this.random() * 2 - 1) * amplitude,
      y: (this.random() * 2 - 1) * amplitude,
    };
  }

  private spawn(
    values: Partial<Particle> & Pick<Particle, 'shape' | 'x' | 'y' | 'color'>,
  ): void {
    if (this.live >= MAX_PARTICLES) return;
    const particle = this.pool.find((candidate) => !candidate.active);
    if (!particle) return;
    Object.assign(particle, {
      vx: 0,
      vy: 0,
      ageMs: 0,
      lifeMs: 200,
      size: 4,
      endSize: 4,
      alpha: 1,
      ...values,
      active: true,
    });
    this.live++;
  }

  /** A tiny generator of its own: the look of an effect never touches the simulation. */
  private random(): number {
    this.randomState =
      (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    return this.randomState / 0x100000000;
  }
}
