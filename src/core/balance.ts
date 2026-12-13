import { STEPS_PER_SECOND } from './fixed-step';
import type { EnemyKind } from './level/types';

export const CORNER_SLIDE_SPEED = 4;
export const BASE_HP = 3;
export const NAV_BRICK_COST = 6;
export const NAV_REFRESH_STEPS = 15;
export const STUCK_STEPS = 30;
export const ESCAPE_MIN_STEPS = 30;
export const ESCAPE_MAX_STEPS = 60;
export const ENEMY_SPAWN_WARNING_STEPS = STEPS_PER_SECOND;
export const PLAYER_RESPAWN_STEPS = 2 * STEPS_PER_SECOND;
export const PLAYER_RESPAWN_INVULNERABILITY_STEPS = 2 * STEPS_PER_SECOND;
export const PROJECTILE_SIZE = 8;
export const MAX_PROJECTILE_SUBSTEP = 4;
export const BRICK_STRIP_MIN_OVERLAP = 8;
export const PROJECTILE_DAMAGE = 1;
export const TANK_STATS = {
  player: {
    speed: 2.5,
    hp: 1,
    projectileSpeed: 8,
    cooldown: 24,
    liveVolleys: 2,
  },
  raider: {
    speed: 1.5,
    hp: 1,
    projectileSpeed: 6,
    cooldown: 75,
    liveVolleys: 1,
  },
  hunter: { speed: 2, hp: 2, projectileSpeed: 6, cooldown: 60, liveVolleys: 1 },
  sniper: {
    speed: 1.25,
    hp: 1,
    projectileSpeed: 12,
    cooldown: 120,
    liveVolleys: 1,
  },
} as const satisfies Record<
  'player' | EnemyKind,
  {
    speed: number;
    hp: number;
    projectileSpeed: number;
    cooldown: number;
    liveVolleys: number;
  }
>;

/** Shared respawn reserve at the start of a level (DECISIONS #8). */
export const RESERVE_ONE_PLAYER = 2;
export const RESERVE_TWO_PLAYERS = 4;
