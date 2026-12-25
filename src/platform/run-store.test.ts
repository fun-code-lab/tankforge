import { describe, expect, it } from 'vitest';
import {
  completeLevel,
  chooseUpgrade,
  startRun,
  upgradeOffers,
} from '../core/run/run';
import type { RunState } from '../core/run/run';
import {
  clearRun,
  decodeRun,
  loadBestScore,
  loadRun,
  saveBestScore,
  saveRun,
} from './run-store';
import { createStore } from './storage';

function memoryStore() {
  const data = new Map<string, string>();
  return createStore(
    () =>
      ({
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => void data.set(key, value),
        removeItem: (key: string) => void data.delete(key),
      }) as never,
  );
}

function advanced(): RunState {
  let run = startRun(12345, 2);
  for (let i = 0; i < 3; i++) {
    const done = completeLevel(run, {
      killPoints: 100,
      baseHp: 2,
      reserve: 3,
      steps: 500,
    });
    if (!done.ok) throw new Error(done.error);
    run = done.run;
    for (let p = 0; p < 2; p++) {
      const chosen = chooseUpgrade(run, p, upgradeOffers(run, p)[0]);
      if (!chosen.ok) throw new Error(chosen.error);
      run = chosen.run;
    }
  }
  return run;
}

describe('run store', () => {
  it('restores an identical run', () => {
    const store = memoryStore();
    const run = advanced();
    expect(run.level).toBe(3);
    expect(saveRun(run, store)).toBe('saved');
    expect(loadRun(store)).toEqual(run);
    clearRun(store);
    expect(loadRun(store)).toBeNull();
  });

  it('rejects runs with impossible values', () => {
    const good = JSON.parse(JSON.stringify(advanced())) as Record<
      string,
      unknown
    >;
    expect(decodeRun(good)).not.toBeNull();
    const bad: Record<string, unknown>[] = [
      { level: 18 },
      { level: -1 },
      { level: 1.5 },
      { playerCount: 3 },
      { playerCount: 1 },
      { seed: -1 },
      { seed: 2 ** 32 },
      { attempt: -1 },
      { reserve: 5 },
      { reserve: -1 },
      { score: 1e12 },
      { score: NaN },
      { steps: '5' },
      { phase: 'choosing' },
      { phase: 'victory' },
      { picks: ['armor', null] },
      { upgrades: [['armor'], ['nope']] },
      { upgrades: [['twinShot', 'twinShot'], []] },
      { upgrades: [['armor', 'armor', 'armor'], []] },
      { upgrades: [[]] },
      { upgrades: 'x' },
    ];
    for (const change of bad) {
      expect(
        decodeRun({ ...good, ...change }),
        JSON.stringify(change),
      ).toBeNull();
    }
    expect(decodeRun(null)).toBeNull();
    expect(decodeRun([])).toBeNull();
  });

  it('reads the twin shot of an earlier version as the triple shot', () => {
    const saved = { ...advanced(), upgrades: [['twinShot', 'armor'], []] };
    expect(decodeRun(saved)?.upgrades).toEqual([['tripleShot', 'armor'], []]);
  });

  it('keeps only the best score', () => {
    const store = memoryStore();
    expect(loadBestScore(store)).toBe(0);
    saveBestScore(500, store);
    saveBestScore(200, store);
    expect(loadBestScore(store)).toBe(500);
    expect(saveBestScore(-3, store)).toBe('unavailable');
    expect(loadBestScore(store)).toBe(500);
  });
});
