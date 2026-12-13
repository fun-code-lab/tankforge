import type { EnemyKind } from './level/types';

export const CORNER_SLIDE_SPEED = 4;
export const BASE_HP = 3;
export const TANK_STATS = {
  player: { speed: 2.5, hp: 1 },
  raider: { speed: 1.5, hp: 1 },
  hunter: { speed: 2, hp: 2 },
  sniper: { speed: 1.25, hp: 1 },
} as const satisfies Record<
  'player' | EnemyKind,
  { speed: number; hp: number }
>;
