import { describe, expect, it } from 'vitest';
import { DistanceField } from '../core/ai/navigation';
import type { Cell } from '../core/geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../core/level/types';
import type { Level } from '../core/level/types';
import { validateLevel } from '../core/level/validate';
import { Terrain, terrainFromRows } from '../core/sim/world';
import { CAMPAIGN, CAMPAIGN_DOCUMENTS } from '.';

/** Positions closer than this (cells, largest axis) to the base or a spawn are never blocked. */
const KEEP_CLEAR_CELLS = 4;
const MAX_LIKENESS = 0.6;
/** Fewest moves, ignoring walls, between an enemy spawn and the base. */
const MIN_SPAWN_MOVES = 24;

const levels = CAMPAIGN.map((level, index) => ({
  label: `${String(index + 1)} ${level.name}`,
  level,
}));

/** Largest axis between two footprint positions, in cells. */
function gap(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** Every enemy spawn still reaches the base; bricks count as passable. */
function everySpawnReachesBase(level: Level, terrain: Uint8Array): boolean {
  const field = new DistanceField(terrain, level.base, level.base);
  return level.enemySpawns.every((spawn) => field.distance(spawn) < Infinity);
}

/** The terrain with a tank parked at `cell`: its footprint blocks like steel. */
function withTankAt(terrain: Uint8Array, cell: Cell): Uint8Array {
  const blocked = terrain.slice();
  for (let dy = 0; dy < FOOTPRINT_SIZE; dy++) {
    for (let dx = 0; dx < FOOTPRINT_SIZE; dx++) {
      blocked[(cell.y + dy) * FIELD_WIDTH + cell.x + dx] = Terrain.steel;
    }
  }
  return blocked;
}

type Grid = readonly string[];

const mirrors: readonly ((rows: Grid) => Grid)[] = [
  (rows) => rows,
  (rows) => rows.map((row) => row.split('').reverse().join('')),
  (rows) => rows.toReversed(),
  (rows) => rows.toReversed().map((row) => row.split('').reverse().join('')),
];

/** Share of equal cells among those not empty in both. */
function likeness(a: Grid, b: Grid): number {
  let compared = 0;
  let equal = 0;
  for (let y = 0; y < FIELD_HEIGHT; y++) {
    for (let x = 0; x < FIELD_WIDTH; x++) {
      if (a[y][x] === '.' && b[y][x] === '.') continue;
      compared++;
      if (a[y][x] === b[y][x]) equal++;
    }
  }
  return compared === 0 ? 1 : equal / compared;
}

/** The terrain with the base, player spawns and enemy spawns drawn in. */
function layout(level: Level): Grid {
  const rows = level.terrain.map((row) => row.split(''));
  const mark = (cell: Cell, code: string) => {
    for (let dy = 0; dy < FOOTPRINT_SIZE; dy++) {
      for (let dx = 0; dx < FOOTPRINT_SIZE; dx++) {
        rows[cell.y + dy][cell.x + dx] = code;
      }
    }
  };
  mark(level.base, 'H');
  for (const cell of level.playerSpawns) mark(cell, 'P');
  for (const cell of level.enemySpawns) mark(cell, 'E');
  return rows.map((row) => row.join(''));
}

describe('campaign', () => {
  it('has eighteen levels', () => {
    expect(CAMPAIGN).toHaveLength(18);
    expect(new Set(CAMPAIGN.map(({ name }) => name)).size).toBe(18);
  });

  it.each(levels)('no enemy appears close to the base: $label', ({ level }) => {
    for (const { x, y } of level.enemySpawns)
      expect(
        Math.abs(x - level.base.x) + Math.abs(y - level.base.y),
      ).toBeGreaterThanOrEqual(MIN_SPAWN_MOVES);
  });

  it('every level validates without errors or warnings', () => {
    for (const [index, document] of CAMPAIGN_DOCUMENTS.entries()) {
      const result = validateLevel(document);
      expect(result, `level ${String(index + 1)}`).toMatchObject({
        ok: true,
        warnings: [],
      });
    }
  });

  it.each(levels)(
    'every level has two independent routes to the base: $label',
    ({ level }) => {
      const terrain = terrainFromRows(level.terrain);
      expect(everySpawnReachesBase(level, terrain)).toBe(true);
      const kept = [level.base, ...level.playerSpawns, ...level.enemySpawns];
      const cuts: Cell[] = [];
      for (let y = 0; y <= FIELD_HEIGHT - FOOTPRINT_SIZE; y++) {
        for (let x = 0; x <= FIELD_WIDTH - FOOTPRINT_SIZE; x++) {
          const cell = { x, y };
          if (kept.some((other) => gap(cell, other) <= KEEP_CLEAR_CELLS))
            continue;
          if (!everySpawnReachesBase(level, withTankAt(terrain, cell)))
            cuts.push(cell);
        }
      }
      expect(cuts).toEqual([]);
    },
  );

  it('every terrain type appears by level 4', () => {
    const tiles = new Set(
      CAMPAIGN.slice(0, 4).flatMap(({ terrain }) => terrain.join('').split('')),
    );
    for (const tile of ['B', 'S', 'W', 'F']) expect(tiles).toContain(tile);
  });

  it('no two levels are more than 60 percent alike', () => {
    const grids = CAMPAIGN.map(layout);
    for (let a = 0; a < grids.length; a++) {
      for (let b = a + 1; b < grids.length; b++) {
        for (const mirror of mirrors) {
          const share = likeness(grids[a], mirror(grids[b]));
          expect(
            share,
            `levels ${String(a + 1)} and ${String(b + 1)}`,
          ).toBeLessThanOrEqual(MAX_LIKENESS);
        }
      }
    }
  });
});
