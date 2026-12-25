import {
  ARMOR_HP_PER_STACK,
  ENGINE_SPEED_PER_STACK,
  EXPLOSIVE_BLAST_RADIUS,
  RAPID_FIRE_COOLDOWN_STEP,
  RAPID_FIRE_VOLLEYS_PER_STACK,
  SHIELD_RECHARGE_STEPS,
  TANK_STATS,
} from '../balance';
import { countStacks } from './catalog';
import type { UpgradeId } from './catalog';

export interface DerivedStats {
  speed: number;
  hp: number;
  projectileSpeed: number;
  cooldown: number;
  liveVolleys: number;
  /** Steps a spent shield takes to recharge; 0 means no shield. */
  shieldRechargeSteps: number;
  ricochets: number;
  pierces: number;
  /** Explosion radius in pixels; 0 means no explosion. */
  blastRadius: number;
  triple: boolean;
}

/** The only place that turns a player's upgrades into numbers. */
export function deriveStats(upgrades: readonly UpgradeId[]): DerivedStats {
  const stacks = countStacks(upgrades);
  const base = TANK_STATS.player;
  return {
    speed: base.speed + ENGINE_SPEED_PER_STACK * stacks.engine,
    hp: base.hp + ARMOR_HP_PER_STACK * stacks.armor,
    projectileSpeed: base.projectileSpeed,
    cooldown: base.cooldown - RAPID_FIRE_COOLDOWN_STEP * stacks.rapidFire,
    liveVolleys:
      base.liveVolleys + RAPID_FIRE_VOLLEYS_PER_STACK * stacks.rapidFire,
    shieldRechargeSteps:
      stacks.shield > 0 ? SHIELD_RECHARGE_STEPS[stacks.shield - 1] : 0,
    ricochets: stacks.ricochet,
    pierces: stacks.piercing,
    blastRadius:
      stacks.explosive > 0 ? EXPLOSIVE_BLAST_RADIUS[stacks.explosive - 1] : 0,
    triple: stacks.tripleShot > 0,
  };
}
