import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { CAMPAIGN_LEVELS } from '../balance';
import { createWorld } from '../sim/world';
import {
  abandonRun,
  chooseUpgrade,
  completeLevel,
  failLevel,
  retryLevel,
  startRun,
  upgradeOffers,
  worldConfigFor,
} from './run';
import type { RunState } from './run';

const result = { killPoints: 300, baseHp: 3, reserve: 1, steps: 100 };

function ok(outcome: ReturnType<typeof completeLevel>): RunState {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.run;
}

function pickAll(run: RunState): RunState {
  for (let player = 0; player < run.playerCount; player++) {
    run = ok(chooseUpgrade(run, player, upgradeOffers(run, player)[0]));
  }
  return run;
}

it('goes from level 1 to victory, choosing until nothing is left', () => {
  let run = startRun(7, 1);
  let choices = 0;
  for (let level = 0; level < CAMPAIGN_LEVELS - 1; level++) {
    run = ok(completeLevel(run, result));
    // The 16 stacks run out before the last level change.
    if (level < 16) {
      expect(run.phase).toBe('choosing');
      run = pickAll(run);
      choices++;
    }
    expect(run.phase).toBe('playing');
    expect(run.level).toBe(level + 1);
  }
  expect(choices).toBe(16);
  expect(run.upgrades[0]).toHaveLength(16);
  run = ok(completeLevel(run, result));
  expect(run.phase).toBe('victory');
  expect(run.score).toBe(18 * (300 + 500 + 750));
  expect(run.steps).toBe(1800);
  expect(completeLevel(run, result).ok).toBe(false);
});

it('waits for both players to choose', () => {
  let run = ok(completeLevel(startRun(3, 2), result));
  run = ok(chooseUpgrade(run, 1, upgradeOffers(run, 1)[0]));
  expect(run.phase).toBe('choosing');
  expect(run.level).toBe(0);
  expect(chooseUpgrade(run, 1, upgradeOffers(run, 1)[1]).ok).toBe(false);
  run = ok(chooseUpgrade(run, 0, upgradeOffers(run, 0)[0]));
  expect(run.phase).toBe('playing');
  expect(run.level).toBe(1);
  expect(run.upgrades.map((owned) => owned.length)).toEqual([1, 1]);
});

it('retry keeps upgrades, restores the reserve and resets the score', () => {
  let run = pickAll(ok(completeLevel(startRun(5, 2), result)));
  expect(run.reserve).toBe(1);
  run = ok(failLevel(run, 50));
  expect(run.phase).toBe('failed');
  const before = worldConfigFor(run, aLevel());
  run = ok(retryLevel(run));
  expect(run.phase).toBe('playing');
  expect(run.upgrades.map((owned) => owned.length)).toEqual([1, 1]);
  expect(run.reserve).toBe(4);
  expect(run.score).toBe(0);
  expect(run.attempt).toBe(1);
  expect(worldConfigFor(run, aLevel()).seed).not.toBe(before.seed);
  expect(startRun(5, 1).reserve).toBe(2);
});

it('carries the reserve over to the next level', () => {
  const run = pickAll(ok(completeLevel(startRun(9, 1), result)));
  const config = worldConfigFor(run, aLevel());
  expect(config.reserve).toBe(1);
  expect(config.players[0].upgrades).toEqual(run.upgrades[0]);
  expect(createWorld(config).reserve).toBe(1);
});

it('rejects an upgrade that was not offered', () => {
  const run = ok(completeLevel(startRun(2, 1), result));
  const offered = upgradeOffers(run, 0);
  const other = (
    [
      'ricochet',
      'tripleShot',
      'piercing',
      'explosive',
      'rapidFire',
      'engine',
      'armor',
      'shield',
    ] as const
  ).find((id) => !offered.includes(id));
  if (!other) throw new Error('every upgrade was offered');
  const rejected = chooseUpgrade(run, 0, other);
  expect(rejected.ok).toBe(false);
  expect(chooseUpgrade(run, 2, offered[0]).ok).toBe(false);
  expect(chooseUpgrade(startRun(2, 1), 0, offered[0]).ok).toBe(false);
  expect(run.picks).toEqual([null]);
});

it('rejects calls that do not fit the phase', () => {
  const run = startRun(1, 1);
  expect(retryLevel(run).ok).toBe(false);
  expect(abandonRun(run).ok).toBe(false);
  const failed = ok(failLevel(run));
  expect(failLevel(failed).ok).toBe(false);
  expect(completeLevel(failed, result).ok).toBe(false);
  expect(ok(abandonRun(failed)).phase).toBe('abandoned');
});

it('gives the same offers after serialising and restoring', () => {
  const run = ok(completeLevel(startRun(11, 2), result));
  const restored = JSON.parse(JSON.stringify(run)) as RunState;
  expect(restored).toEqual(run);
  for (const player of [0, 1]) {
    expect(upgradeOffers(restored, player)).toEqual(upgradeOffers(run, player));
    expect(upgradeOffers(run, player)).toHaveLength(3);
  }
  expect(upgradeOffers(run, 0)).not.toEqual(upgradeOffers(run, 1));
});
