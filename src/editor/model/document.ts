import { EDITOR_PACE_STEPS } from '../../core/balance';
import type { Cell } from '../../core/geometry';
import {
  FIELD_HEIGHT,
  FIELD_WIDTH,
  FOOTPRINT_SIZE,
} from '../../core/level/types';
import type { EnemyKind, Level, LevelValidation } from '../../core/level/types';
import { validateLevel } from '../../core/level/validate';

/** The five terrains, as the characters of a level's rows (SPEC FR-3). */
export type Tile = '.' | 'B' | 'S' | 'W' | 'F';

export type Pace = keyof typeof EDITOR_PACE_STEPS;

export const ENEMY_KINDS: readonly EnemyKind[] = [
  'raider',
  'hunter',
  'sniper',
  'runner',
  'rival',
  'butcher',
];
export const MIN_ENEMY_SPAWNS = 1;
export const MAX_ENEMY_SPAWNS = 6;
export const MAX_PER_KIND = 20;
export const MAX_ROSTER = 40;
export const MAX_NAME_LENGTH = 40;
export const MIN_MAX_ALIVE = 1;
export const MAX_MAX_ALIVE = 8;

const DEFAULT_ROSTER_SIZE = 6;
const DEFAULT_MAX_ALIVE = 3;

/**
 * A level being edited. Unlike a `Level` it can be incomplete (no base or
 * player spawn placed yet) or invalid; `toLevel` validates it. Documents are
 * immutable: every operation returns a new one, or the same object when
 * nothing changed, which is how callers tell that nothing happened.
 */
export interface EditorDocument {
  readonly name: string;
  readonly terrain: readonly string[];
  readonly base: Cell | null;
  readonly playerSpawns: readonly [Cell | null, Cell | null];
  readonly enemySpawns: readonly Cell[];
  readonly roster: readonly EnemyKind[];
  readonly maxAlive: number;
  readonly spawnIntervalSteps: number;
}

/** What `toLevel` still needs the author to place. */
export type Missing = 'base' | 'player1' | 'player2';

export type EnemyCounts = Readonly<Record<EnemyKind, number>>;

export function inField(cell: Cell): boolean {
  return (
    Number.isInteger(cell.x) &&
    Number.isInteger(cell.y) &&
    cell.x >= 0 &&
    cell.y >= 0 &&
    cell.x < FIELD_WIDTH &&
    cell.y < FIELD_HEIGHT
  );
}

/** Whether `cell` lies in the 2×2 area whose top-left cell is `origin`. */
export function inFootprint(origin: Cell, cell: Cell): boolean {
  return (
    cell.x >= origin.x &&
    cell.x < origin.x + FOOTPRINT_SIZE &&
    cell.y >= origin.y &&
    cell.y < origin.y + FOOTPRINT_SIZE
  );
}

function clampToField(cell: Cell): Cell {
  const clamp = (value: number, max: number) =>
    Math.min(Math.max(Math.trunc(value), 0), max);
  return {
    x: clamp(cell.x, FIELD_WIDTH - FOOTPRINT_SIZE),
    y: clamp(cell.y, FIELD_HEIGHT - FOOTPRINT_SIZE),
  };
}

function footprintsOverlap(a: Cell, b: Cell): boolean {
  return (
    Math.abs(a.x - b.x) < FOOTPRINT_SIZE && Math.abs(a.y - b.y) < FOOTPRINT_SIZE
  );
}

function emptyTerrain(): string[] {
  return Array.from({ length: FIELD_HEIGHT }, () => '.'.repeat(FIELD_WIDTH));
}

/**
 * Spreads the enemy types evenly along the roster: the n-th of `count` enemies
 * of a type sits at (2n + 1) / 2count of the way along. Ties go in the order of
 * `ENEMY_KINDS`, so the same counts always give the same order.
 */
