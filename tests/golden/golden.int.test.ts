import { expect, test } from 'vitest';
import type { Direction } from '../../src/core/geometry';
import type { PlayerInput } from '../../src/core/sim/world';
import { decodeInputs, encodeInputs, splitAt } from './codec';
import { HASH_EVERY, loadGolden, replay } from './golden';

const { runs } = loadGolden();

const input = (move: Direction | null, fire: boolean): PlayerInput => ({
  move,
  fire,
});

test('replays every golden run to the same hashes', () => {
  expect(runs.length).toBeGreaterThanOrEqual(4);
  expect(new Set(runs.map((run) => run.level)).size).toBe(runs.length);
  for (const run of runs) {
    const result = replay(run);
    expect(result.hashes, `${run.name}: checkpoints`).toEqual(run.hashes);
    expect(result.steps, `${run.name}: steps`).toBe(run.steps);
    expect(result.status, `${run.name}: status`).toBe(run.status);
    expect(result.finalHash, `${run.name}: final hash`).toBe(run.finalHash);
    expect(run.hashes).toHaveLength(Math.floor(run.steps / HASH_EVERY));
  }
});

test('the golden runs cover one and two players and every kind of upgrade', () => {
  expect(runs.some((run) => run.players === 2)).toBe(true);
  const owned = new Set(runs.flatMap((run) => run.upgrades.flat()));
  expect(owned.size).toBe(8);
});

test('golden inputs survive encoding and decoding', () => {
  const steps: PlayerInput[][] = [
    ...Array.from({ length: 5 }, () => [input('up', true), input(null, false)]),
    ...Array.from({ length: 3 }, () => [
      input('left', false),
      input('down', true),
    ]),
  ];
  const text = encodeInputs(steps);
  expect(text).toBe('5xU1-0,3xL0D1');
  const runs = decodeInputs(text, 2);
  expect(
    runs.flatMap(({ steps: count, inputs }) =>
      Array.from({ length: count }, () => inputs),
    ),
  ).toEqual(steps);
  expect(splitAt(runs, 4).map((piece) => piece.steps)).toEqual([4, 1, 3]);
  expect(() => decodeInputs('5xU1', 2)).toThrow(RangeError);
  expect(() => decodeInputs('5xZ1-0', 2)).toThrow(RangeError);
});

test('a changed run does not replay to the stored hashes', () => {
  const run = runs[0];
  const tampered = { ...run, seed: run.seed + 1 };
  expect(replay(tampered).finalHash).not.toBe(run.finalHash);
});
