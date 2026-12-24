import { describe, expect, it } from 'vitest';
import { UPGRADE_IDS, maxStacks } from '../src/core/upgrades/catalog';
import { CAMPAIGN } from '../src/levels';
import { BOT_UPGRADES, formatReports, simulateLevel } from './sim-campaign';

describe('sim-campaign', () => {
  it('has an upgrade for every level after the first', () => {
    const stacks = UPGRADE_IDS.reduce((sum, id) => sum + maxStacks(id), 0);
    expect(BOT_UPGRADES).toHaveLength(Math.min(CAMPAIGN.length - 1, stacks));
  });

  it('reports wins, medians and the cause of every defeat', () => {
    const report = simulateLevel(CAMPAIGN[0], 0, 1, 3);
    const { base, lives, timeout } = report.defeats;
    expect(report.wins + base + lives + timeout).toBe(3);
    expect(report.level).toBe(1);
    expect(report.medianSeconds).toBeGreaterThan(0);
    const table = formatReports([report]);
    expect(table).toContain(report.name);
    expect(table).toContain(`(${String(report.wins)}/3)`);
  });
});
