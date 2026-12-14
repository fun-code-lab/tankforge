import type { Direction } from '../../src/core/geometry';
import type { PlayerInput } from '../../src/core/sim/world';

/**
 * Golden-run inputs as text: "input × steps". Each token is `<count>x<code>`
 * and the code has two characters per player: a direction letter (`U`, `D`,
 * `L`, `R`, or `-` for none) and `1` when fire is held, else `0`.
 * Example: `120xR1-0,30x-0U1` is 120 steps of player 1 moving right and firing
 * (player 2 idle), then 30 steps of player 1 idle and player 2 moving up and
 * firing. Tokens are separated by commas.
 */
const MOVE_CODES: Readonly<Record<Direction, string>> = {
  up: 'U',
  down: 'D',
  left: 'L',
  right: 'R',
};
const MOVE_BY_CODE: Readonly<Record<string, Direction | null>> = {
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
  '-': null,
};

export interface InputRun {
  steps: number;
  inputs: PlayerInput[];
}

function codeOf(inputs: readonly PlayerInput[]): string {
  return inputs
    .map(
      ({ move, fire }) => `${move ? MOVE_CODES[move] : '-'}${fire ? '1' : '0'}`,
    )
    .join('');
}

/** Compresses one input per step into runs of equal inputs. */
export function encodeInputs(
  steps: readonly (readonly PlayerInput[])[],
): string {
  const tokens: string[] = [];
  let code = '';
  let count = 0;
  for (const inputs of steps) {
    const next = codeOf(inputs);
    if (next === code) {
      count++;
      continue;
    }
    if (count > 0) tokens.push(`${String(count)}x${code}`);
    code = next;
    count = 1;
  }
  if (count > 0) tokens.push(`${String(count)}x${code}`);
  return tokens.join(',');
}

/** The runs of equal inputs in an encoded string. */
export function decodeInputs(text: string, players: number): InputRun[] {
  if (text === '') return [];
  return text.split(',').map((token) => {
    const match = /^(\d+)x([UDLR-][01]){1,2}$/.exec(token);
    if (!match || token.length - token.indexOf('x') - 1 !== 2 * players)
      throw new RangeError(`Bad input token "${token}"`);
    const code = token.slice(token.indexOf('x') + 1);
    const inputs: PlayerInput[] = [];
    for (let player = 0; player < players; player++) {
      const move = MOVE_BY_CODE[code[2 * player]];
      inputs.push({ move, fire: code[2 * player + 1] === '1' });
    }
    return { steps: Number(match[1]), inputs };
  });
}

/** Splits runs so that none crosses a multiple of `every` steps. */
export function splitAt(runs: readonly InputRun[], every: number): InputRun[] {
  const pieces: InputRun[] = [];
  let done = 0;
  for (const run of runs) {
    let left = run.steps;
    while (left > 0) {
      const piece = Math.min(left, every - (done % every));
      pieces.push({ steps: piece, inputs: run.inputs });
      done += piece;
      left -= piece;
    }
  }
  return pieces;
}
