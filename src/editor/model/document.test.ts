import { expect, test } from 'vitest';
import { CAMPAIGN } from '../../../tests/support/campaign';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../../core/level/types';
import {
  addEnemySpawn,
  clearTerrain,
  emptyDocument,
  enemyCounts,
  fromLevel,
  missingParts,
  paceOf,
  paintCells,
  placeBase,
  placePlayerSpawn,
  removeEnemySpawn,
  setEnemyCount,
  setMaxAlive,
  setName,
  setPace,
  spreadRoster,
  terrainAt,
  toLevel,
} from './document';
import type { EditorDocument } from './document';
import { EditorSession, lineCells } from './tools';

function placed(): EditorDocument {
  let document = emptyDocument('Draft');
  document = placeBase(document, { x: 30, y: 9 });
  document = placePlayerSpawn(document, 0, { x: 27, y: 6 });
  document = placePlayerSpawn(document, 1, { x: 27, y: 12 });
  return document;
}

function countCells(document: EditorDocument, tile: string): number {
  return document.terrain.join('').split(tile).length - 1;
}

test('paints strokes without gaps as one undo step', () => {
  const session = new EditorSession(placed());
  session.setTool('brick');
  session.pointerDown({ x: 2, y: 2 });
  // A fast pointer: far jumps between two events.
  session.pointerMove({ x: 20, y: 10 });
  session.pointerMove({ x: 4, y: 17 });
  session.endStroke();

  const stroke = [
    ...lineCells({ x: 2, y: 2 }, { x: 20, y: 10 }),
    ...lineCells({ x: 20, y: 10 }, { x: 4, y: 17 }),
  ];
  for (const cell of stroke) {
    expect(terrainAt(session.document, cell)).toBe('B');
  }
  // Consecutive cells touch (8-neighbourhood): no gaps.
  const line = lineCells({ x: 2, y: 2 }, { x: 20, y: 10 });
  for (let index = 1; index < line.length; index += 1) {
    expect(Math.abs(line[index].x - line[index - 1].x)).toBeLessThanOrEqual(1);
    expect(Math.abs(line[index].y - line[index - 1].y)).toBeLessThanOrEqual(1);
  }
  expect(countCells(session.document, 'B')).toBeGreaterThan(30);

  session.undo();
  expect(countCells(session.document, 'B')).toBe(0);
  expect(session.canUndo).toBe(false);
  session.redo();
  expect(terrainAt(session.document, { x: 20, y: 10 })).toBe('B');
});

test('paints with a brush of two cells and ignores cells outside the field', () => {
  const session = new EditorSession(emptyDocument('Draft'));
  session.setBrush(2);
  session.setTool('steel');
  session.pointerDown({ x: FIELD_WIDTH - 1, y: FIELD_HEIGHT - 1 });
  session.endStroke();
  expect(countCells(session.document, 'S')).toBe(1);
  session.pointerDown({ x: 5, y: 5 });
  session.endStroke();
  expect(countCells(session.document, 'S')).toBe(5);
  session.pointerDown({ x: -1, y: 3 });
  session.endStroke();
  expect(countCells(session.document, 'S')).toBe(5);
});

test('protects the base and spawns from solid terrain', () => {
  const document = placed();
  const painted = (tile: 'B' | 'S' | 'W' | 'F', x: number, y: number) =>
    terrainAt(paintCells(document, [{ x, y }], tile), { x, y });

  for (const tile of ['B', 'S', 'W', 'F'] as const) {
    expect(painted(tile, 30, 9)).toBe('.');
    expect(painted(tile, 31, 10)).toBe('.');
  }
  for (const tile of ['B', 'S', 'W'] as const) {
    expect(painted(tile, 27, 6)).toBe('.');
    expect(painted(tile, 28, 13)).toBe('.');
    expect(painted(tile, 0, 1)).toBe('.');
  }
  // Forest is allowed under a spawn, as the validator allows it.
  expect(painted('F', 27, 6)).toBe('F');
  expect(painted('B', 29, 9)).toBe('B');
  // A protected cell leaves the document untouched.
  expect(paintCells(document, [{ x: 30, y: 9 }], 'B')).toBe(document);
});

