import { describe, expect, it } from 'vitest';
import { TANK_STATS, UPGRADE_MAX } from '../balance';
import { UPGRADE_IDS } from './catalog';
import type { UpgradeId } from './catalog';
import { deriveStats } from './stats';

const stacked = (id: UpgradeId, n: number): UpgradeId[] =>
  Array.from({ length: n }, () => id);
const base = TANK_STATS.player;

describe('deriveStats', () => {
  it('derives the base tank without upgrades', () => {
    expect(deriveStats([])).toEqual({
      speed: base.speed,
      hp: base.hp,
      projectileSpeed: base.projectileSpeed,
      cooldown: base.cooldown,
      liveVolleys: base.liveVolleys,
      shieldRechargeSteps: 0,
      ricochets: 0,
      pierces: 0,
      blastRadius: 0,
      triple: false,
    });
  });

  it('derives each upgrade at every stack', () => {
    for (let n = 1; n <= UPGRADE_MAX.rapidFire; n++) {
      const s = deriveStats(stacked('rapidFire', n));
      expect(s.cooldown).toBe(base.cooldown - 4 * n);
      expect(s.liveVolleys).toBe(base.liveVolleys + n);
    }
    for (let n = 1; n <= UPGRADE_MAX.engine; n++) {
      expect(deriveStats(stacked('engine', n)).speed).toBe(
        base.speed + 0.5 * n,
      );
    }
    for (let n = 1; n <= UPGRADE_MAX.armor; n++) {
      expect(deriveStats(stacked('armor', n)).hp).toBe(base.hp + n);
    }
    expect(deriveStats(stacked('shield', 1)).shieldRechargeSteps).toBe(900);
    expect(deriveStats(stacked('shield', 2)).shieldRechargeSteps).toBe(600);
    for (let n = 1; n <= UPGRADE_MAX.ricochet; n++) {
      expect(deriveStats(stacked('ricochet', n)).ricochets).toBe(n);
    }
    for (let n = 1; n <= UPGRADE_MAX.piercing; n++) {
      expect(deriveStats(stacked('piercing', n)).pierces).toBe(n);
    }
    expect(deriveStats(stacked('explosive', 1)).blastRadius).toBe(48);
    expect(deriveStats(stacked('explosive', 2)).blastRadius).toBe(80);
    expect(deriveStats(stacked('tripleShot', 1)).triple).toBe(true);
  });

  it('keeps every derived speed a multiple of 1/16 px', () => {
    for (let n = 0; n <= UPGRADE_MAX.engine; n++) {
      expect(
        Number.isInteger(deriveStats(stacked('engine', n)).speed * 16),
      ).toBe(true);
    }
  });

  it('ignores stacks over the maximum', () => {
    for (const id of UPGRADE_IDS) {
      expect(deriveStats(stacked(id, UPGRADE_MAX[id] + 3))).toEqual(
        deriveStats(stacked(id, UPGRADE_MAX[id])),
      );
    }
    expect(deriveStats(['bogus' as UpgradeId])).toEqual(deriveStats([]));
  });

  it('combines independent upgrades', () => {
    const s = deriveStats(['tripleShot', 'explosive', 'ricochet', 'armor']);
    expect([s.triple, s.blastRadius, s.ricochets, s.hp]).toEqual([
      true,
      48,
      1,
      base.hp + 1,
    ]);
  });
});
