import { overlaps } from '../geometry';
import type { Cell } from '../geometry';
import { checkReachability } from './reachability';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from './types';
import type { EnemyKind, Level, LevelValidation, Problem } from './types';

const LEVEL_FIELDS = [
  'format',
  'version',
  'name',
  'terrain',
  'base',
  'playerSpawns',
  'enemySpawns',
  'roster',
  'maxAlive',
  'spawnIntervalSteps',
] satisfies (keyof Level)[];

const SCHEMA: Problem = { code: 'schema', severity: 'error' };

function isRecord(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ownValue(object: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  return descriptor && Object.hasOwn(descriptor, 'value')
    ? descriptor.value
    : undefined;
}

function hasUnexpectedFields(
  object: object,
  fields: readonly string[],
): boolean {
  return Reflect.ownKeys(object).some(
    (key) => typeof key !== 'string' || !fields.includes(key),
  );
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function inRange(value: unknown, min: number, max: number): value is number {
  return isInteger(value) && value >= min && value <= max;
}

function validName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 80 &&
    value.trim() === value &&
    !/[\p{Cc}\p{Bidi_Control}]/u.test(value) &&
    Array.from(value).length <= 40
  );
}

function readCell(value: unknown, problems: Problem[]): Cell | undefined {
  if (!isRecord(value)) return undefined;
  if (hasUnexpectedFields(value, ['x', 'y'])) problems.push({ ...SCHEMA });

  const x = ownValue(value, 'x');
  const y = ownValue(value, 'y');
  return isInteger(x) && isInteger(y) ? { x, y } : undefined;
}

function readList<T>(
  value: unknown,
  min: number,
  max: number,
  readItem: (entry: unknown) => T | undefined,
  problems: Problem[],
): (T | undefined)[] {
  const length = Array.isArray(value) ? ownValue(value, 'length') : undefined;
  if (!inRange(length, 0, max) || !Array.isArray(value)) {
    problems.push({ ...SCHEMA });
    return [];
  }

  const fields = Array.from({ length }, (_, index) => String(index));
  if (length < min || hasUnexpectedFields(value, ['length', ...fields])) {
    problems.push({ ...SCHEMA });
  }
  return fields.map((field) => {
    const item = readItem(ownValue(value, field));
    if (item === undefined) problems.push({ ...SCHEMA });
    return item;
  });
}

function readRow(row: unknown): string | undefined {
  return typeof row === 'string' &&
    row.length === FIELD_WIDTH &&
    !/[^.BSWF]/.test(row)
    ? row
    : undefined;
}

function readEnemy(kind: unknown): EnemyKind | undefined {
  return kind === 'raider' ||
    kind === 'hunter' ||
    kind === 'sniper' ||
    kind === 'runner' ||
    kind === 'rival' ||
    kind === 'butcher'
    ? kind
    : undefined;
}

function checkPlacements(
  base: Cell | undefined,
  spawns: Cell[],
  terrain: (string | undefined)[],
  problems: Problem[],
): void {
  const placements = base ? [base, ...spawns] : spawns;
  const areas = placements.map((cell) => ({
    ...cell,
    width: FOOTPRINT_SIZE,
    height: FOOTPRINT_SIZE,
  }));
  for (const [index, cell] of placements.entries()) {
    const area = areas[index];
    for (let previous = 0; previous < index; previous += 1) {
      if (overlaps(area, areas[previous])) {
        problems.push({ code: 'overlap', severity: 'error', cell });
      }
    }
    if (
      cell.x < 0 ||
      cell.y < 0 ||
      cell.x > FIELD_WIDTH - FOOTPRINT_SIZE ||
      cell.y > FIELD_HEIGHT - FOOTPRINT_SIZE
    ) {
      problems.push({ code: 'outOfField', severity: 'error', cell });
      continue;
    }
    for (let y = cell.y; y < cell.y + FOOTPRINT_SIZE; y += 1) {
      for (let x = cell.x; x < cell.x + FOOTPRINT_SIZE; x += 1) {
        const tile = terrain[y]?.[x];
        if (
          tile !== undefined &&
          tile !== '.' &&
          (tile !== 'F' || cell === base)
        ) {
          problems.push({
            code: 'blockedSpawn',
            severity: 'error',
            cell: { x, y },
          });
        }
      }
    }
  }
}