test('clears terrain under a placed base or spawn', () => {
  let document = emptyDocument('Draft');
  const field = [
    { x: 10, y: 10 },
    { x: 11, y: 10 },
    { x: 10, y: 11 },
    { x: 11, y: 11 },
  ];
  document = paintCells(document, field, 'B');
  document = paintCells(document, [{ x: 11, y: 11 }], 'F');

  const withBase = placeBase(document, { x: 10, y: 10 });
  expect(field.map((cell) => terrainAt(withBase, cell))).toEqual([
    '.',
    '.',
    '.',
    '.',
  ]);

  const withSpawn = placePlayerSpawn(document, 1, { x: 10, y: 10 });
  expect(field.map((cell) => terrainAt(withSpawn, cell))).toEqual([
    '.',
    '.',
    '.',
    'F',
  ]);
  const withEnemy = addEnemySpawn(document, { x: 10, y: 10 });
  expect(terrainAt(withEnemy, { x: 10, y: 10 })).toBe('.');

  // The same step: one undo restores both the terrain and the absence of a base.
  const session = new EditorSession(document);
  session.apply((current) => placeBase(current, { x: 10, y: 10 }));
  expect(session.document.base).toEqual({ x: 10, y: 10 });
  session.undo();
  expect(session.document).toBe(document);
});

test('keeps placements inside the field and apart from each other', () => {
  const document = placed();
  expect(placeBase(document, { x: 99, y: -4 }).base).toEqual({
    x: FIELD_WIDTH - 2,
    y: 0,
  });
  // Overlapping another placement is refused.
  expect(placeBase(document, { x: 27, y: 7 })).toBe(document);
  expect(addEnemySpawn(document, { x: 30, y: 9 })).toBe(document);
  // Moving a placement over its own old place is fine.
  expect(placeBase(document, { x: 31, y: 9 }).base).toEqual({ x: 31, y: 9 });
});

test('keeps between one and six enemy spawns', () => {
  let document = emptyDocument('Draft');
  expect(document.enemySpawns).toHaveLength(1);
  expect(removeEnemySpawn(document, 0)).toBe(document);

  for (let index = 1; index < 6; index += 1) {
    document = addEnemySpawn(document, { x: index * 4, y: 0 });
    expect(document.enemySpawns).toHaveLength(index + 1);
  }
  expect(addEnemySpawn(document, { x: 0, y: 10 })).toBe(document);

  while (document.enemySpawns.length > 1) {
    document = removeEnemySpawn(document, 0);
  }
  expect(document.enemySpawns).toEqual([{ x: 20, y: 0 }]);
  expect(removeEnemySpawn(document, 0)).toBe(document);
  expect(removeEnemySpawn(document, 7)).toBe(document);
});

test('adds and removes enemy spawns with the enemy tool', () => {
  const session = new EditorSession(emptyDocument('Draft'));
  session.setTool('enemy');
  session.pointerDown({ x: 10, y: 10 });
  session.pointerMove({ x: 20, y: 10 });
  session.endStroke();
  expect(session.document.enemySpawns).toEqual([
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ]);
  session.pointerDown({ x: 11, y: 11 });
  session.endStroke();
  expect(session.document.enemySpawns).toEqual([{ x: 0, y: 0 }]);
});

test('spreads enemy types evenly and deterministically', () => {
  expect(
    spreadRoster({
      raider: 4,
      hunter: 2,
      sniper: 0,
      runner: 0,
      rival: 0,
      butcher: 0,
    }),
  ).toEqual(['raider', 'hunter', 'raider', 'raider', 'hunter', 'raider']);
  const counts = {
    raider: 7,
    hunter: 5,
    sniper: 3,
    runner: 0,
    rival: 0,
    butcher: 0,
  };
  const order = spreadRoster(counts);
  expect(order).toHaveLength(15);
  expect(spreadRoster({ ...counts })).toEqual(order);
  expect(
    spreadRoster({
      sniper: 3,
      hunter: 5,
      raider: 7,
      runner: 0,
      rival: 0,
      butcher: 0,
    }),
  ).toEqual(order);
  // No kind is bunched: the first third holds at least one of each.
  expect(new Set(order.slice(0, 5))).toEqual(
    new Set(['raider', 'hunter', 'sniper']),
  );

  let document = emptyDocument('Draft');
  document = setEnemyCount(document, 'hunter', 3);
  document = setEnemyCount(document, 'sniper', 2);
  expect(enemyCounts(document)).toEqual({
    raider: 6,
    hunter: 3,
    sniper: 2,
    runner: 0,
    rival: 0,
    butcher: 0,
  });
  expect(document.roster).toEqual(
    spreadRoster({
      raider: 6,
      hunter: 3,
      sniper: 2,
      runner: 0,
      rival: 0,
      butcher: 0,
    }),
  );
});

