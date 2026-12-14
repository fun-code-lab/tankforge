import { BASE_HP, TANK_STATS } from '../balance';
import type { DistanceField } from '../ai/navigation';
import { cellToPixel } from '../geometry';
import type { Cell, Direction } from '../geometry';
import type { EnemyKind, Level } from '../level/types';
import { Rng } from '../rng';
import { deriveStats } from '../upgrades/stats';
import type { UpgradeId } from '../upgrades/catalog';

export type { UpgradeId };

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
  PlayerSetup & {
    kind: 'player';
    playerIndex: number;
    maxHp: number;
    /** Steps a spent shield takes to recharge; 0 means no shield. */
    shieldRechargeSteps: number;
    shieldReady: boolean;
    shieldRechargeLeft: number;
  };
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

/** A fresh player tank: full hit points and a ready shield from its upgrades. */
export function playerTank(
  spawn: Cell,
  id: number,
  playerIndex: number,
  upgrades: readonly UpgradeId[],
): PlayerTank {
  const stats = deriveStats(upgrades);
  return {
    ...tankBody(spawn, id, 'player', 'up'),
    speed: stats.speed,
    hp: stats.hp,
    projectileSpeed: stats.projectileSpeed,
    cooldown: stats.cooldown,
    liveVolleys: stats.liveVolleys,
    kind: 'player',
    playerIndex,
    upgrades: [...upgrades],
    maxHp: stats.hp,
    shieldRechargeSteps: stats.shieldRechargeSteps,
    shieldReady: stats.shieldRechargeSteps > 0,
    shieldRechargeLeft: 0,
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
    tanks: players.map(({ upgrades }, playerIndex) =>
      playerTank(
        level.playerSpawns[playerIndex],
        playerIndex + 1,
        playerIndex,
        upgrades,
      ),
    ),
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
