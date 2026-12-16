import { describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../../tests/support/campaign';
import { LIBRARY_MAX_LEVELS } from '../core/balance';
import {
  emptyDocument,
  fromLevel,
  placeBase,
  placePlayerSpawn,
} from '../editor/model/document';
import type { EditorDocument } from '../editor/model/document';
import { LevelLibrary, decodeDocument } from './level-store';
import { KEY_PREFIX, createStore } from './storage';

function backing(options: { failWrites?: 'full' | 'blocked' } = {}) {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (options.failWrites === 'full') {
        throw new DOMException('quota', 'QuotaExceededError');
      }
      if (options.failWrites === 'blocked') throw new Error('blocked');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  } as unknown as Storage;
  return { data, store: createStore(() => storage) };
}

const KEY = `${KEY_PREFIX}levels`;

function playable(name: string): EditorDocument {
  return { ...fromLevel(CAMPAIGN[0]), name };
}

function draft(name: string): EditorDocument {
  let document = emptyDocument(name);
  document = placeBase(document, { x: 17, y: 17 });
  return document;
}

describe('level library', () => {
  it('saves, renames, duplicates and deletes', () => {
    const library = new LevelLibrary(backing().store);
    expect(library.list().entries).toEqual([]);

    const saved = library.save(playable('Alpha'));
    if (!saved.ok) throw new Error('save');
    expect(saved.entry.draft).toBe(false);
    expect(library.list().entries).toHaveLength(1);

    // Saving again over the same id replaces it instead of adding one.
    const again = library.save(playable('Alpha 2'), saved.entry.id);
    expect(again.ok).toBe(true);
    expect(library.list().entries.map((e) => e.document.name)).toEqual([
      'Alpha 2',
    ]);

    const renamed = library.rename(saved.entry.id, 'Beta');
    expect(renamed.ok).toBe(true);
    expect(library.get(saved.entry.id)?.document.name).toBe('Beta');
    expect(library.rename(saved.entry.id, '   ')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(library.rename('nope', 'x')).toEqual({
      ok: false,
      reason: 'missing',
    });

    const copy = library.duplicate(saved.entry.id, 'Beta (copy)');
    if (!copy.ok) throw new Error('duplicate');
    expect(copy.entry.id).not.toBe(saved.entry.id);
    expect(library.list().entries.map((e) => e.document.name)).toEqual([
      'Beta',
      'Beta (copy)',
    ]);
    expect(copy.entry.document.terrain).toEqual(saved.entry.document.terrain);

    expect(library.remove(saved.entry.id).ok).toBe(true);
    expect(library.list().entries.map((e) => e.id)).toEqual([copy.entry.id]);
    expect(library.remove(saved.entry.id)).toEqual({
      ok: false,
      reason: 'missing',
    });
  });

  it('keeps a level with errors as a draft and a clean one as playable', () => {
    const library = new LevelLibrary(backing().store);
    const incomplete = library.save(draft('Unfinished'));
    const finished = library.save(playable('Done'));
    if (!incomplete.ok || !finished.ok) throw new Error('save');
    expect(incomplete.entry.draft).toBe(true);
    expect(finished.entry.draft).toBe(false);
    expect(library.list().entries.map((e) => e.draft)).toEqual([true, false]);
  });

  it('stops at 50 levels with a clear message', () => {
    const library = new LevelLibrary(backing().store);
    for (let n = 0; n < LIBRARY_MAX_LEVELS; n += 1) {
      expect(library.save(playable(`Level ${String(n)}`)).ok).toBe(true);
    }
    expect(library.save(playable('One too many'))).toEqual({
      ok: false,
      reason: 'limit',
    });
    expect(library.duplicate(library.list().entries[0].id, 'x')).toEqual({
      ok: false,
      reason: 'limit',
    });
    expect(library.list().entries).toHaveLength(LIBRARY_MAX_LEVELS);
    // An existing level can still be saved over.
    const first = library.list().entries[0];
    expect(library.save(playable('Changed'), first.id).ok).toBe(true);
    expect(library.list().entries).toHaveLength(LIBRARY_MAX_LEVELS);
    // Deleting one makes room.
    library.remove(first.id);
    expect(library.save(playable('Fits now')).ok).toBe(true);
  });

  it('skips corrupt levels and keeps the rest', () => {
    const { data, store } = backing();
    const library = new LevelLibrary(store);
    const good = library.save(playable('Good'));
    if (!good.ok) throw new Error('save');
    const envelope = JSON.parse(data.get(KEY) ?? '') as {
      version: number;
      data: { levels: unknown[] };
    };
    const levels = envelope.data.levels as Record<string, unknown>[];
    const broken = structuredClone(levels[0]);
    broken.id = 'b';
    (broken.document as { terrain: string[] }).terrain[3] = 'x'.repeat(36);
    const lying = structuredClone(levels[0]);
    lying.id = 'c';
    (lying.document as { base: unknown }).base = null; // not playable, not a draft
    envelope.data.levels = [
      levels[0],
      broken,
      lying,
      'junk',
      { ...levels[0], id: 'd', draft: 'yes' },
      { ...levels[0] },
    ];
    data.set(KEY, JSON.stringify(envelope));

    const read = library.list();
    expect(read.entries.map((e) => e.document.name)).toEqual(['Good']);
    // The duplicated id counts too.
    expect(read.unreadable).toBe(5);
    // Nothing is deleted by reading.
    expect(
      (JSON.parse(data.get(KEY) ?? '') as typeof envelope).data.levels,
    ).toHaveLength(6);

    // Saving something writes only what could be read.
    expect(library.save(playable('New')).ok).toBe(true);
    expect(library.list()).toMatchObject({ unreadable: 0 });
    expect(library.list().entries).toHaveLength(2);
  });

  it('does not lose a level saved from another tab', () => {
    const { store } = backing();
    const tabA = new LevelLibrary(store);
    const tabB = new LevelLibrary(store);
    tabA.list();
    tabB.list();
    const fromA = tabA.save(playable('From A'));
    const fromB = tabB.save(playable('From B'));
    if (!fromA.ok || !fromB.ok) throw new Error('save');
    expect(fromA.entry.id).not.toBe(fromB.entry.id);
    // Tab A deletes its own level; B's survives.
    tabA.remove(fromA.entry.id);
    expect(tabA.list().entries.map((e) => e.document.name)).toEqual(['From B']);
    // Tab B renames a level that tab A deleted: reported, nothing resurrected.
    expect(tabB.rename(fromA.entry.id, 'Ghost').ok).toBe(false);
    expect(tabB.list().entries).toHaveLength(1);
  });

  it('reports a full or blocked storage and keeps what was there', () => {
    const { data, store } = backing();
    const library = new LevelLibrary(store);
    library.save(playable('Kept'));
    const before = data.get(KEY);
    const full = new LevelLibrary(
      createStore(
        () =>
          ({
            getItem: (key: string) => data.get(key) ?? null,
            setItem: () => {
              throw new DOMException('quota', 'QuotaExceededError');
            },
            removeItem: () => undefined,
          }) as unknown as Storage,
      ),
    );
    expect(full.save(playable('Nope'))).toEqual({ ok: false, reason: 'full' });
    expect(data.get(KEY)).toBe(before);
    const blocked = new LevelLibrary(backing({ failWrites: 'blocked' }).store);
    expect(blocked.save(playable('Nope'))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    const none = new LevelLibrary(createStore(() => null));
    expect(none.list().entries).toEqual([]);
    expect(none.save(playable('Nope')).ok).toBe(false);
  });

  it('cleans what it reads', () => {
    const base = playable('x');
    expect(decodeDocument({ ...base, name: 'A\u0000B' })?.name).toBe('AB');
    expect(decodeDocument({ ...base, maxAlive: 99 })).toBeNull();
    expect(decodeDocument({ ...base, roster: ['tank'] })).toBeNull();
    expect(
      decodeDocument({ ...base, enemySpawns: [{ x: 35, y: 0 }] }),
    ).toBeNull();
    expect(decodeDocument(null)).toBeNull();
    // A document without placements is readable (a draft).
    let blank = emptyDocument('Blank');
    blank = placePlayerSpawn(blank, 0, { x: 2, y: 2 });
    expect(decodeDocument(JSON.parse(JSON.stringify(blank)))).toEqual(blank);
  });
});
