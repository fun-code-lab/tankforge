import type { SimEvent } from './events';
import { moveTank } from './movement';
import { fireTank, moveProjectiles } from './projectiles';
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
  const events: SimEvent[] = [];
  const ordered = world.tanks.toSorted(movementOrder);
  for (const tank of ordered) {
    tank.cooldownLeft = Math.max(0, tank.cooldownLeft - 1);
    tank.invulnerabilityLeft = Math.max(0, tank.invulnerabilityLeft - 1);
  }
  const firing: Tank[] = [];
  for (const tank of ordered) {
    tank.prevX = tank.x;
    tank.prevY = tank.y;
    if (tank.hp <= 0) continue;
    const command =
      tank.kind === 'player' ? inputs.at(tank.playerIndex) : tank.command;
    if (command?.move) moveTank(world, tank, command.move);
    if (command?.fire) firing.push(tank);
  }
  for (const tank of firing) fireTank(world, tank, events);
  moveProjectiles(world, events);
  return events;
}
