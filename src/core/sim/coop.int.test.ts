import { describe, expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aProjectile, aWorld, run } from '../../../tests/support/world-builder';
import { step } from './step';
import type { PlayerInput, PlayerTank, Tank, World } from './world';

const TWO = [{ upgrades: [] }, { upgrades: [] }];

function players(world: World): PlayerTank[] {
  return world.tanks.filter(
    (tank): tank is PlayerTank => tank.kind === 'player',
  );
}

/** An enemy shot that reaches the tank on the next step. */
function shoot(world: World, target: Pick<Tank, 'x' | 'y'>): void {
  world.projectiles.push(
    aProjectile(
      world.nextProjectileId++,
      target.x - 8,
      target.y + 32,
      'right',
      'enemy',
    ),
  );
}

/** A scripted pair of inputs: both players move and fire in changing patterns. */
function wander(tick: number): PlayerInput[] {
  const directions = ['up', 'right', 'down', 'left'] as const;
  return [
    { move: directions[Math.floor(tick / 40) % 4], fire: tick % 50 < 10 },
    { move: directions[Math.floor(tick / 55 + 2) % 4], fire: tick % 70 < 10 },
  ];
}

describe('co-op', () => {
  it('one player keeps playing while the other is out', () => {
    const level = aLevel({ roster: ['raider', 'raider', 'raider', 'raider'] });
    const world = aWorld({ level, players: TWO, reserve: 0, seed: 7 });
    const [first, second] = world.tanks;
    shoot(world, second);
    step(world, []);
    expect(players(world).map((tank) => tank.playerIndex)).toEqual([0]);
    expect(world.status).toBe('playing');

    // 3,000 steps without player 2: the reserve is empty, so it never returns.
    // Player 1 keeps answering their own input the whole time.
    const start = { x: first.x, y: first.y };
    let moved = false;
    for (let tick = 0; tick < 3000 && world.status === 'playing'; tick++) {
      step(world, wander(tick));
      const survivors = players(world);
      expect(survivors.every((tank) => tank.playerIndex === 0)).toBe(true);
      if (
        survivors.length === 1 &&
        (survivors[0].x !== start.x || survivors[0].y !== start.y)
      ) {
        moved = true;
      }
    }
    expect(moved).toBe(true);
    expect(world.reserve).toBe(0);
    expect(world.pendingRespawns).toEqual([]);
    // Dying is not the end while the survivor and the base still stand.
    if (players(world).length === 1) expect(world.status).toBe('playing');
  });

  it('both players share the reserve', () => {
    const world = aWorld({ players: TWO, reserve: 2, seed: 5 });
    // Player 1 falls: the respawn takes one from the shared reserve.
    shoot(world, world.tanks[0]);
    step(world, []);
    expect(players(world)).toHaveLength(1);
    run(world, [], 125);
    expect(players(world)).toHaveLength(2);
    expect(world.reserve).toBe(1);

    // Player 2 falls: the same reserve gives the last tank.
    const second = players(world).find((tank) => tank.playerIndex === 1);
    if (!second) throw new Error('player 2 missing');
    second.invulnerabilityLeft = 0;
    shoot(world, second);
    step(world, []);
    run(world, [], 125);
    expect(players(world)).toHaveLength(2);
    expect(world.reserve).toBe(0);

    // The reserve is empty for both: the next loss is final for that player.
    const again = players(world).find((tank) => tank.playerIndex === 0);
    if (!again) throw new Error('player 1 missing');
    again.invulnerabilityLeft = 0;
    shoot(world, again);
    step(world, []);
    run(world, [], 300);
    expect(players(world).map((tank) => tank.playerIndex)).toEqual([1]);
    expect(world.status).toBe('playing');
  });

  it('never lets one player hurt the other', () => {
    const world = aWorld({ players: TWO, reserve: 0 });
    const [first, second] = world.tanks;
    world.projectiles.push(
      aProjectile(
        world.nextProjectileId++,
        second.x - 8,
        second.y + 32,
        'right',
        'player',
        { ownerId: first.id },
      ),
    );
    const hp = second.hp;
    run(world, [], 5);
    expect(second.hp).toBe(hp);
    expect(players(world)).toHaveLength(2);
  });
});
