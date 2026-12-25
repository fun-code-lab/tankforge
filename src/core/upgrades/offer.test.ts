import { describe, expect, it } from 'vitest';
import { UPGRADE_MAX } from '../balance';
import { Rng } from '../rng';
import { UPGRADE_IDS } from './catalog';
import type { UpgradeId } from './catalog';
import { offerUpgrades } from './offer';

describe('offerUpgrades', () => {
  it('offers three different upgrades below their maximum', () => {
    const owned: UpgradeId[] = ['tripleShot', 'engine', 'engine'];
    for (let seed = 0; seed < 200; seed++) {
      const offer = offerUpgrades(owned, new Rng(seed));
      expect(offer).toHaveLength(3);
      expect(new Set(offer).size).toBe(3);
      expect(offer).not.toContain('tripleShot');
      expect(offer).not.toContain('engine');
    }
  });

  it('is repeatable for a seed and varies across seeds', () => {
    expect(offerUpgrades([], new Rng(7))).toEqual(
      offerUpgrades([], new Rng(7)),
    );
    const seen = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      seen.add(offerUpgrades([], new Rng(seed)).join());
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('offers fewer when few are left', () => {
    const maxed = (ids: readonly UpgradeId[]): UpgradeId[] =>
      ids.flatMap((id) => Array.from({ length: UPGRADE_MAX[id] }, () => id));
    const left2 = maxed(UPGRADE_IDS.slice(0, 6));
    expect(offerUpgrades(left2, new Rng(1)).toSorted()).toEqual(
      UPGRADE_IDS.slice(6).toSorted(),
    );
    expect(offerUpgrades(maxed(UPGRADE_IDS.slice(0, 7)), new Rng(1))).toEqual([
      UPGRADE_IDS[7],
    ]);
    expect(offerUpgrades(maxed(UPGRADE_IDS), new Rng(1))).toEqual([]);
  });
});
