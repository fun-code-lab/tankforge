import type { Cell } from '../geometry';

export const FIELD_WIDTH = 36;
export const FIELD_HEIGHT = 20;
export const FOOTPRINT_SIZE = 2;

export type EnemyKind =
  'raider' | 'hunter' | 'sniper' | 'runner' | 'rival' | 'butcher';

export interface Level {
  format: 'tankforge-level';
  version: 1;
  name: string;
  terrain: string[];
  base: Cell;
  playerSpawns: [Cell, Cell];
  enemySpawns: Cell[];
  roster: EnemyKind[];
  maxAlive: number;
  spawnIntervalSteps: number;
}

export type Problem = { cell?: Cell } & (
  | {
      code:
        | 'schema'
        | 'overlap'
        | 'blockedSpawn'
        | 'outOfField'
        | 'emptyRoster'
        | 'unreachableBase';
      severity: 'error';
    }
  | { code: 'isolatedPlayer' | 'exposedBase'; severity: 'warning' }
);

export type LevelValidation =
  | { ok: true; level: Level; warnings: Problem[] }
  | { ok: false; problems: Problem[] };
