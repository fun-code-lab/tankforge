import { expect, test } from 'vitest';
import { aLevel, prototypeLevel } from '../../../tests/support/level-builder';
import { Rng } from '../rng';
import { FIELD_HEIGHT, FIELD_WIDTH } from './types';
import type { Level, Problem } from './types';
import { validateLevel } from './validate';

function paint(level: Level, x: number, y: number, tile: string): void {
  const row = level.terrain[y];
  level.terrain[y] = row.slice(0, x) + tile + row.slice(x + 1);
}

test('accepts the prototype level', () => {
  expect(validateLevel(prototypeLevel)).toEqual({
    ok: true,
    level: prototypeLevel,
    warnings: [],
  });
  expect(new Set(prototypeLevel.terrain.join(''))).toEqual(new Set('.BSWF'));
  expect(prototypeLevel.enemySpawns).toHaveLength(2);
  expect(prototypeLevel.roster).toEqual(
    Array.from({ length: 10 }, () => 'raider'),
  );
  expect(prototypeLevel.base.x).toBeGreaterThan(FIELD_WIDTH / 2);
});

const problemCases: {
  code: Problem['code'];
  overrides: Partial<Level>;
  cell?: Problem['cell'];
}[] = [
  { code: 'schema', overrides: { maxAlive: 9 } },
  {
    code: 'overlap',
    overrides: { enemySpawns: [{ x: 31, y: 10 }] },
    cell: { x: 31, y: 10 },
  },
  {
    code: 'blockedSpawn',
    overrides: {
      terrain: ['.B' + '.'.repeat(34), ...aLevel().terrain.slice(1)],
    },
    cell: { x: 1, y: 0 },
  },
  {
    code: 'outOfField',
    overrides: { base: { x: 35, y: 18 } },
    cell: { x: 35, y: 18 },
  },
  { code: 'emptyRoster', overrides: { roster: [] } },
];

test.each(problemCases)(
  'reports each problem code ($code)',
  ({ code, overrides, cell }) => {
    expect(validateLevel(aLevel(overrides))).toEqual({
      ok: false,
      problems: [{ code, severity: 'error', ...(cell && { cell }) }],
    });
  },
);

test('reports independent schema and placement problems together', () => {
  const level = aLevel({
    maxAlive: 0,
    spawnIntervalSteps: 601,
    playerSpawns: [
      { x: -1, y: 0 },
      { x: 27, y: 12 },
    ],
    enemySpawns: [{ x: 31, y: 10 }],
    roster: [],
  });
  paint(level, 30, 9, 'F');
  const result = validateLevel(level);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.problems.map(({ code }) => code).sort()).toEqual(
    [
      'schema',
      'schema',
      'outOfField',
      'overlap',
      'blockedSpawn',
      'emptyRoster',
    ].sort(),
  );
});

test('rejects unknown fields and wrong types', () => {
  const level = aLevel();
  const invalidFields: [string, unknown][] = [
    ['extra', true],
    ['format', 'other'],
    ['version', '1'],
    ['version', 2],
    ['name', []],
    ['name', ''],
    ['name', ' untrimmed'],
    ['name', 'x'.repeat(41)],
    ['terrain', level.terrain.slice(1)],
    ['terrain', [...level.terrain, level.terrain[0]]],
    ['terrain', ['.'.repeat(35) + '\n', ...level.terrain.slice(1)]],
    ['terrain', ['.'.repeat(35), ...level.terrain.slice(1)]],
    ['terrain', [5, ...level.terrain.slice(1)]],
    ['base', { x: '30', y: 9 }],
    ['base', { x: 30, y: 9.5 }],
    ['base', { x: 30, y: 9, z: 0 }],
    ['base', { y: 9 }],
    ['base', null],
    ['playerSpawns', [{ x: 27, y: 6 }]],
    ['enemySpawns', []],
    ['enemySpawns', Array.from({ length: 7 }, () => ({ x: 0, y: 0 }))],
    ['roster', ['unknown']],
    ['roster', Object.assign(['raider'], { extra: true })],
    ['roster', Array.from({ length: 21 }, () => 'raider')],
    [
      'roster',
      Array.from(
        { length: 41 },
        (_, index) => ['raider', 'hunter', 'sniper'][index % 3],
      ),
    ],
    ['maxAlive', 1.5],
    ['maxAlive', NaN],
    ['spawnIntervalSteps', 29],
    ['spawnIntervalSteps', Infinity],
  ];
  for (const [field, value] of invalidFields) {
    const result = validateLevel({ ...level, [field]: value });
    expect(
      result.ok ? [] : result.problems.map(({ code }) => code),
      field,
    ).toContain('schema');
  }
  for (const field of Object.keys(level)) {
    const input = { ...level };
    Reflect.deleteProperty(input, field);
    const result = validateLevel(input);
    expect(
      result.ok ? [] : result.problems.map(({ code }) => code),
      field,
    ).toContain('schema');
  }
});

