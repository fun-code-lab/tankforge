import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import {
  SNIPER_AIM_STEPS,
  SNIPER_MAX_RANGE_CELLS,
  SNIPER_MIN_RANGE_CELLS,
  SNIPER_QUICK_SHOT_SPEED,
  SNIPER_RETREAT_CELLS,
  TANK_STATS,
} from '../balance';
import { CELL_SIZE, cellToPixel } from '../geometry';
import type { Cell } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import type { SimEvent } from '../sim/events';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import { Terrain } from '../sim/world';
import type { EnemyTank, PlayerInput, PlayerTank, World } from '../sim/world';

const no: PlayerInput = { move: null, fire: false };

function build(
  base: Cell,
  sniperAt: Cell,
  playerAt: Cell,
  terrain: (
    set: (x: number, y: number, tile: number) => void,
  ) => void = () => {},
) {
  const world = aWorld({ level: aLevel({ base }) });
  world.rosterLeft = 0;
  world.reserve = 0;
  terrain((x, y, tile) => {
    world.terrain[y * FIELD_WIDTH + x] = tile;
  });
  const player = world.tanks[0] as PlayerTank;
  player.x = cellToPixel(playerAt.x);
  player.y = cellToPixel(playerAt.y);
  player.invulnerabilityLeft = 100000;
  const sniper: EnemyTank = createEnemy(world, sniperAt, 'sniper');
  world.tanks.push(sniper);
  return { world, sniper, player };
}

/** Steps until `until` holds for an event, returning that step's events. */
function stepUntil(
  world: World,
  until: (event: SimEvent) => boolean,
  limit: number,
  input: PlayerInput = no,
): readonly SimEvent[] {
  for (let tick = 0; tick < limit; tick++) {
    const events = step(world, [input]);
    if (events.some(until)) return events;
  }
  throw new Error('It never happened');
}

const aimedBy = (tank: EnemyTank) => (event: SimEvent) =>
  event.type === 'sniperAiming' && event.tankId === tank.id;
const firedBy = (tank: EnemyTank) => (event: SimEvent) =>
  event.type === 'tankFired' && event.tankId === tank.id;

/** Distance in cells between centres along a shared row or column, or null if not lined up. */
function linedUp(a: Cell, b: Cell): number | null {
  if (a.y === b.y) return Math.abs(a.x - b.x);
  if (a.x === b.x) return Math.abs(a.y - b.y);
  return null;
}
const cellOf = (tank: { x: number; y: number }) => ({
  x: tank.x / CELL_SIZE,
  y: tank.y / CELL_SIZE,
});

it('looks for a line of fire at the preferred distance', () => {
  // Lined up but too far: it closes in to the longest preferred distance.
  const far = build({ x: 30, y: 17 }, { x: 2, y: 10 }, { x: 20, y: 10 });
  stepUntil(far.world, aimedBy(far.sniper), 600);
  expect(cellOf(far.sniper)).toEqual({ x: 6, y: 10 });
  expect(far.sniper.memory?.aim?.direction).toBe('right');

  // Not lined up: it goes to a cell lined up with the player, in range, with
  // a clear line. Steel blocks the column above the player.
  const off = build(
    { x: 30, y: 17 },
    { x: 12, y: 2 },
    { x: 20, y: 12 },
    (set) => {
      for (let x = 18; x < 24; x++) set(x, 9, Terrain.steel);
    },
  );
  stepUntil(off.world, aimedBy(off.sniper), 900);
  const at = cellOf(off.sniper);
  expect(Number.isInteger(at.x) && Number.isInteger(at.y)).toBe(true);
  const distance = linedUp(at, { x: 20, y: 12 });
  expect(distance).not.toBeNull();
  expect(distance).toBeGreaterThanOrEqual(SNIPER_MIN_RANGE_CELLS);
  expect(distance).toBeLessThanOrEqual(SNIPER_MAX_RANGE_CELLS);
  expect(off.sniper.memory?.spot?.target).toBe('player');
});

