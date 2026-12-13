import { expect, test } from 'vitest';
import { Rng } from './rng';

function sequence(rng: Rng): number[] {
  return Array.from({ length: 8 }, () => rng.nextUint32());
}

test('repeats the same sequence for the same seed', () => {
  const recorded = [
    3743546792, 1291034414, 3759184036, 643109791, 766231560, 4244750510,
    1726127304, 4225070207,
  ];
  expect(sequence(new Rng(42))).toEqual(recorded);
  expect(sequence(new Rng(42))).toEqual(recorded);
});

test('continues identically after copying its state', () => {
  const rng = new Rng(42);
  rng.nextUint32();
  rng.nextUint32();
  const state = structuredClone(rng.state);
  const restored = new Rng(state);
  const savedWords = { ...state };

  expect(sequence(restored)).toEqual(sequence(rng));
  expect(state).toEqual(savedWords);
});

test('forks independent sequences by label', () => {
  const rng = new Rng(42);
  const parentState = rng.state;
  const ai = sequence(rng.fork('ai'));
  const loot = sequence(rng.fork('loot'));
  const replay = new Rng(parentState);

  expect(ai).not.toEqual(loot);
  expect(ai).toEqual(sequence(replay.fork('ai')));
  expect(loot).toEqual(sequence(replay.fork('loot')));
  expect(rng.state).toEqual(parentState);
  expect(sequence(rng)).toEqual(sequence(new Rng(42)));
});

test('rejects draws in the uneven tail of a bounded integer range', () => {
  const rng = new Rng(42);
  expect(rng.int(2 ** 31 + 1)).toBe(1291034414);
  expect(rng.int(2 ** 32)).toBe(3759184036);
  expect(rng.int(1)).toBe(0);
});

test('uses bounded draws for chances and picks', () => {
  const rng = new Rng(42);
  expect(rng.chance(0, 3)).toBe(false);
  expect(rng.chance(3, 3)).toBe(true);
  expect(rng.chance(1, 5)).toBe(false);
  expect(rng.chance(2, 5)).toBe(true);
  expect(rng.pick(['first', 'second', 'third'])).toBe('first');
});

test('rejects invalid bounds, probabilities and empty picks', () => {
  const rng = new Rng(42);
  for (const bound of [0, -1, 1.5, NaN, 2 ** 32 + 1]) {
    expect(() => rng.int(bound)).toThrow(RangeError);
  }
  expect(() => rng.chance(-1, 3)).toThrow(RangeError);
  expect(() => rng.chance(4, 3)).toThrow(RangeError);
  expect(() => rng.chance(0, 0)).toThrow(RangeError);
  expect(() => rng.pick([])).toThrow(RangeError);
});