test('rejects names with control or bidi characters', () => {
  for (const character of [
    '\u0000',
    '\n',
    '\u007f',
    '\u0085',
    '\u061c',
    '\u200f',
    '\u202e',
    '\u2066',
  ]) {
    expect(validateLevel(aLevel({ name: `East${character}West` }))).toEqual({
      ok: false,
      problems: [{ code: 'schema', severity: 'error' }],
    });
  }
});

test('accepts inclusive bounds, forest spawns and touching footprints', () => {
  const level = aLevel({
    name: '🚜'.repeat(40),
    base: { x: FIELD_WIDTH - 2, y: FIELD_HEIGHT - 2 },
    playerSpawns: [
      { x: FIELD_WIDTH - 4, y: FIELD_HEIGHT - 2 },
      { x: 0, y: 2 },
    ],
    enemySpawns: Array.from({ length: 6 }, (_, index) => ({
      x: index * 2,
      y: 0,
    })),
    roster: Array.from({ length: 40 }, (_, index) =>
      index % 2 === 0 ? 'hunter' : 'sniper',
    ),
    maxAlive: 8,
    spawnIntervalSteps: 600,
  });
  paint(level, 1, 1, 'F');
  paint(level, 1, 3, 'F');
  expect(validateLevel(level)).toEqual({ ok: true, level, warnings: [] });
  expect(validateLevel(aLevel({ name: 'X', spawnIntervalSteps: 30 })).ok).toBe(
    true,
  );
});

test('returns a detached copy of every array and coordinate', () => {
  const input = aLevel();
  const result = validateLevel(input);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const level = result.level;
  expect(level).toEqual(input);
  expect(level).not.toBe(input);
  expect(level.terrain).not.toBe(input.terrain);
  expect(level.roster).not.toBe(input.roster);
  expect(level.base).not.toBe(input.base);
  expect(level.playerSpawns).not.toBe(input.playerSpawns);
  expect(level.playerSpawns[0]).not.toBe(input.playerSpawns[0]);
  expect(level.playerSpawns[1]).not.toBe(input.playerSpawns[1]);
  expect(level.enemySpawns).not.toBe(input.enemySpawns);
  expect(level.enemySpawns[0]).not.toBe(input.enemySpawns[0]);
});

test('rejects inherited fields, sparse arrays and accessors without reading them', () => {
  const level = aLevel();
  const inherited: unknown = Object.create(level);
  const sparse = [...level.terrain];
  Reflect.deleteProperty(sparse, 0);
  Object.setPrototypeOf(sparse, { 0: level.terrain[0] });
  let getterCalls = 0;
  const accessor = Object.defineProperty(aLevel(), 'name', {
    get() {
      getterCalls += 1;
      return level.name;
    },
  });
  expect(validateLevel(inherited).ok).toBe(false);
  expect(validateLevel({ ...level, terrain: sparse }).ok).toBe(false);
  expect(validateLevel(accessor).ok).toBe(false);
  expect(getterCalls).toBe(0);
});

test('never throws', () => {
  const level = aLevel();
  const protoKey: unknown = JSON.parse('{"__proto__":{"polluted":true}}');
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const trap = new Proxy(aLevel(), {
    getOwnPropertyDescriptor() {
      throw new Error('inaccessible descriptor');
    },
  });
  const hugeList: unknown[] = [];
  hugeList.length = 2 ** 32 - 1;
  const garbage = [
    null,
    [],
    { base: { x: { nested: [[]] }, y: [] }, playerSpawns: [null, []] },
    aLevel({ maxAlive: Number.MAX_VALUE }),
    aLevel({ base: { x: Number.MAX_VALUE, y: -Number.MAX_VALUE } }),
    protoKey,
    Object.defineProperty(aLevel(), '__proto__', { value: {} }),
    { ...level, terrain: hugeList },
    revoked.proxy,
    trap,
  ];
  for (const input of garbage) expect(validateLevel(input).ok).toBe(false);

  const rng = new Rng(0xa17e);
  for (let iteration = 0; iteration < 500; iteration += 1) {
    const input = { ...aLevel() };
    const field = rng.pick(Object.keys(input));
    Reflect.set(
      input,
      field,
      rng.pick([...garbage, { x: rng.int(36), y: rng.int(20) }]),
    );
    expect(typeof validateLevel(input).ok).toBe('boolean');
  }
});
