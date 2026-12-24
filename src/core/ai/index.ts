import { ESCAPE_MAX_STEPS, ESCAPE_MIN_STEPS, STUCK_STEPS } from '../balance';
import type { Direction } from '../geometry';
import type { EnemyKind } from '../level/types';
import type { Rng } from '../rng';
import type { BrainMemory, EnemyTank, TankCommand } from '../sim/world';
import { butcher } from './butcher';
import { hunter } from './hunter';
import { directions } from './navigation';
import { raider } from './raider';
import { rival } from './rival';
import { runner } from './runner';
import { sniper } from './sniper';
import type { AiView } from './view';

type Brain = (
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
) => TankCommand;
const brains: Record<EnemyKind, Brain> = {
  raider,
  hunter,
  sniper,
  runner,
  rival,
  butcher,
};

/** Escape moves fire at what is ahead; a sniper never fires a fast shot it has not announced. */
function escapeFire(self: EnemyTank, view: AiView, move: Direction): boolean {
  if (self.kind === 'sniper') return false;
  const target = view.ahead(self, move);
  return target?.kind === 'player' || target?.kind === 'base';
}

export function enemyCommand(self: EnemyTank, view: AiView): TankCommand {
  const { memory, command } = self;
  const brain = brains[self.kind];
  if (!memory || memory.spawnedAt === view.tick) return command;
  const blocked =
    command.move && self.x === self.prevX && self.y === self.prevY;
  memory.blockedSteps = blocked ? memory.blockedSteps + 1 : 0;
  if (memory.blockedSteps >= STUCK_STEPS) {
    const free = directions.filter((direction) => view.free(self, direction));
    if (free.length) {
      const move = memory.rng.pick(free);
      memory.escapeUntil =
        view.tick +
        ESCAPE_MIN_STEPS +
        memory.rng.int(ESCAPE_MAX_STEPS - ESCAPE_MIN_STEPS + 1);
      memory.blockedSteps = 0;
      return { move, fire: escapeFire(self, view, move) };
    }
  }
  if (view.tick < memory.escapeUntil && command.move) {
    return {
      move: command.move,
      fire: escapeFire(self, view, command.move),
    };
  }
  return brain(self, view, memory.rng, memory);
}