export function spreadRoster(counts: EnemyCounts): EnemyKind[] {
  const entries: { kind: EnemyKind; rank: number; position: number }[] = [];
  for (const [rank, kind] of ENEMY_KINDS.entries()) {
    const count = counts[kind];
    for (let index = 0; index < count; index += 1) {
      entries.push({ kind, rank, position: (2 * index + 1) / (2 * count) });
    }
  }
  entries.sort((a, b) => a.position - b.position || a.rank - b.rank);
  return entries.map(({ kind }) => kind);
}

export function enemyCounts(document: EditorDocument): EnemyCounts {
  const counts = {
    raider: 0,
    hunter: 0,
    sniper: 0,
    runner: 0,
    rival: 0,
    butcher: 0,
  };
  for (const kind of document.roster) counts[kind] += 1;
  return counts;
}

/** A blank field with one enemy spawn and a small roster (FR-21). */
export function emptyDocument(name: string): EditorDocument {
  return {
    name: limitName(name),
    terrain: emptyTerrain(),
    base: null,
    playerSpawns: [null, null],
    enemySpawns: [{ x: 0, y: 0 }],
    roster: spreadRoster({
      raider: DEFAULT_ROSTER_SIZE,
      hunter: 0,
      sniper: 0,
      runner: 0,
      rival: 0,
      butcher: 0,
    }),
    maxAlive: DEFAULT_MAX_ALIVE,
    spawnIntervalSteps: EDITOR_PACE_STEPS.normal,
  };
}

/** Copies a valid level into a document, keeping its roster order. */
export function fromLevel(level: Level): EditorDocument {
  const [first, second] = level.playerSpawns;
  return {
    name: level.name,
    terrain: [...level.terrain],
    base: { ...level.base },
    playerSpawns: [{ ...first }, { ...second }],
    enemySpawns: level.enemySpawns.map((cell) => ({ ...cell })),
    roster: [...level.roster],
    maxAlive: level.maxAlive,
    spawnIntervalSteps: level.spawnIntervalSteps,
  };
}

export function missingParts(document: EditorDocument): Missing[] {
  const missing: Missing[] = [];
  if (!document.base) missing.push('base');
  if (!document.playerSpawns[0]) missing.push('player1');
  if (!document.playerSpawns[1]) missing.push('player2');
  return missing;
}

/**
 * Validates the draft with the same validator as every other level. An
 * incomplete draft is reported as a `schema` error without running it.
 */
export function toLevel(document: EditorDocument): LevelValidation {
  const { base, playerSpawns } = document;
  const [first, second] = playerSpawns;
  if (!base || !first || !second) {
    return { ok: false, problems: [{ code: 'schema', severity: 'error' }] };
  }
  return validateLevel({
    format: 'tankforge-level',
    version: 1,
    name: document.name.trim(),
    terrain: [...document.terrain],
    base: { ...base },
    playerSpawns: [{ ...first }, { ...second }],
    enemySpawns: document.enemySpawns.map((cell) => ({ ...cell })),
    roster: [...document.roster],
    maxAlive: document.maxAlive,
    spawnIntervalSteps: document.spawnIntervalSteps,
  });
}

/**
 * The one place that decides whether the level may be played and shared: the
 * draft is complete and `validateLevel` finds no error (warnings do not count).
 */
export function canPlay(document: EditorDocument): boolean {
  return toLevel(document).ok;
}

// ---------------------------------------------------------------- terrain

function tileAt(document: EditorDocument, cell: Cell): Tile | undefined {
  return document.terrain[cell.y]?.[cell.x] as Tile | undefined;
}

/**
 * Whether `tile` may be painted on `cell`. Under the base only empty ground
 * is allowed; under a spawn, anything a tank can drive over (SPEC §7.2).
 */
function canPaint(document: EditorDocument, cell: Cell, tile: Tile): boolean {
  if (tile === '.') return true;
  if (document.base && inFootprint(document.base, cell)) return false;
  if (tile === 'F') return true;
  const spawns = [...document.playerSpawns, ...document.enemySpawns];
  return !spawns.some((spawn) => spawn && inFootprint(spawn, cell));
}