it('aims for 45 steps before firing', () => {
  const { world, sniper } = build(
    { x: 30, y: 17 },
    { x: 5, y: 10 },
    { x: 15, y: 10 },
  );
  const aimed = stepUntil(world, aimedBy(sniper), 60);
  const aimedAt = world.stepCount;
  expect(aimed.find(aimedBy(sniper))).toMatchObject({
    // The muzzle: the middle of the right edge.
    x: cellToPixel(7),
    y: cellToPixel(11),
  });
  const x = sniper.x;
  const y = sniper.y;
  for (let tick = 1; tick < SNIPER_AIM_STEPS; tick++) {
    const events = step(world, [no]);
    expect(events.some(firedBy(sniper)), `step ${String(tick)}`).toBe(false);
    expect(sniper.x).toBe(x);
    expect(sniper.y).toBe(y);
    expect(sniper.facing).toBe('right');
  }
  const events = step(world, [no]);
  expect(world.stepCount - aimedAt).toBe(SNIPER_AIM_STEPS);
  expect(events.some(firedBy(sniper))).toBe(true);
  const shot = world.projectiles.find((p) => p.ownerId === sniper.id);
  expect(shot?.speed).toBe(TANK_STATS.sniper.projectileSpeed);
  expect(shot?.direction).toBe('right');
});

it('keeps its aim when the player moves away', () => {
  const { world, sniper, player } = build(
    { x: 30, y: 17 },
    { x: 5, y: 10 },
    { x: 15, y: 10 },
  );
  player.invulnerabilityLeft = 0;
  stepUntil(world, aimedBy(sniper), 60);
  const aimedAt = world.stepCount;
  // The player drives down, out of the line, and keeps going.
  const fired = stepUntil(world, firedBy(sniper), 60, {
    move: 'down',
    fire: false,
  });
  expect(world.stepCount - aimedAt).toBe(SNIPER_AIM_STEPS);
  expect(fired.find(firedBy(sniper))?.y).toBe(cellToPixel(11));
  const shot = world.projectiles.find((p) => p.ownerId === sniper.id);
  expect(shot?.direction).toBe('right');
  expect(sniper.facing).toBe('right');
  for (let tick = 0; tick < 60; tick++) step(world, [no]);
  expect(player.hp).toBe(1);
});

it('retreats from a close player', () => {
  const { world, sniper, player } = build(
    { x: 30, y: 17 },
    { x: 10, y: 10 },
    { x: 13, y: 10 },
  );
  const gap = () =>
    Math.max(Math.abs(player.x - sniper.x), Math.abs(player.y - sniper.y));
  expect(gap()).toBeLessThan(cellToPixel(SNIPER_RETREAT_CELLS));
  const start = gap();
  let aimedWhileClose = false;
  for (let tick = 0; tick < 200; tick++) {
    const close = gap() < cellToPixel(SNIPER_RETREAT_CELLS);
    const events = step(world, [no]);
    if (close && events.some(aimedBy(sniper))) aimedWhileClose = true;
    expect(gap()).toBeGreaterThanOrEqual(start);
  }
  expect(aimedWhileClose).toBe(false);
  expect(gap()).toBeGreaterThanOrEqual(cellToPixel(SNIPER_RETREAT_CELLS));
});

it('targets the base when no player is visible', () => {
  // The player hides in a forest far away and never fires.
  const { world, sniper } = build(
    { x: 30, y: 9 },
    { x: 5, y: 3 },
    { x: 1, y: 16 },
    (set) => {
      for (let y = 15; y < 19; y++)
        for (let x = 0; x < 4; x++) set(x, y, Terrain.forest);
    },
  );
  stepUntil(world, aimedBy(sniper), 900);
  expect(sniper.memory?.spot?.target).toBe('base');
  const distance = linedUp(cellOf(sniper), world.base.cell);
  expect(distance).toBeGreaterThanOrEqual(SNIPER_MIN_RANGE_CELLS);
  expect(distance).toBeLessThanOrEqual(SNIPER_MAX_RANGE_CELLS);
  stepUntil(world, (event) => event.type === 'baseDamaged', 120);
  expect(world.base.hp).toBe(2);
});

it('fires when cornered', () => {
  // A dead end in the top-left corner: steel to the right, the player below.
  const { world, sniper, player } = build(
    { x: 30, y: 17 },
    { x: 0, y: 0 },
    { x: 0, y: 3 },
    (set) => {
      for (let y = 0; y < 3; y++) set(2, y, Terrain.steel);
    },
  );
  player.invulnerabilityLeft = 0;
  const events = stepUntil(world, firedBy(sniper), 5);
  expect(events.some(aimedBy(sniper))).toBe(false);
  expect(sniper.facing).toBe('down');
  const shot = world.projectiles.find((p) => p.ownerId === sniper.id);
  expect(shot?.speed).toBe(SNIPER_QUICK_SHOT_SPEED);
  for (let tick = 0; tick < 20; tick++) step(world, [no]);
  expect(player.hp).toBe(0);
});
