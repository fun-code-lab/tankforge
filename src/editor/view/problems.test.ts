import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../i18n/en';
import { es } from '../../i18n/es';
import { CAMPAIGN } from '../../../tests/support/campaign';
import {
  emptyDocument,
  fromLevel,
  placeBase,
  placePlayerSpawn,
  setEnemyCount,
  setName,
  paintCells,
} from '../model/document';
import type { EditorDocument } from '../model/document';
import {
  LiveValidation,
  PROBLEM_CODES,
  VALIDATION_DELAY_MS,
  checkDocument,
  problemFixKey,
  problemTextKey,
} from './problems';

afterEach(() => {
  vi.useRealTimers();
});

function complete(): EditorDocument {
  let doc = emptyDocument('Test');
  doc = placeBase(doc, { x: 17, y: 18 });
  doc = placePlayerSpawn(doc, 0, { x: 12, y: 18 });
  doc = placePlayerSpawn(doc, 1, { x: 22, y: 18 });
  return doc;
}

describe('editor problems', () => {
  it('has a text in both languages for every code', () => {
    const english: Record<string, string> = en;
    const spanish: Record<string, string> = es;
    for (const code of PROBLEM_CODES) {
      for (const key of [problemTextKey(code), problemFixKey(code)]) {
        expect(english[key], key).toBeTruthy();
        expect(spanish[key], key).toBeTruthy();
        expect(spanish[key], key).not.toBe(english[key]);
      }
    }
  });

  it('lists what is missing in an empty level, in order, as things to do', () => {
    const { entries, ok } = checkDocument(emptyDocument(''));
    expect(entries.map(({ code, kind }) => [code, kind])).toEqual([
      ['base', 'todo'],
      ['player1', 'todo'],
      ['player2', 'todo'],
      ['name', 'todo'],
    ]);
    expect(ok).toBe(false);
  });

  it('reports a complete level as ready', () => {
    const checks = checkDocument(complete());
    expect(checks.ok).toBe(true);
    expect(checks.entries.filter(({ kind }) => kind !== 'warning')).toEqual([]);
  });

  it('lists errors before warnings and locates them', () => {
    // A wall of steel along the whole row above the base, with the spawn on the other side.
    let doc = complete();
    const wall = Array.from({ length: 36 }, (_, x) => ({ x, y: 10 }));
    doc = paintCells(doc, wall, 'S');
    const checks = checkDocument(doc);
    const codes = checks.entries.map(({ code }) => code);
    expect(codes).toContain('unreachableBase');
    expect(checks.ok).toBe(false);
    const unreachable = checks.entries.find(
      ({ code }) => code === 'unreachableBase',
    );
    expect(unreachable?.cell).toEqual({ x: 0, y: 0 });
    const kinds = checks.entries.map(({ kind }) => kind);
    expect(kinds.map(rank)).toEqual([...kinds.map(rank)].sort());
  });

  it('flags an empty name and an empty roster on a complete level', () => {
    let doc = setName(complete(), '   ');
    doc = setEnemyCount(doc, 'raider', 0);
    const codes = checkDocument(doc).entries.map(({ code }) => code);
    expect(codes).toEqual(['name', 'emptyRoster']);
  });

  it('accepts every campaign level', () => {
    for (const level of CAMPAIGN) {
      expect(checkDocument(fromLevel(level)).ok).toBe(true);
    }
  });

  it('validates once after a burst of changes', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const validation = new LiveValidation(run);
    for (let change = 0; change < 30; change += 1) {
      validation.schedule();
      vi.advanceTimersByTime(VALIDATION_DELAY_MS - 50);
    }
    expect(run).not.toHaveBeenCalled();
    expect(validation.pending).toBe(true);
    vi.advanceTimersByTime(VALIDATION_DELAY_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(validation.pending).toBe(false);
    vi.advanceTimersByTime(10 * VALIDATION_DELAY_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('flushes at once and can be cancelled', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const validation = new LiveValidation(run);
    validation.schedule();
    validation.flush();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledTimes(1);
    validation.schedule();
    validation.cancel();
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

function rank(kind: string): number {
  return kind === 'todo' ? 0 : kind === 'error' ? 1 : 2;
}
