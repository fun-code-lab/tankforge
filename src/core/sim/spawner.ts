import {
  ENEMY_SPAWN_WARNING_STEPS,
  PLAYER_RESPAWN_INVULNERABILITY_STEPS,
  PLAYER_RESPAWN_STEPS,
  BUTCHER_MAX_ALIVE,
  RIVAL_MAX_ALIVE,
} from '../balance';
import { cellToPixel, overlaps } from '../geometry';
import type { Cell } from '../geometry';
import { FOOTPRINT_SIZE } from '../level/types';
import type { EnemyKind } from '../level/types';
import type { SimEvent } from './events';
import { playerTank, tankBody } from './world';
import type { EnemyTank, Tank, World } from './world';

const SIZE = cellToPixel(FOOTPRINT_SIZE);
const KIND_MAX_ALIVE: Partial<Record<EnemyKind, number>> = {
  rival: RIVAL_MAX_ALIVE,
  butcher: BUTCHER_MAX_ALIVE,
};

/** Whether another enemy of `kind` has to wait for one to fall. */
function kindIsFull(world: World, kind: EnemyKind): boolean {
  const max = KIND_MAX_ALIVE[kind];
  return (
    max !== undefined &&
    world.tanks.filter((tank) => tank.kind === kind && tank.hp > 0).length >=
      max
  );
}

export function createEnemy(
  world: World,
  spawn: Cell,
  kind: EnemyKind,
): EnemyTank {
  const id = world.nextTankId++;
  return {
    ...tankBody(spawn, id, kind, 'down'),
    kind,
    command: { move: null, fire: false },
    memory: {
      rng: world.rng.fork('enemy:' + String(id)),
      spawnedAt: world.stepCount,
      blockedSteps: 0,
      escapeUntil: 0,
    },
  };
}

function isOccupied(world: World, spawn: Cell): boolean {
  const footprint = {
    x: cellToPixel(spawn.x),
    y: cellToPixel(spawn.y),
    width: SIZE,
    height: SIZE,
  };
  return world.tanks.some(
    ({ hp, x, y }) =>
      hp > 0 && overlaps(footprint, { x, y, width: SIZE, height: SIZE }),
  );
}

function spawnTank(world: World, tank: Tank, events: SimEvent[]): void {
  world.tanks.push(tank);
  events.push({ type: 'tankSpawned', tankId: tank.id, x: tank.x, y: tank.y });
}

function respawnPlayers(world: World, events: SimEvent[]): void {
  if (!world.pendingRespawns.length) return;
  world.pendingRespawns = world.pendingRespawns.filter(
    ({ playerIndex, upgrades, readyAt }) => {
      if (world.reserve === 0) return false;
      const spawn = world.playerSpawns[playerIndex];
      if (world.stepCount < readyAt || isOccupied(world, spawn)) return true;
      world.reserve--;
      spawnTank(
        world,
        {
          ...playerTank(spawn, world.nextTankId++, playerIndex, upgrades),
          invulnerabilityLeft: PLAYER_RESPAWN_INVULNERABILITY_STEPS,
        },
        events,
      );
      return false;
    },
  );
  if (world.reserve === 0) world.pendingRespawns = [];
}

export function advanceSpawns(world: World, events: SimEvent[]): void {
  respawnPlayers(world, events);
  if (!world.rosterLeft) return;

  const spawner = world.spawner;
  const { enemySpawns, roster, maxAlive, spawnIntervalSteps, announced } =
    spawner;
  const cap = maxAlive + world.playerCount - 1;
  let living = world.tanks.filter(
    (tank) => tank.kind !== 'player' && tank.hp > 0,
  ).length;
  let index = roster.length - world.rosterLeft;
  const spawn = enemySpawns[index % enemySpawns.length];
  if (
    announced.length &&
    world.stepCount >= Math.max(announced[0], spawner.nextSpawnStep) &&
    living < cap &&
    !isOccupied(world, spawn) &&
    !kindIsFull(world, roster[index])
  ) {
    const kind = roster[index];
    spawnTank(world, createEnemy(world, spawn, kind), events);
    announced.shift();
    spawner.nextSpawnStep = world.stepCount + spawnIntervalSteps;
    world.rosterLeft--;
    index++;
    living++;
  }

  // Reserve one cap slot per warning so fast intervals can have multiple warnings in flight.
  if (living + announced.length >= cap || announced.length >= world.rosterLeft)
    return;
  const earliest = Math.max(
    spawner.nextSpawnStep + announced.length * spawnIntervalSteps,
    (announced.at(-1) ?? -Infinity) + spawnIntervalSteps,
  );
  const readyAt = world.stepCount + ENEMY_SPAWN_WARNING_STEPS;
  if (readyAt < earliest) return;
  const next = enemySpawns[(index + announced.length) % enemySpawns.length];
  announced.push(readyAt);
  events.push({
    type: 'spawnAnnounced',
    x: cellToPixel(next.x),
    y: cellToPixel(next.y),
  });
}

export function removeDestroyedTanks(
  world: World,
  ordered: readonly Tank[],
): void {
  const destroyed = ordered.filter((tank) => tank.hp <= 0);
  if (!destroyed.length) return;
  world.tanks = world.tanks.filter((tank) => tank.hp > 0);
  if (!world.reserve) return;
  for (const tank of destroyed) {
    if (tank.kind === 'player') {
      world.pendingRespawns.push({
        playerIndex: tank.playerIndex,
        upgrades: tank.upgrades,
        readyAt: world.stepCount + PLAYER_RESPAWN_STEPS,
      });
    }
  }
}
