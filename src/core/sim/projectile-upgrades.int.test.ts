import { expect, it } from 'vitest';
import { prototypeLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import { PROJECTILE_SIZE } from '../balance';
import { cellToPixel, overlaps, pixelToCell } from '../geometry';
import type { Rect } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import type { Level } from '../level/types';
import { validateLevel } from '../level/validate';
import { Rng } from '../rng';
import { UPGRADE_IDS, maxStacks } from '../upgrades/catalog';
import type { UpgradeId } from '../upgrades/catalog';
import type { SimEvent } from './events';
import { step } from './step';
import { Terrain } from './world';
import type { PlayerInput, World } from './world';

const TANK = cellToPixel(FOOTPRINT_SIZE);
const WIDTH = cellToPixel(FIELD_WIDTH);
const HEIGHT = cellToPixel(FIELD_HEIGHT);
const MAX_AGE = 600;
const directions = ['up', 'down', 'left', 'right', null] as const;

function campaignLevel(): Level {
  const validated = validateLevel(prototypeLevel);
  if (!validated.ok) throw new Error('Invalid prototype');
  // Many enemies, so there is always something to pierce, blast and aim at.
  return {
    ...validated.level,
    roster: Array.from({ length: 40 }, (_, i) =>
      i % 3 === 0 ? 'hunter' : i % 3 === 1 ? 'raider' : 'sniper',
    ),
  };
}

function maxed(ids: readonly UpgradeId[]): UpgradeId[] {
  return ids.flatMap((id) => Array<UpgradeId>(maxStacks(id)).fill(id));
}

/** Cells overlapped by a rectangle, with half-open edges. */
function cellsUnder(rect: Rect): number[] {
  const cells: number[] = [];
  for (
    let y = pixelToCell(rect.y);
    y < Math.ceil((rect.y + rect.height) / 32);
    y++
  ) {
    for (
      let x = pixelToCell(rect.x);
      x < Math.ceil((rect.x + rect.width) / 32);
      x++
    )
      cells.push(y * FIELD_WIDTH + x);
  }
  return cells;
}

interface Tracked {
  born: number;
  ricochetsLeft: number;
  piercesLeft: number;
}

/** Checks the world after a step; `tracked` follows each projectile between steps. */
function checkInvariants(
  world: World,
  tracked: Map<number, Tracked>,
  where: string,
): void {
  const fail = (what: string, detail: unknown) => {
    throw new Error(
      `${what} at ${where}, step ${String(world.stepCount)}: ${JSON.stringify(detail)}`,
    );
  };
  const base: Rect = {
    x: cellToPixel(world.base.cell.x),
    y: cellToPixel(world.base.cell.y),
    width: TANK,
    height: TANK,
  };
  if (world.base.hp < 0) fail('negative base hit points', world.base);

  for (const [i, tank] of world.tanks.entries()) {
    const body: Rect = { x: tank.x, y: tank.y, width: TANK, height: TANK };
    if (tank.hp <= 0) fail('destroyed tank left in the world', tank);
    if (
      tank.x < 0 ||
      tank.y < 0 ||
      tank.x + TANK > WIDTH ||
      tank.y + TANK > HEIGHT
    )
      fail('tank outside the field', tank);
    if (overlaps(body, base)) fail('tank over the base', tank);
    for (const index of cellsUnder(body)) {
      const tile = world.terrain[index];
      if (
        tile === Terrain.brick ||
        tile === Terrain.steel ||
        tile === Terrain.water
      )
        fail('tank over a solid cell', { tank, index });
    }
    for (const other of world.tanks.slice(0, i)) {
      if (overlaps(body, { x: other.x, y: other.y, width: TANK, height: TANK }))
        fail('tanks overlap', [tank, other]);
    }
  }

  const volleys = new Map<number, Map<number, number>>();
  const alive = new Set<number>();
  for (const shot of world.projectiles) {
    alive.add(shot.id);
    const box: Rect = {
      x: shot.x,
      y: shot.y,
      width: PROJECTILE_SIZE,
      height: PROJECTILE_SIZE,
    };
    if (
      shot.x < 0 ||
      shot.y < 0 ||
      shot.x + PROJECTILE_SIZE > WIDTH ||
      shot.y + PROJECTILE_SIZE > HEIGHT
    )
      fail('projectile outside the field', shot);
    for (const index of cellsUnder(box)) {
      const tile = world.terrain[index];
      if (tile === Terrain.brick || tile === Terrain.steel)
        fail('projectile inside a solid cell', { shot, index });
    }
    if (shot.team === 'enemy' && overlaps(box, base))
      fail('enemy projectile inside the base', shot);
    for (const tank of world.tanks) {
      if ((tank.kind === 'player') === (shot.team === 'player')) continue;
      if (
        overlaps(box, { x: tank.x, y: tank.y, width: TANK, height: TANK }) &&
        !shot.hitTankIds.includes(tank.id)
      )
        fail('projectile inside a tank it has not hit', { shot, tank });
    }
    if (new Set(shot.hitTankIds).size !== shot.hitTankIds.length)
      fail('tank hit twice by one projectile', shot);
    if (shot.ricochetsLeft < 0 || shot.piercesLeft < 0)
      fail('negative bounces or pierces', shot);
    const seen = tracked.get(shot.id);
    if (!seen) {
      tracked.set(shot.id, {
        born: world.stepCount,
        ricochetsLeft: shot.ricochetsLeft,
        piercesLeft: shot.piercesLeft,
      });
    } else {
      if (
        shot.ricochetsLeft > seen.ricochetsLeft ||
        shot.piercesLeft > seen.piercesLeft
      )
        fail('bounces or pierces went up', { shot, seen });
      if (world.stepCount - seen.born > MAX_AGE)
        fail('projectile older than 600 steps', { shot, seen });
      seen.ricochetsLeft = shot.ricochetsLeft;
      seen.piercesLeft = shot.piercesLeft;
    }
    const owned = volleys.get(shot.ownerId) ?? new Map<number, number>();
    owned.set(shot.volleyId, (owned.get(shot.volleyId) ?? 0) + 1);
    volleys.set(shot.ownerId, owned);
  }
  for (const id of tracked.keys()) if (!alive.has(id)) tracked.delete(id);

  for (const [ownerId, owned] of volleys) {
    for (const count of owned.values()) {
      if (count > 3) fail('volley of more than three projectiles', ownerId);
    }
    const owner = world.tanks.find((tank) => tank.id === ownerId);
    if (owner && owned.size > owner.liveVolleys)
      fail('too many live volleys', { ownerId, volleys: owned.size });
  }
}

/** Two players wander and fire at random, with `upgrades`, for `steps` steps. */
function play(
  upgrades: readonly UpgradeId[],
  seed: number,
  steps: number,
  where: string,
): Set<SimEvent['type']> {
  const observed = new Set<SimEvent['type']>();
  const rng = new Rng(seed);
  const level = campaignLevel();
  let world: World | undefined;
  let worlds = 0;
  const tracked = new Map<number, Tracked>();
  const inputs: PlayerInput[] = [
    { move: null, fire: false },
    { move: null, fire: false },
  ];
  for (let tick = 0; tick < steps; tick++) {
    if (world?.status !== 'playing') {
      // A finished level starts again, so the run always covers every step.
      world = aWorld({
        level,
        seed: seed + worlds++,
        reserve: 99,
        players: [{ upgrades }, { upgrades }],
      });
      tracked.clear();
    }
    for (const input of inputs) {
      if (tick === 0 || rng.chance(1, 20)) input.move = rng.pick(directions);
      input.fire = rng.chance(2, 3);
    }
    for (const event of step(world, inputs)) observed.add(event.type);
    checkInvariants(world, tracked, where);
  }
  return observed;
}

it('every projectile ends with all upgrades at maximum', () => {
  const all = maxed(UPGRADE_IDS);
  for (let seed = 1; seed <= 10; seed++) {
    const observed = play(all, seed * 7919, 5000, `seed ${String(seed)}`);
    // The upgrades really were in play.
    for (const type of [
      'projectileRicocheted',
      'explosion',
      'cellDestroyed',
      'tankDestroyed',
    ] as const)
      expect(observed.has(type), `${type}, seed ${String(seed)}`).toBe(true);
  }
});

it('keeps the world invariants with every combination of projectile upgrades', () => {
  const projectileUpgrades = [
    'ricochet',
    'tripleShot',
    'piercing',
    'explosive',
  ] as const;
  const combinations = Array.from({ length: 16 }, (_, mask) =>
    projectileUpgrades.filter((_, bit) => mask & (1 << bit)),
  );
  expect(new Set(combinations.map((ids) => ids.join())).size).toBe(16);
  for (const [mask, ids] of combinations.entries()) {
    play(maxed(ids), 100 + mask, 1000, `[${ids.join(', ')}]`);
  }
});
