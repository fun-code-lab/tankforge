import type { SimEvent } from './events';
import { moveTank } from './movement';
import type { PlayerInput, Tank, World } from './world';

function movementOrder(a: Tank, b: Tank): number {
  if (a.kind === 'player')
    return b.kind === 'player' ? a.playerIndex - b.playerIndex : -1;
  return b.kind === 'player' ? 1 : a.id - b.id;
}

export function step(
  world: World,
  inputs: readonly PlayerInput[],
): readonly SimEvent[] {
  if (world.status !== 'playing') return [];
  world.stepCount++;
  // Timers, announced spawns and enemy decisions precede movement.
  for (const tank of world.tanks.toSorted(movementOrder)) {
    tank.prevX = tank.x;
    tank.prevY = tank.y;
    if (tank.hp <= 0) continue;
    const command =
      tank.kind === 'player' ? inputs.at(tank.playerIndex) : tank.command;
    if (command?.move) moveTank(world, tank, command.move);
  }
  // Firing, projectile impacts and outcome evaluation follow movement.
  return [];
}