function withTiles(
  terrain: readonly string[],
  changes: readonly (readonly [Cell, Tile])[],
): readonly string[] {
  let rows: string[] | undefined;
  for (const [cell, tile] of changes) {
    const row = (rows ?? terrain)[cell.y];
    if (row[cell.x] === tile) continue;
    rows ??= [...terrain];
    rows[cell.y] = row.slice(0, cell.x) + tile + row.slice(cell.x + 1);
  }
  return rows ?? terrain;
}

/** Paints `tile` on the given cells, skipping out-of-field and protected ones. */
export function paintCells(
  document: EditorDocument,
  cells: readonly Cell[],
  tile: Tile,
): EditorDocument {
  const changes = cells
    .filter((cell) => inField(cell) && canPaint(document, cell, tile))
    .map((cell) => [cell, tile] as const);
  const terrain = withTiles(document.terrain, changes);
  return terrain === document.terrain ? document : { ...document, terrain };
}

/** Empties the whole field; placements and settings stay. */
export function clearTerrain(document: EditorDocument): EditorDocument {
  return document.terrain.every((row) => !/[^.]/.test(row))
    ? document
    : { ...document, terrain: emptyTerrain() };
}

export function terrainAt(
  document: EditorDocument,
  cell: Cell,
): Tile | undefined {
  return inField(cell) ? tileAt(document, cell) : undefined;
}

// ------------------------------------------------------------- placements

function footprintCells(origin: Cell): Cell[] {
  const cells: Cell[] = [];
  for (let y = origin.y; y < origin.y + FOOTPRINT_SIZE; y += 1) {
    for (let x = origin.x; x < origin.x + FOOTPRINT_SIZE; x += 1) {
      cells.push({ x, y });
    }
  }
  return cells;
}

type Slot =
  | { kind: 'base' }
  | { kind: 'player'; index: 0 | 1 }
  | { kind: 'enemy'; index: number };

function sameSlot(a: Slot, b: Slot): boolean {
  if (a.kind === 'base') return b.kind === 'base';
  return a.kind === b.kind && a.index === b.index;
}

/** Everything placed, apart from the one slot being moved. */
function othersThan(document: EditorDocument, slot: Slot | null): Cell[] {
  const placed: [Slot, Cell | null][] = [
    [{ kind: 'base' }, document.base],
    [{ kind: 'player', index: 0 }, document.playerSpawns[0]],
    [{ kind: 'player', index: 1 }, document.playerSpawns[1]],
    ...document.enemySpawns.map((cell, index): [Slot, Cell] => [
      { kind: 'enemy', index },
      cell,
    ]),
  ];
  return placed.flatMap(([key, cell]) =>
    cell && !(slot && sameSlot(key, slot)) ? [cell] : [],
  );
}

function sameCell(a: Cell | null, b: Cell): boolean {
  return a !== null && a.x === b.x && a.y === b.y;
}

/** Clears the terrain a placement cannot stand on, within the same step. */
function clearedUnder(
  document: EditorDocument,
  origin: Cell,
  isBase: boolean,
): readonly string[] {
  const changes = footprintCells(origin)
    .filter((cell) => {
      const tile = tileAt(document, cell);
      return tile !== undefined && tile !== '.' && (isBase || tile !== 'F');
    })
    .map((cell) => [cell, '.'] as const);
  return withTiles(document.terrain, changes);
}

