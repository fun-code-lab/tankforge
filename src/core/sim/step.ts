import { enemyCommand } from '../ai';
import { refreshNavigation } from '../ai/navigation';
import { AiView } from '../ai/view';
import { DIRECTION_VECTORS, cellToPixel } from '../geometry';
import { FOOTPRINT_SIZE } from '../level/types';
import { crushBricks, resolveCharge } from './butcher';
import type { SimEvent } from './events';
import { moveTank } from './movement';
import { fireTank, moveProjectiles } from './projectiles';
import { advanceSpawns, removeDestroyedTanks } from './spawner';
import type { PlayerInput, Tank, World } from './world';

const TANK_SIZE = cellToPixel(FOOTPRINT_SIZE);

function movementOrder(a: Tank, b: Tank): number {
  if (a.kind === 'player')
    return b.kind === 'player' ? a.playerIndex - b.playerIndex : -1;
  return b.kind === 'player' ? 1 : a.id - b.id;
}

function evaluateOutcome(world: World, events: SimEvent[]): void {
  const lost =
    world.base.hp <= 0 ||
    (world.reserve === 0 &&
      !world.tanks.some((tank) => tank.kind === 'player'));
  const won =
    world.rosterLeft === 0 &&
    world.tanks.every((tank) => tank.kind === 'player');
  if (!lost && !won) return;
  world.status = lost ? 'lost' : 'won';
  events.push({
    type: lost ? 'levelLost' : 'levelWon',
    x: cellToPixel(world.base.cell.x),
    y: cellToPixel(world.base.cell.y),
  });
}

export function step(
  world: World,
  inputs: readonly PlayerInput[],
): readonly SimEvent[] {
  if (world.status !== 'playing') return [];
  world.stepCount++;
  const events: SimEvent[] = [];
  for (const tank of world.tanks) {
    tank.cooldownLeft = Math.max(0, tank.cooldownLeft - 1);
    tank.invulnerabilityLeft = Math.max(0, tank.invulnerabilityLeft - 1);
    if (tank.kind === 'player' && tank.shieldRechargeLeft > 0) {
      tank.shieldRechargeLeft--;
      tank.shieldReady = tank.shieldRechargeLeft === 0;
    }
  }
  advanceSpawns(world, events);
  refreshNavigation(world);
  const ordered = world.tanks.toSorted(movementOrder);
  const view = new AiView(world);
  for (const tank of ordered) {
    if (tank.kind === 'player' || tank.hp <= 0) continue;
    tank.command = enemyCommand(tank, view);
    if (tank.memory?.charge?.since === world.stepCount)
      events.push({
        type: 'chargeStarted',
        tankId: tank.id,
        x: tank.x + TANK_SIZE / 2,
        y: tank.y + TANK_SIZE / 2,
      });
    const aim = tank.memory?.aim;
    if (aim?.since === world.stepCount) {
      const vector = DIRECTION_VECTORS[aim.direction];
      events.push({
        type: 'sniperAiming',
        tankId: tank.id,
        x: tank.x + ((1 + vector.x) * TANK_SIZE) / 2,
        y: tank.y + ((1 + vector.y) * TANK_SIZE) / 2,
      });
    }
  }
  const firing: Tank[] = [];
  for (const tank of ordered) {
    tank.prevX = tank.x;
    tank.prevY = tank.y;
    if (tank.hp <= 0) continue;
    const command =
      tank.kind === 'player' ? inputs.at(tank.playerIndex) : tank.command;
    if (command?.move) moveTank(world, tank, command.move);
    else if (tank.kind !== 'player' && tank.command.face)
      tank.facing = tank.command.face;
    if (tank.kind === 'butcher') {
      crushBricks(world, tank, events);
      resolveCharge(world, tank, events);
    }
    if (command?.fire) firing.push(tank);
  }
  for (const tank of firing) fireTank(world, tank, events);
  moveProjectiles(world, events);
  removeDestroyedTanks(world, ordered);
  evaluateOutcome(world, events);
  return events;
}
