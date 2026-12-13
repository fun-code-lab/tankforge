import { BASE_HP, TANK_STATS } from '../balance';
import type { DistanceField } from '../ai/navigation';
import { cellToPixel } from '../geometry';
import type { Cell, Direction } from '../geometry';
import type { EnemyKind, Level } from '../level/types';
import { Rng } from '../rng';

export type UpgradeId =
  | 'ricochet'
  | 'twinShot'
  | 'piercing'
  | 'explosive'
  | 'rapidFire'
  | 'engine'
  | 'armor'
  | 'shield';

export interface TankCommand {
  move: Direction | null;
  fire: boolean;
}
export type PlayerInput = TankCommand;

export interface PlayerSetup {
  upgrades: readonly UpgradeId[];
}

export interface WorldConfig {
  level: Level;
  players: readonly PlayerSetup[];
  seed: number;
  reserve: number;
}

export const Terrain = {
  empty: 0,
  brick: 1,
  steel: 2,
  water: 3,
  forest: 4,
} as const;
const terrainCodes: Readonly<Record<string, number>> = {
  '.': Terrain.empty,
  B: Terrain.brick,
  S: Terrain.steel,
  W: Terrain.water,
  F: Terrain.forest,
};

interface TankBody {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  facing: Direction;
  hp: number;
  speed: number;
  projectileSpeed: number;
  cooldown: number;
  liveVolleys: number;
  cooldownLeft: number;
  invulnerabilityLeft: number;
}

export type PlayerTank = TankBody &
  PlayerSetup & { kind: 'player'; playerIndex: number };
export interface BrainMemory {
  rng: Rng;
  spawnedAt: number;
  blockedSteps: number;
  escapeUntil: number;
}

export type EnemyTank = TankBody & {
  kind: EnemyKind;
  command: TankCommand;
  memory?: BrainMemory;
};
export type Tank = PlayerTank | EnemyTank;

export function tankBody(
  spawn: Cell,
  id: number,
  kind: Tank['kind'],
  facing: Direction,
): TankBody {
  const x = cellToPixel(spawn.x);
  const y = cellToPixel(spawn.y);
  return {
    id,
    x,
    y,
    prevX: x,
    prevY: y,
    facing,
    ...TANK_STATS[kind],
    cooldownLeft: 0,
    invulnerabilityLeft: 0,
  };
}

export interface Projectile {
  id: number;
  ownerId: number;
  team: 'player' | 'enemy';
  speed: number;
  volleyLine: number;
  x: number;
  y: number;
  direction: Direction;
}

export interface World {
  stepCount: number;
  status: 'playing' | 'won' | 'lost';
  terrain: Uint8Array;
  // Bricks cleared since the last navigation refresh still count in that field.
  pendingNavBricks: number[];
  navigationFields: Map<number, DistanceField>;
  base: { cell: Cell; hp: number };
  tanks: Tank[];
  projectiles: Projectile[];
  nextTankId: number;
  nextProjectileId: number;
  reserve: number;
  rosterLeft: number;
  playerCount: number;
  playerSpawns: Cell[];
  pendingRespawns: {
    playerIndex: number;
    upgrades: readonly UpgradeId[];
    readyAt: number;
  }[];
  spawner: Pick<
    Level,
    'enemySpawns' | 'roster' | 'maxAlive' | 'spawnIntervalSteps'
  > & { nextSpawnStep: number; announced: number[] };
  rng: Rng;
}

export function createWorld({
  level,
  players,
  seed,
  reserve,
}: WorldConfig): World {
  if (players.length < 1 || players.length > level.playerSpawns.length) {
    throw new RangeError('Expected one or two players');
  }
  return {
    stepCount: 0,
    status: 'playing',
    pendingNavBricks: [],
    navigationFields: new Map(),
    terrain: Uint8Array.from(
      level.terrain.join(''),
      (tile) => terrainCodes[tile],
    ),
    base: { cell: { ...level.base }, hp: BASE_HP },
    tanks: players.map(({ upgrades }, playerIndex): PlayerTank => ({
      ...tankBody(
        level.playerSpawns[playerIndex],
        playerIndex + 1,
        'player',
        'up',
      ),
      kind: 'player',
      playerIndex,
      upgrades: [...upgrades],
    })),
    projectiles: [],
    nextTankId: players.length + 1,
    nextProjectileId: 1,
    reserve,
    rosterLeft: level.roster.length,
    playerCount: players.length,
    playerSpawns: level.playerSpawns.map((cell) => ({ ...cell })),
    pendingRespawns: [],
    spawner: {
      enemySpawns: level.enemySpawns.map((cell) => ({ ...cell })),
      roster: [...level.roster],
      maxAlive: level.maxAlive,
      spawnIntervalSteps: level.spawnIntervalSteps,
      nextSpawnStep: level.spawnIntervalSteps,
      announced: [],
    },
    rng: new Rng(seed),
  };
}