test('limits the enemy counts to 20 each and 40 in all', () => {
  let document = emptyDocument('Draft');
  document = setEnemyCount(document, 'raider', 99);
  expect(enemyCounts(document).raider).toBe(20);
  document = setEnemyCount(document, 'hunter', 20);
  document = setEnemyCount(document, 'sniper', 5);
  expect(document.roster).toHaveLength(40);
  expect(enemyCounts(document).sniper).toBe(0);
  expect(setEnemyCount(document, 'raider', -3).roster).toHaveLength(20);
  expect(setEnemyCount(document, 'raider', 20)).toBe(document);
  expect(setEnemyCount(document, 'raider', Number.NaN)).toBe(document);
});

test('sets name, maximum alive and pace within their limits', () => {
  let document = emptyDocument('Draft');
  expect(paceOf(document)).toBe('normal');
  document = setPace(document, 'fast');
  expect(document.spawnIntervalSteps).toBe(75);
  expect(paceOf(document)).toBe('fast');
  expect(setPace(document, 'fast')).toBe(document);

  expect(setMaxAlive(document, 0).maxAlive).toBe(1);
  expect(setMaxAlive(document, 12).maxAlive).toBe(8);
  expect(setMaxAlive(document, 3)).toBe(document);

  expect(setName(document, 'x'.repeat(60)).name).toHaveLength(40);
  expect(setName(document, 'A\u0007B‮C').name).toBe('ABC');
});

test('reports what is still missing and validates the draft', () => {
  const document = emptyDocument('Draft');
  expect(missingParts(document)).toEqual(['base', 'player1', 'player2']);
  expect(toLevel(document).ok).toBe(false);

  const complete = placed();
  expect(missingParts(complete)).toEqual([]);
  expect(toLevel(complete).ok).toBe(true);

  const bad = paintCells(complete, [{ x: 0, y: 0 }], 'B');
  // The spawn at 0,0 is protected, so no overlap can be painted in.
  expect(bad).toBe(complete);
  expect(toLevel(setEnemyCount(complete, 'raider', 0)).ok).toBe(false);
  const padded = toLevel(setName(complete, '  Padded  '));
  expect(padded.ok && padded.level.name).toBe('Padded');
});

test('clears the field but keeps placements and settings', () => {
  const session = new EditorSession(placed());
  session.setTool('water');
  session.pointerDown({ x: 3, y: 3 });
  session.endStroke();
  session.clear();
  expect(countCells(session.document, 'W')).toBe(0);
  expect(session.document.base).toEqual({ x: 30, y: 9 });
  session.clear();
  expect(clearTerrain(session.document)).toBe(session.document);
  session.undo();
  expect(countCells(session.document, 'W')).toBe(1);
});

test('converts to a level and back without changes', () => {
  expect(CAMPAIGN).toHaveLength(13);
  for (const level of CAMPAIGN) {
    const document = fromLevel(level);
    const result = toLevel(document);
    expect(result.ok).toBe(true);
    if (!result.ok) continue;
    expect(result.level).toEqual(level);
    expect(fromLevel(result.level)).toEqual(document);
    // A copy: editing the document does not touch the level.
    paintCells(document, [{ x: 5, y: 5 }], 'S');
    expect(level.terrain).toEqual(result.level.terrain);
  }
});

test('keeps the roster order of an opened level until a count changes', () => {
  const level = CAMPAIGN[4];
  const document = fromLevel(level);
  expect(document.roster).toEqual(level.roster);
  expect(setEnemyCount(document, 'raider', enemyCounts(document).raider)).toBe(
    document,
  );
  const changed = setEnemyCount(document, 'hunter', 1);
  expect(changed.roster).toEqual(
    spreadRoster({ ...enemyCounts(document), hunter: 1 }),
  );
});