function place(
  document: EditorDocument,
  cell: Cell,
  slot: Slot | null,
): { cell: Cell; terrain: readonly string[] } | undefined {
  if (!Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return undefined;
  const origin = clampToField(cell);
  if (
    othersThan(document, slot).some((other) => footprintsOverlap(origin, other))
  ) {
    return undefined;
  }
  return {
    cell: origin,
    terrain: clearedUnder(document, origin, slot?.kind === 'base'),
  };
}

/**
 * Puts the base at `cell` (clamped so it fits). It is refused, and the
 * document returned unchanged, when it would overlap another placement.
 */
export function placeBase(
  document: EditorDocument,
  cell: Cell,
): EditorDocument {
  const placed = place(document, cell, { kind: 'base' });
  if (!placed || sameCell(document.base, placed.cell)) return document;
  return { ...document, base: placed.cell, terrain: placed.terrain };
}

export function placePlayerSpawn(
  document: EditorDocument,
  player: 0 | 1,
  cell: Cell,
): EditorDocument {
  const placed = place(document, cell, { kind: 'player', index: player });
  if (!placed || sameCell(document.playerSpawns[player], placed.cell)) {
    return document;
  }
  const playerSpawns: [Cell | null, Cell | null] = [...document.playerSpawns];
  playerSpawns[player] = placed.cell;
  return { ...document, playerSpawns, terrain: placed.terrain };
}

/** Adds an enemy spawn; refused beyond six or over another placement. */
export function addEnemySpawn(
  document: EditorDocument,
  cell: Cell,
): EditorDocument {
  if (document.enemySpawns.length >= MAX_ENEMY_SPAWNS) return document;
  const placed = place(document, cell, null);
  if (!placed) return document;
  return {
    ...document,
    enemySpawns: [...document.enemySpawns, placed.cell],
    terrain: placed.terrain,
  };
}

/** Removes an enemy spawn; the last one cannot be removed. */
export function removeEnemySpawn(
  document: EditorDocument,
  index: number,
): EditorDocument {
  if (
    document.enemySpawns.length <= MIN_ENEMY_SPAWNS ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= document.enemySpawns.length
  ) {
    return document;
  }
  return {
    ...document,
    enemySpawns: document.enemySpawns.filter((_, at) => at !== index),
  };
}

/** The index of the enemy spawn whose 2×2 area holds `cell`, or -1. */
export function enemySpawnAt(document: EditorDocument, cell: Cell): number {
  return document.enemySpawns.findIndex((spawn) => inFootprint(spawn, cell));
}

// --------------------------------------------------------------- settings

/** Drops control characters and cuts a name to 40 characters. */
export function limitName(name: string): string {
  return Array.from(name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ''))
    .slice(0, MAX_NAME_LENGTH)
    .join('');
}

/** Sets the name, dropping control characters and cutting it to 40 characters. */
export function setName(
  document: EditorDocument,
  name: string,
): EditorDocument {
  const limited = limitName(name);
  return limited === document.name ? document : { ...document, name: limited };
}

/**
 * Sets how many enemies of one type there are (0–20, 40 in all). The roster
 * order is then generated again by `spreadRoster`.
 */
export function setEnemyCount(
  document: EditorDocument,
  kind: EnemyKind,
  count: number,
): EditorDocument {
  const counts = enemyCounts(document);
  const others = MAX_ROSTER - (document.roster.length - counts[kind]);
  const next = Math.min(Math.max(Math.trunc(count), 0), MAX_PER_KIND, others);
  if (!Number.isFinite(next) || next === counts[kind]) return document;
  return { ...document, roster: spreadRoster({ ...counts, [kind]: next }) };
}

export function setMaxAlive(
  document: EditorDocument,
  maxAlive: number,
): EditorDocument {
  const next = Math.min(
    Math.max(Math.trunc(maxAlive), MIN_MAX_ALIVE),
    MAX_MAX_ALIVE,
  );
  return !Number.isFinite(next) || next === document.maxAlive
    ? document
    : { ...document, maxAlive: next };
}

export function setPace(document: EditorDocument, pace: Pace): EditorDocument {
  const steps = EDITOR_PACE_STEPS[pace];
  return steps === document.spawnIntervalSteps
    ? document
    : { ...document, spawnIntervalSteps: steps };
}

/** The editor pace that matches the document, or undefined for a custom interval. */
export function paceOf(document: EditorDocument): Pace | undefined {
  return (Object.keys(EDITOR_PACE_STEPS) as Pace[]).find(
    (pace) => EDITOR_PACE_STEPS[pace] === document.spawnIntervalSteps,
  );
}
