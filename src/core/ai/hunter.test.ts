import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld, run } from '../../../tests/support/world-builder';
import { cellToPixel } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../level/types';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import { Terrain } from '../sim/world';
import type { EnemyTank, PlayerTank } from '../sim/world';

const no = { move: null, fire: false } as const;

function build(
  base: { x: number; y: number },
  hunterAt: { x: number; y: number },
  players: { x: number; y: number }[],
  terrain: (
    set: (x: number, y: number, tile: number) => void,
  ) => void = () => {},
) {
  const world = aWorld({
    level: aLevel({ base }),
    players: players.map(() => ({ upgrades: [] })),
  });
  world.rosterLeft = 0;
  world.reserve = 0;
  terrain((x, y, tile) => {
    world.terrain[y * FIELD_WIDTH + x] = tile;
  });
  players.forEach((cell, index) => {
    const player = world.tanks[index] as PlayerTank;
    player.x = cellToPixel(cell.x);
    player.y = cellToPixel(cell.y);
    player.invulnerabilityLeft = 100000;
  });
  const enemy: EnemyTank = createEnemy(world, hunterAt, 'hunter');
  world.tanks.push(enemy);
  return { world, enemy, players: world.tanks.slice(0, players.length) };
}

it('chases the nearest visible player', () => {
  // A is closer as the crow flies, but a wall makes the way to A much longer.
  const { world, enemy } = build(
    { x: 1, y: 17 },
    { x: 10, y: 10 },
    [
      { x: 16, y: 10 },
      { x: 10, y: 2 },
    ],
    (set) => {
      for (let y = 0; y < 18; y++) {
        set(13, y, Terrain.steel);
        set(14, y, Terrain.steel);
      }
    },
  );
  step(world, [no, no]);
  expect(enemy.command.move).toBe('up');
  run(world, [no, no], 40);
  expect(enemy.y).toBeLessThan(cellToPixel(10) - 40);
  expect(enemy.x).toBe(cellToPixel(10));
});

it('searches the last known position and then goes for the base', () => {
  const forest = (set: (x: number, y: number, tile: number) => void) => {
    for (let y = 14; y < 18; y++)
      for (let x = 28; x < 32; x++) set(x, y, Terrain.forest);
  };
  // Arrival: the player is seen at (12, 1), then slips away into the forest.
  const near = build(
    { x: 1, y: 17 },
    { x: 1, y: 1 },
    [{ x: 12, y: 1 }],
    forest,
  );
  step(near.world, [no]);
  expect(near.enemy.memory?.lastSeen?.cell).toEqual({ x: 12, y: 1 });
  near.players[0].x = cellToPixel(29);
  near.players[0].y = cellToPixel(15);
  run(near.world, [no], 120);
  // Still searching: heading right along the top row.
  expect(near.enemy.memory?.goal).toEqual({ x: 12, y: 1 });
  expect(near.enemy.y).toBe(cellToPixel(1));
  run(near.world, [no], 120);
  expect(near.enemy.memory?.goal).toBeUndefined();
  expect(near.enemy.memory?.lastSeen).toBeUndefined();
  const turn = near.enemy.y;
  run(near.world, [no], 100);
  // Now it heads for the base in the bottom-left corner.
  expect(near.enemy.y).toBeGreaterThan(turn);
  expect(near.enemy.x).toBeLessThan(cellToPixel(13));

  // Timeout: the last known position is too far to reach in 180 steps.
  const far = build({ x: 1, y: 17 }, { x: 1, y: 1 }, [{ x: 25, y: 1 }], forest);
  step(far.world, [no]);
  far.players[0].x = cellToPixel(29);
  far.players[0].y = cellToPixel(15);
  run(far.world, [no], 170);
  expect(far.enemy.memory?.goal).toEqual({ x: 25, y: 1 });
  run(far.world, [no], 40);
  expect(far.enemy.memory?.goal).toBeUndefined();
  run(far.world, [no], 100);
  expect(far.enemy.y).toBeGreaterThan(cellToPixel(1));
  expect(far.enemy.x).toBeLessThan(cellToPixel(25));
});

it('holds fire when steel is in between', () => {
  const wall =
    (tile: number) => (set: (x: number, y: number, t: number) => void) => {
      for (let y = 0; y < FIELD_HEIGHT; y++) set(8, y, tile);
    };
  const steel = build(
    { x: 30, y: 9 },
    { x: 5, y: 10 },
    [{ x: 12, y: 10 }],
    wall(Terrain.steel),
  );
  const fired = (events: readonly { type: string }[]) =>
    events.some((event) => event.type === 'tankFired');
  let shots = false;
  for (let tick = 0; tick < 60; tick++)
    shots ||= fired(step(steel.world, [no]));
  expect(shots).toBe(false);
  expect(steel.world.projectiles).toEqual([]);

  // The same wall made of brick does not stop it: its shot digs through.
  const brick = build(
    { x: 30, y: 9 },
    { x: 5, y: 10 },
    [{ x: 12, y: 10 }],
    wall(Terrain.brick),
  );
  let fires = false;
  for (let tick = 0; tick < 60; tick++)
    fires ||= fired(step(brick.world, [no]));
  expect(fires).toBe(true);
});

it('fires at a visible player lined up in front of it', () => {
  const { world, enemy, players } = build({ x: 30, y: 17 }, { x: 5, y: 10 }, [
    { x: 12, y: 10 },
  ]);
  players[0].invulnerabilityLeft = 0;
  run(world, [no], 120);
  expect(enemy.hp).toBe(2);
  expect(players[0].hp).toBe(0);
});
