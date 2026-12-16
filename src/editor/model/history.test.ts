import { expect, test } from 'vitest';
import { Rng } from '../../core/rng';
import { emptyDocument, setEnemyCount, setMaxAlive } from './document';
import { History, HISTORY_LIMIT } from './history';
import { EditorSession } from './tools';
import type { EditorTool } from './tools';

test('undoes and redoes 100 steps and drops older ones', () => {
  const history = new History(0);
  for (let step = 1; step <= 150; step += 1) history.push(step);
  expect(HISTORY_LIMIT).toBe(100);

  let undone = 0;
  while (history.canUndo) {
    history.undo();
    undone += 1;
  }
  expect(undone).toBe(100);
  // Steps 1 to 50 were dropped: the oldest state kept is 50.
  expect(history.current).toBe(50);
  expect(history.undo()).toBe(50);

  let redone = 0;
  while (history.canRedo) {
    history.redo();
    redone += 1;
  }
  expect(redone).toBe(100);
  expect(history.current).toBe(150);
  expect(history.redo()).toBe(150);
});

test('forgets the redo steps when a new step is pushed', () => {
  const history = new History('a');
  history.push('b');
  history.push('c');
  history.undo();
  expect(history.canRedo).toBe(true);
  history.push('d');
  expect(history.canRedo).toBe(false);
  expect(history.undo()).toBe('b');
});

test('returns to the initial state after undoing 300 random operations in batches', () => {
  const rng = new Rng(20260101);
  const initial = emptyDocument('Seeded');
  const session = new EditorSession(initial);
  const tools: EditorTool[] = [
    'brick',
    'steel',
    'water',
    'forest',
    'erase',
    'base',
    'player1',
    'player2',
    'enemy',
  ];

  let operations = 0;
  let batches = 0;
  while (operations < 300) {
    const size = 3 + rng.int(6);
    session.setTool(rng.pick(tools));
    session.setBrush(rng.chance(1, 2) ? 1 : 2);
    session.pointerDown({ x: rng.int(36), y: rng.int(20) });
    for (let index = 1; index < size; index += 1) {
      session.pointerMove({ x: rng.int(36), y: rng.int(20) });
    }
    session.endStroke();
    operations += size;
    batches += 1;
    if (rng.chance(1, 4)) {
      session.apply((document) =>
        setEnemyCount(document, 'hunter', rng.int(21)),
      );
      session.apply((document) => setMaxAlive(document, 1 + rng.int(8)));
      batches += 2;
    }
  }
  expect(batches).toBeLessThanOrEqual(HISTORY_LIMIT);
  expect(session.document).not.toEqual(initial);

  const final = session.document;
  while (session.canUndo) session.undo();
  expect(session.document).toEqual(initial);

  while (session.canRedo) session.redo();
  expect(session.document).toEqual(final);
});
