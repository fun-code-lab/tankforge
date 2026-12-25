import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import {
  anEnemy,
  aProjectile,
  aWorld,
  run,
} from '../../../tests/support/world-builder';
import { BASE_HP, EXPLOSIVE_BLAST_RADIUS } from '../balance';
import type { Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../level/types';
import type { Level } from '../level/types';
import type { UpgradeId } from '../upgrades/catalog';
import type { SimEvent } from './events';
import { step } from './step';
import { Terrain } from './world';
import type { PlayerInput, World } from './world';

const fire: PlayerInput[] = [{ move: null, fire: true }];
const idle: PlayerInput[] = [];
const cell = (x: number, y: number) => y * FIELD_WIDTH + x;

/** A world with no enemy arrivals, the first player at (x, y) facing `facing`. */
function setup(
  upgrades: UpgradeId[],
  x: number,
  y: number,
  facing: Direction,
  {
    level = {},
    others = [],
  }: { level?: Partial<Level>; others?: UpgradeId[][] } = {},
) {
  const world = aWorld({
    level: aLevel({ spawnIntervalSteps: 100_000, ...level }),
    players: [{ upgrades }, ...others.map((ids) => ({ upgrades: ids }))],
    reserve: 0,
  });
  const tank = world.tanks[0];
  tank.x = x;
  tank.y = y;
  tank.facing = facing;
  return { world, tank };
}

function column(world: World, x: number, tile: number) {
  for (let y = 0; y < FIELD_HEIGHT; y++) world.terrain[cell(x, y)] = tile;
}

/** Runs until nothing is in flight, returning every event. */
function untilClear(world: World, steps = 300): SimEvent[] {
  const events: SimEvent[] = [];
  for (let tick = 0; tick < steps && world.projectiles.length; tick++)
    events.push(...step(world, idle));
  return events;
}

const ricocheted = (events: readonly SimEvent[]) =>
  events.some((event) => event.type === 'projectileRicocheted');

/** Fires one ricocheting shot right at a steel column and returns it after its turn. */
function shotAfterRicochet(enemies: [number, number][], blockAbove = false) {
  // With blockAbove the shot flies flush below a steel cell in the last column before the wall.
  const { world } = setup(['ricochet'], 448, blockAbove ? 292 : 288, 'right');
  column(world, 20, Terrain.steel);
  if (blockAbove) world.terrain[cell(19, 9)] = Terrain.steel;
  world.tanks.push(...enemies.map(([x, y], i) => anEnemy(10 + i, x, y)));
  step(world, fire);
  for (let tick = 0; tick < 30; tick++) {
    if (ricocheted(step(world, idle))) break;
  }
  expect(world.projectiles).toHaveLength(1);
  return { world, shot: world.projectiles[0] };
}

it('ricochets towards the side of the nearest enemy', () => {
  // The nearer enemy is above.
  const up = shotAfterRicochet([
    [512, 128],
    [512, 480],
  ]).shot;
  // It reaches the steel halfway through a step and turns there, so the second
  // 4 px sub-step of that step already moves it up from y = 316.
  expect(up).toMatchObject({
    direction: 'up',
    x: 632,
    y: 312,
    ricochetsLeft: 0,
    volleyLine: 636,
  });
  // The nearer enemy is below.
  expect(
    shotAfterRicochet([
      [512, 64],
      [512, 448],
    ]).shot.direction,
  ).toBe('down');
  // No enemy, or a tie between the two sides: clockwise (right turns down).
  expect(shotAfterRicochet([]).shot.direction).toBe('down');
  expect(
    shotAfterRicochet([
      [512, 128],
      [512, 448],
    ]).shot.direction,
  ).toBe('down');

  // It then flies on in its new direction.
  const { world, shot } = shotAfterRicochet([[512, 128]]);
  run(world, idle, 3);
  expect(shot).toMatchObject({ x: 632, y: 312 - 3 * 8 });

  // The border also turns it: going up, with the nearest enemy on the left.
  const border = setup(['ricochet'], 448, 288, 'up');
  border.world.tanks.push(anEnemy(10, 128, 64), anEnemy(11, 900, 400));
  step(border.world, fire);
  const events: SimEvent[] = [];
  for (let tick = 0; tick < 60 && !ricocheted(events); tick++)
    events.push(...step(border.world, idle));
  expect(events).toContainEqual({
    type: 'projectileRicocheted',
    projectileId: 1,
    x: 480,
    y: 4,
  });
  expect(border.world.projectiles[0]).toMatchObject({
    direction: 'left',
    x: 476 - 4,
    y: 0,
  });
});

it('takes the other side when the first is blocked', () => {
  // The nearest enemy is above, but steel sits right on top of the shot.
  const { shot } = shotAfterRicochet([[512, 128]], true);
  expect(shot).toMatchObject({ direction: 'down', x: 632, y: 320 + 4 });
  // Without that steel it would have turned up.
  expect(shotAfterRicochet([[512, 128]]).shot.direction).toBe('up');
});

it('pierces one brick strip or enemy per stack', () => {
  for (const stacks of [0, 1, 2]) {
    const upgrades = Array<UpgradeId>(stacks).fill('piercing');
    const bricks = setup(upgrades, 448, 288, 'right');
    const columns = [17, 19, 21, 23];
    for (const x of columns) column(bricks.world, x, Terrain.brick);
    step(bricks.world, fire);
    untilClear(bricks.world);
    const cleared = columns.filter(
      (x) => bricks.world.terrain[cell(x, 9)] === Terrain.empty,
    );
    expect(cleared, `${String(stacks)} stacks`).toEqual(
      columns.slice(0, stacks + 1),
    );

    const enemies = setup(upgrades, 448, 288, 'right');
    const raiders = [576, 640, 704].map((x, i) => anEnemy(10 + i, x, 288));
    enemies.world.tanks.push(...raiders);
    step(enemies.world, fire);
    untilClear(enemies.world);
    expect(raiders.map((raider) => raider.hp)).toEqual(
      [0, 0, 0].map((dead, i) => (i <= stacks ? dead : 1)),
    );
    expect(enemies.world.projectiles).toHaveLength(0);
  }
});

it('counts a triple shot as one volley', () => {
  for (const steelInOneLane of [false, true]) {
    const { world, tank } = setup(['tripleShot'], 64, 128, 'right');
    // Steel in the upper lane ends one projectile of each volley early.
    if (steelInOneLane) world.terrain[cell(10, 4)] = Terrain.steel;
    const fired: number[] = [];
    for (let tick = 1; tick <= 150; tick++) {
      const events = step(world, fire);
      if (events.some((event) => event.type === 'tankFired')) {
        fired.push(tick);
        const volley = world.projectiles.filter(
          (shot) => shot.volleyId === world.projectiles.at(-1)?.volleyId,
        );
        // One on the tank's centre line and one 12 px either side of it.
        expect(volley.map((shot) => shot.y + 4)).toEqual([
          tank.y + 32 - 12,
          tank.y + 32,
          tank.y + 32 + 12,
        ]);
        expect(volley.map((shot) => shot.volleyLine)).toEqual([160, 160, 160]);
      }
      expect(world.projectiles.length).toBeLessThanOrEqual(6);
    }
    // Two volleys of three projectiles are in flight before the limit of two
    // volleys stops the tank; a half-spent volley still counts until it ends.
    expect(fired).toEqual([1, 25, 129]);
  }
});

it('a triple shot digs two brick strips deep, not three', () => {
  for (const upgrades of [
    [],
    ['tripleShot'],
    ['tripleShot', 'explosive'],
    ['tripleShot', 'piercing'],
  ] satisfies UpgradeId[][]) {
    const { world } = setup(upgrades, 64, 128, 'right');
    const columns = [10, 13, 16, 19, 22];
    for (const x of columns) column(world, x, Terrain.brick);
    step(world, fire);
    untilClear(world);
    const dug = columns.filter(
      (x) =>
        world.terrain[cell(x, 4)] === Terrain.empty &&
        world.terrain[cell(x, 5)] === Terrain.empty,
    );
    // With piercing, each of the two digging projectiles goes one strip further.
    const strips = upgrades.length === 0 ? 1 : 2;
    const pierced = (upgrades as UpgradeId[]).includes('piercing') ? 2 : 1;
    expect(dug, upgrades.join()).toEqual(columns.slice(0, strips * pierced));
    expect(world.projectiles).toHaveLength(0);
  }
});

it('a triple shot does 1, 1.5 or 2 damage with one, two or three hits', () => {
  // The raised or lowered tank meets one, two or all three projectiles.
  for (const [offset, damage] of [
    [-44, 1],
    [-32, 1.5],
    [0, 2],
  ]) {
    const { world } = setup(['tripleShot'], 448, 288, 'right');
    const butcher = anEnemy(10, 576, 288 + offset, 'butcher');
    const before = butcher.hp;
    world.tanks.push(butcher);
    step(world, fire);
    // Read the health before the butcher has time to move out of the way.
    for (let tick = 0; tick < 30 && butcher.hp === before; tick++)
      step(world, idle);
    expect(before - butcher.hp, `offset ${String(offset)}`).toBe(damage);
  }
});

it('counts the blasts of a triple volley towards the same damage', () => {
  const { world } = setup(['tripleShot', 'explosive'], 448, 288, 'right');
  const butcher = anEnemy(10, 576, 288, 'butcher');
  const before = butcher.hp;
  world.tanks.push(butcher);
  step(world, fire);
  for (let tick = 0; tick < 30 && butcher.hp === before; tick++)
    step(world, idle);
  expect(before - butcher.hp).toBe(2);
});

it('the middle projectile of a triple shot stops an enemy shot head on', () => {
  const { world } = setup(['tripleShot'], 448, 288, 'right');
  world.projectiles.push(aProjectile(90, 640, 316, 'left', 'enemy'));
  step(world, fire);
  for (let tick = 0; tick < 30 && world.projectiles.length > 2; tick++)
    step(world, idle);
  // The enemy shot and the middle one are gone; the outer two fly on.
  expect(world.projectiles.map((shot) => [shot.team, shot.y + 4])).toEqual([
    ['player', 308],
    ['player', 332],
  ]);
  expect(world.tanks[0].hp).toBe(1);
});

it('blast damages bricks and enemies, never players, base or steel', () => {
  const { world } = setup(['explosive'], 448, 304, 'right', {
    level: { base: { x: 21, y: 8 } },
    others: [['shield']],
  });
  // The shot hits this steel with its centre at (636, 336); the blast reaches 48 px.
  world.terrain[cell(20, 10)] = Terrain.steel;
  world.terrain[cell(19, 11)] = Terrain.brick; // centre 34 px away
  world.terrain[cell(18, 11)] = Terrain.brick; // centre 54 px away
  const ally = world.tanks[1];
  ally.x = 672; // hitbox 39 px away
  ally.y = 352;
  const near = anEnemy(10, 560, 240); // hitbox 34 px away
  const far = anEnemy(11, 800, 400);
  world.tanks.push(near, far);
  step(world, fire);
  const events = untilClear(world);

  expect(events.filter((event) => event.type === 'explosion')).toEqual([
    {
      type: 'explosion',
      ownerId: 1,
      radius: EXPLOSIVE_BLAST_RADIUS[0],
      x: 636,
      y: 336,
    },
  ]);
  expect(world.terrain[cell(19, 11)]).toBe(Terrain.empty);
  expect(world.terrain[cell(18, 11)]).toBe(Terrain.brick);
  expect(world.terrain[cell(20, 10)]).toBe(Terrain.steel);
  expect(events).toContainEqual({
    type: 'tankDestroyed',
    tankId: 10,
    ownerId: 1,
    x: 560,
    y: 240,
  });
  expect([near.hp, far.hp]).toEqual([0, 1]);
  // The ally and the base are inside the radius and untouched.
  expect(ally.hp).toBe(1);
  expect(ally.kind === 'player' && ally.shieldReady).toBe(true);
  expect(events.some((event) => event.type === 'shieldAbsorbed')).toBe(false);
  expect(world.base.hp).toBe(BASE_HP);
});

it('hits a pierced tank only once', () => {
  for (const upgrades of [
    ['piercing'],
    ['piercing', 'explosive'],
  ] satisfies UpgradeId[][]) {
    const { world } = setup(upgrades, 448, 288, 'right');
    const hunter = anEnemy(10, 576, 288, 'hunter');
    world.tanks.push(hunter);
    step(world, fire);
    const events = untilClear(world);
    // The shot spends its pierce on the hunter and flies on through it to the border.
    expect(hunter.hp).toBe(1);
    expect(events.filter((event) => event.type === 'tankDamaged')).toEqual([
      { type: 'tankDamaged', tankId: 10, ownerId: 1, x: 576, y: 288 },
    ]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'projectileHit', target: 'border' }),
    );
  }
});

