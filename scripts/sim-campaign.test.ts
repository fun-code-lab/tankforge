import { describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../src/levels';
import { BOT_UPGRADES, formatReports, simulateLevel } from './sim-campaign';

describe('sim-campaign', () => {
  it('has an upgrade for every level after the first', () => {
    expect(BOT_UPGRADES).toHaveLength(CAMPAIGN.length - 1);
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
