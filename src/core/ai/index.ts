import { ESCAPE_MAX_STEPS, ESCAPE_MIN_STEPS, STUCK_STEPS } from '../balance';
import type { EnemyKind } from '../level/types';
import type { Rng } from '../rng';
import type { BrainMemory, EnemyTank, TankCommand } from '../sim/world';
import { hunter } from './hunter';
import { directions } from './navigation';
import { raider } from './raider';
import type { AiView } from './view';

type Brain = (
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
) => TankCommand;
const brains: Partial<Record<EnemyKind, Brain>> = { raider, hunter };

export function enemyCommand(self: EnemyTank, view: AiView): TankCommand {
  const { memory, command } = self;
  const brain = brains[self.kind];
  if (!memory || !brain || memory.spawnedAt === view.tick) return command;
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
      const target = view.ahead(self, move);
      return {
        move,
        fire: target?.kind === 'player' || target?.kind === 'base',
      };
    }
  }
  if (view.tick < memory.escapeUntil && command.move) {
    const target = view.ahead(self, command.move);
    return {
      move: command.move,
      fire: target?.kind === 'player' || target?.kind === 'base',
    };
  }
  return brain(self, view, memory.rng, memory);
}
