import { expect, test } from 'vitest';
import { FixedStepLoop } from './fixed-step';

test('runs 60 steps for one second in uneven frames', () => {
  const loop = new FixedStepLoop();
  let steps = 0;
  for (let index = 0; index < 20; index += 1) {
    for (const elapsedMs of [10.1, 13.2, 26.7]) {
      steps += loop.advance(elapsedMs).steps;
    }
  }
  expect(steps).toBe(60);
  expect(loop.advance(0)).toEqual({ steps: 0, alpha: 0 });
});

test('drops time beyond five steps', () => {
  const loop = new FixedStepLoop();
  expect(loop.advance(10)).toEqual({ steps: 0, alpha: 0.6 });
  expect(loop.advance(93)).toEqual({ steps: 5, alpha: 0 });
  expect(loop.advance(0)).toEqual({ steps: 0, alpha: 0 });
  expect(loop.advance(10)).toEqual({ steps: 0, alpha: 0.6 });
});

test('keeps the fraction of a step across frames for interpolation', () => {
  const loop = new FixedStepLoop();
  expect(loop.advance(5)).toEqual({ steps: 0, alpha: 0.3 });
  expect(loop.advance(20)).toEqual({ steps: 1, alpha: 0.5 });
  expect(loop.advance(25)).toEqual({ steps: 2, alpha: 0 });
});

test('rejects invalid frame deltas without changing the accumulator', () => {
  const loop = new FixedStepLoop();
  loop.advance(5);
  for (const elapsedMs of [-1, NaN, Infinity]) {
    expect(() => loop.advance(elapsedMs)).toThrow(RangeError);
  }
  expect(loop.advance(0)).toEqual({ steps: 0, alpha: 0.3 });
});
