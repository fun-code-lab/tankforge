import { describe, expect, it } from 'vitest';
import { aLevel, prototypeLevel } from '../../../tests/support/level-builder';
import type { Cell } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from './types';
import type { Level } from './types';
import { validateLevel } from './validate';

/** A level with `tile` painted over every listed cell of an empty field. */
function paint(tile: string, cells: Cell[], overrides: Partial<Level> = {}) {
  const rows = Array.from({ length: FIELD_HEIGHT }, () =>
    Array.from({ length: FIELD_WIDTH }, () => '.'),
  );
  for (const { x, y } of cells) rows[y][x] = tile;
  return aLevel({ terrain: rows.map((row) => row.join('')), ...overrides });
}

const ring = () => ringAround({ x: 30, y: 9 });

/** The ring of cells around the 2×2 area at `corner`. */
function ringAround({ x, y }: Cell): Cell[] {
  const cells: Cell[] = [];
  for (let row = y - 1; row <= y + 2; row++) {
    for (let column = x - 1; column <= x + 2; column++) {
      if (row < y || row > y + 1 || column < x || column > x + 1)
        cells.push({ x: column, y: row });
    }
  }
  return cells;
}

function problemsOf(level: Level) {
  const result = validateLevel(level);
  return result.ok ? result.warnings : result.problems;
}

describe('reachability', () => {
  it('detects a base enclosed by steel or water', () => {
    for (const tile of ['S', 'W']) {
      const result = validateLevel(paint(tile, ring()));
      expect(result.ok, tile).toBe(false);
      if (result.ok) continue;
      expect(result.problems).toEqual([
        { code: 'unreachableBase', severity: 'error', cell: { x: 0, y: 0 } },
      ]);
    }
  });

  it('reports every enemy spawn without a route', () => {
    const level = paint('S', ring(), {
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
    });
    const result = validateLevel(level);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.map(({ cell }) => cell)).toEqual(level.enemySpawns);
  });

  it('counts bricks as passable', () => {
    const result = validateLevel(paint('B', ring()));
    expect(result.ok).toBe(true);
  });

  it('is not enough that a gap is one cell wide, since a tank is 2×2', () => {
    const cells = ring().filter(({ x, y }) => !(x === 29 && y === 9));
    const result = validateLevel(paint('S', cells));
    expect(result.ok).toBe(false);
  });

  it('warns about isolated players and an exposed base', () => {
    const enclosed = paint('S', ringAround({ x: 27, y: 6 }));
    expect(problemsOf(enclosed)).toEqual([
      { code: 'isolatedPlayer', severity: 'warning', cell: { x: 27, y: 6 } },
    ]);
    // A brick wall is no isolation: it can be shot away.
    expect(problemsOf(paint('B', ringAround({ x: 27, y: 6 })))).toEqual([]);

    const spawn = { x: 2, y: 9 };
    expect(problemsOf(paint('.', [], { enemySpawns: [spawn] }))).toEqual([
      { code: 'exposedBase', severity: 'warning', cell: spawn },
    ]);
    for (const tile of ['B', 'S']) {
      const covered = paint(tile, [{ x: 10, y: 10 }], { enemySpawns: [spawn] });
      expect(problemsOf(covered), tile).toEqual([]);
    }
  });

  it('keeps the prototype free of errors', () => {
    const result = validateLevel(prototypeLevel);
    expect(result.ok).toBe(true);
  });
});
