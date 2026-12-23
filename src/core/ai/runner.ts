import type { Rng } from '../rng';
import type { EnemyTank, TankCommand } from '../sim/world';
import { raider } from './raider';
import type { AiView } from './view';

/**
 * Runner (FR-8): a raider's route at high speed, without stopping to duel. It
 * only shoots at a player to get free when one blocks it (the escape move).
 */
export function runner(self: EnemyTank, view: AiView, rng: Rng): TankCommand {
  const command = raider(self, view, rng);
  const target = view.ahead(self, command.move ?? self.facing);
  const blocked = (self.memory?.blockedSteps ?? 0) > 0;
  return target?.kind === 'player' && !blocked
    ? { ...command, fire: false }
    : command;
}