function validate(input: unknown, problems: Problem[]): LevelValidation {
  if (!isRecord(input)) return { ok: false, problems: [{ ...SCHEMA }] };
  if (hasUnexpectedFields(input, LEVEL_FIELDS)) problems.push({ ...SCHEMA });
  if (ownValue(input, 'format') !== 'tankforge-level')
    problems.push({ ...SCHEMA });
  if (ownValue(input, 'version') !== 1) problems.push({ ...SCHEMA });

  const name = ownValue(input, 'name');
  const maxAlive = ownValue(input, 'maxAlive');
  const spawnIntervalSteps = ownValue(input, 'spawnIntervalSteps');
  const nameValid = validName(name);
  const maxAliveValid = inRange(maxAlive, 1, 8);
  const intervalValid = inRange(spawnIntervalSteps, 30, 600);
  if (!nameValid) problems.push({ ...SCHEMA });
  if (!maxAliveValid) problems.push({ ...SCHEMA });
  if (!intervalValid) problems.push({ ...SCHEMA });

  const terrain = readList(
    ownValue(input, 'terrain'),
    FIELD_HEIGHT,
    FIELD_HEIGHT,
    readRow,
    problems,
  );
  const base = readCell(ownValue(input, 'base'), problems);
  if (!base) problems.push({ ...SCHEMA });
  const readSpawn = (value: unknown) => readCell(value, problems);
  const [playerOne, playerTwo] = readList(
    ownValue(input, 'playerSpawns'),
    2,
    2,
    readSpawn,
    problems,
  );
  const enemySpawns = readList(
    ownValue(input, 'enemySpawns'),
    1,
    6,
    readSpawn,
    problems,
  ).filter((cell) => cell !== undefined);
  const rosterInput = ownValue(input, 'roster');
  if (Array.isArray(rosterInput) && ownValue(rosterInput, 'length') === 0) {
    problems.push({ code: 'emptyRoster', severity: 'error' });
  }
  const roster = readList(rosterInput, 0, 40, readEnemy, problems).filter(
    (kind) => kind !== undefined,
  );
  const counts = {
    raider: 0,
    hunter: 0,
    sniper: 0,
    runner: 0,
    rival: 0,
    butcher: 0,
  };
  for (const kind of roster) counts[kind] += 1;
  for (const count of Object.values(counts)) {
    if (count > 20) problems.push({ ...SCHEMA });
  }

  const playerSpawns = [playerOne, playerTwo].filter(
    (cell) => cell !== undefined,
  );
  checkPlacements(base, [...playerSpawns, ...enemySpawns], terrain, problems);

  if (
    problems.length > 0 ||
    !nameValid ||
    !maxAliveValid ||
    !intervalValid ||
    !base ||
    !playerOne ||
    !playerTwo
  ) {
    return { ok: false, problems };
  }

  const level: Level = {
    format: 'tankforge-level',
    version: 1,
    name,
    terrain: terrain.filter((row) => row !== undefined),
    base,
    playerSpawns: [playerOne, playerTwo],
    enemySpawns,
    roster,
    maxAlive,
    spawnIntervalSteps,
  };
  const found = checkReachability(level);
  const errors = found.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) return { ok: false, problems: errors };
  return {
    ok: true,
    level,
    warnings: found.filter(({ severity }) => severity === 'warning'),
  };
}

export function validateLevel(input: unknown): LevelValidation {
  const problems: Problem[] = [];
  try {
    return validate(input, problems);
  } catch {
    // Proxy traps can throw even when inspecting own property descriptors.
    return { ok: false, problems: [...problems, { ...SCHEMA }] };
  }
}
