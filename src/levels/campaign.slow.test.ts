import { describe, expect, it } from 'vitest';
import { simulateLevel } from '../../scripts/sim-campaign';
import { CAMPAIGN } from '.';

/** The fixed seeds 0–19, as `npm run sim:campaign` plays them. */
const SEEDS = 20;
/** Measured targets of P2.S11, as bot win rates over the seeds. */
const FIRST_LEVEL_MIN = 0.8;
const ONE_PLAYER_MIN = 0.15;
const TWO_PLAYERS_MIN = 0.25;
/** 320 games take about 90 s; `npm run test:slow` must finish in 5 minutes. */
const TIMEOUT_MS = 4 * 60_000;

function winRates(players: number): number[] {
  return CAMPAIGN.map(
    (level, index) => simulateLevel(level, index, players, SEEDS).wins / SEEDS,
  );
}

describe('campaign balance', () => {
  it(
    'every level meets its win-rate range',
    () => {
      const one = winRates(1);
      const two = winRates(2);
      const report = `one player ${JSON.stringify(one)}, two players ${JSON.stringify(two)}`;

      expect(one[0], report).toBeGreaterThanOrEqual(FIRST_LEVEL_MIN);
      for (const rate of one)
        expect(rate, report).toBeGreaterThanOrEqual(ONE_PLAYER_MIN);
      for (const rate of two)
        expect(rate, report).toBeGreaterThanOrEqual(TWO_PLAYERS_MIN);

      // The last level is the hardest or the second hardest for one player.
      const last = one.at(-1) ?? 0;
      const harder = one.slice(0, -1).filter((rate) => rate < last);
      expect(harder.length, report).toBeLessThanOrEqual(1);
    },
    TIMEOUT_MS,
  );
});