it('applies blast, pierce and ricochet in order when combined', () => {
  const { world } = setup(
    ['ricochet', 'piercing', 'explosive'],
    384,
    288,
    'right',
  );
  column(world, 20, Terrain.steel);
  const hunter = anEnemy(10, 512, 288, 'hunter');
  world.tanks.push(hunter);
  const events = [...step(world, fire)];
  const shot = world.projectiles[0];
  let afterTurn: { piercesLeft: number; ricochetsLeft: number } | undefined;
  for (let tick = 0; tick < 300 && world.projectiles.length; tick++) {
    const stepEvents = step(world, idle);
    events.push(...stepEvents);
    if (ricocheted(stepEvents)) afterTurn = { ...shot };
  }
  const kinds = new Set([
    'tankDamaged',
    'tankDestroyed',
    'explosion',
    'projectileRicocheted',
    'projectileHit',
  ]);
  expect(
    events.filter((event) => kinds.has(event.type)).map((event) => event.type),
  ).toEqual([
    // The hunter: direct damage, then the blast; the pierce lets it fly on.
    'tankDamaged',
    'explosion',
    // The steel: the blast, then the turn (the hunter is level with it: clockwise).
    'explosion',
    'projectileRicocheted',
    // The bottom border: the blast, and with no bounce left it disappears.
    'explosion',
    'projectileHit',
  ]);
  expect(afterTurn).toMatchObject({ piercesLeft: 0, ricochetsLeft: 0 });
  expect(hunter.hp).toBe(1);
  expect(world.projectiles).toHaveLength(0);

  // Steel never spends a pierce: it ricochets with the pierce intact.
  const steelOnly = setup(['ricochet', 'piercing'], 448, 288, 'right');
  column(steelOnly.world, 20, Terrain.steel);
  step(steelOnly.world, fire);
  for (let tick = 0; tick < 30; tick++) {
    if (ricocheted(step(steelOnly.world, idle))) break;
  }
  expect(steelOnly.world.projectiles[0]).toMatchObject({
    piercesLeft: 1,
    ricochetsLeft: 0,
  });

  // A triple, explosive, ricocheting shot: every projectile explodes and turns.
  const triple = setup(
    ['tripleShot', 'explosive', 'ricochet'],
    448,
    288,
    'right',
  );
  column(triple.world, 20, Terrain.steel);
  step(triple.world, fire);
  let turnStep: SimEvent[] = [];
  for (let tick = 0; tick < 30 && !ricocheted(turnStep); tick++)
    turnStep = [...step(triple.world, idle)];
  expect(turnStep.map((event) => event.type)).toEqual([
    'explosion',
    'projectileRicocheted',
    'explosion',
    'projectileRicocheted',
    'explosion',
    'projectileRicocheted',
  ]);
  expect(triple.world.projectiles.map((shot) => shot.direction)).toEqual([
    'down',
    'down',
    'down',
  ]);
});
