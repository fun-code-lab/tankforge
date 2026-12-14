import type { Rng } from '../rng';
import { countStacks, maxStacks, UPGRADE_IDS } from './catalog';
import type { UpgradeId } from './catalog';

export const OFFER_SIZE = 3;

/** Up to three different upgrades below their maximum; fewer if fewer are left. */
export function offerUpgrades(
  owned: readonly UpgradeId[],
  rng: Rng,
): UpgradeId[] {
  const stacks = countStacks(owned);
  const pool = UPGRADE_IDS.filter((id) => stacks[id] < maxStacks(id));
  const offer: UpgradeId[] = [];
  while (offer.length < OFFER_SIZE && pool.length) {
    offer.push(...pool.splice(rng.int(pool.length), 1));
  }
  return offer;
}
