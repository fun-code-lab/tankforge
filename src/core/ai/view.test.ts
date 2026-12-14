import { describe, expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import { FOREST_REVEAL_DISTANCE } from '../balance';
import { cellToPixel } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import { fireTank } from '../sim/projectiles';
import { createEnemy } from '../sim/spawner';
import { Terrain } from '../sim/world';
import type { PlayerTank } from '../sim/world';
import { AiView } from './view';

/** A player in a forest patch and an enemy that is not part of the world's tanks. */
function scene() {
  const world = aWorld({ level: aLevel({ base: { x: 2, y: 17 } }) });
  for (let y = 10; y < 14; y++)
    for (let x = 20; x < 24; x++)
      world.terrain[y * FIELD_WIDTH + x] = Terrain.forest;
  const player = world.tanks[0] as PlayerTank;
  player.x = cellToPixel(21);
  player.y = cellToPixel(10);
  const enemy = createEnemy(world, { x: 5, y: 10 }, 'hunter');
  return { world, player, enemy, view: new AiView(world) };
}

describe('forest cover', () => {
  it('hides a player fully inside forest', () => {
    const { player, enemy, view } = scene();
    expect(view.visiblePlayers(enemy)).toEqual([]);
    expect(view.ahead(enemy, 'right')).toBeUndefined();
    // Half a cell out of the forest, the player is in plain sight.
    player.x = cellToPixel(19) + 16;
    player.y = cellToPixel(10);
    expect(view.visiblePlayers(enemy)).toHaveLength(1);
    expect(view.ahead(enemy, 'right')).toEqual({ kind: 'player' });
    // Fully inside again but on the edge of the patch.
    player.x = cellToPixel(22);
    player.y = cellToPixel(12);
    expect(view.visiblePlayers(enemy)).toEqual([]);
  });

  it('reveals a hidden player who fires, for one second', () => {
    const { world, player, enemy, view } = scene();
    world.stepCount = 100;
    fireTank(world, player, []);
    expect(player.lastFiredStep).toBe(100);
    world.stepCount = 160;
    expect(view.visiblePlayers(enemy)).toHaveLength(1);
    expect(view.ahead(enemy, 'right')).toEqual({ kind: 'player' });
    world.stepCount = 161;
    expect(view.visiblePlayers(enemy)).toEqual([]);
    expect(view.ahead(enemy, 'right')).toBeUndefined();
  });

  it('does not count a shot that was never fired', () => {
    const { world, player, enemy, view } = scene();
    expect(player.lastFiredStep).toBeNull();
    world.stepCount = 5;
    expect(view.visiblePlayers(enemy)).toEqual([]);
  });

  it('reveals a hidden player at four cells or less', () => {
    const { player, enemy, view } = scene();
    expect(FOREST_REVEAL_DISTANCE).toBe(128);
    // Distance is the largest axis between centres.
    enemy.x = player.x - FOREST_REVEAL_DISTANCE;
    enemy.y = player.y;
    expect(view.visiblePlayers(enemy)).toHaveLength(1);
    enemy.x -= 1;
    expect(view.visiblePlayers(enemy)).toEqual([]);
    enemy.x = player.x - 100;
    enemy.y = player.y + FOREST_REVEAL_DISTANCE;
    expect(view.visiblePlayers(enemy)).toHaveLength(1);
    enemy.y += 1;
    expect(view.visiblePlayers(enemy)).toEqual([]);
  });

  it('ignores dead players', () => {
    const { world, player, enemy, view } = scene();
    player.x = cellToPixel(2);
    expect(view.visiblePlayers(enemy)).toHaveLength(1);
    player.hp = 0;
    expect(view.visiblePlayers(enemy)).toEqual([]);
    expect(world.tanks).toContain(player);
  });
});

describe('ahead through bricks', () => {
  it('sees a player behind a brick only when asked to', () => {
    const { world, player, enemy, view } = scene();
    player.x = cellToPixel(12);
    player.y = cellToPixel(10);
    enemy.facing = 'right';
    for (const y of [10, 11])
      world.terrain[y * FIELD_WIDTH + 9] = Terrain.brick;
    expect(view.ahead(enemy, 'right')?.kind).toBe('brick');
    expect(view.ahead(enemy, 'right', true)).toEqual({ kind: 'player' });
    for (const y of [10, 11])
      world.terrain[y * FIELD_WIDTH + 10] = Terrain.steel;
    expect(view.ahead(enemy, 'right', true)?.kind).toBe('steel');
  });
});
