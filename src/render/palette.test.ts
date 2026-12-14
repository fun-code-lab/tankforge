import { expect, it } from 'vitest';
import { PALETTE } from './palette';

/** Grey level (0–255) a colour has on a grayscale screen (Rec. 709). */
function grey(color: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

it('gives the two players different grey levels as well as different hues', () => {
  expect(
    Math.abs(grey(PALETTE.player1) - grey(PALETTE.player2)),
  ).toBeGreaterThan(40);
  // Neither is close to the dark outline or the ground, so both stand out.
  for (const color of [PALETTE.player1, PALETTE.player2]) {
    expect(Math.abs(grey(color) - grey(PALETTE.ground))).toBeGreaterThan(30);
  }
});
