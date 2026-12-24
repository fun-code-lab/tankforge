import { LIBRARY_MAX_LEVELS } from '../core/balance';
import type { Cell } from '../core/geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../core/level/types';
import type { EnemyKind } from '../core/level/types';
import {
  MAX_MAX_ALIVE,
  MAX_ENEMY_SPAWNS,
  MAX_ROSTER,
  MIN_MAX_ALIVE,
  canPlay,
  limitName,
  setName,
} from '../editor/model/document';
import type { EditorDocument } from '../editor/model/document';
import { createStore, isIntInRange, isRecord, store } from './storage';
import type { Store, WriteResult } from './storage';

const MAX_ID_LENGTH = 12;
const MIN_INTERVAL = 30;
const MAX_INTERVAL = 600;
const ENEMY_KINDS: readonly string[] = [
  'raider',
  'hunter',
  'sniper',
  'runner',
  'rival',
  'butcher',
];

/** A saved level. `draft` means it has problems and cannot be played yet. */
export interface LibraryEntry {
  readonly id: string;
  readonly draft: boolean;
  readonly document: EditorDocument;
}

export interface LibraryContents {
  readonly entries: readonly LibraryEntry[];
  /** Levels in storage that could not be read and are left out. */
  readonly unreadable: number;
}

export type LibraryFailure =
  'limit' | 'full' | 'unavailable' | 'missing' | 'invalid';

export type LibraryResult =
  | { readonly ok: true; readonly entry: LibraryEntry }
  | { readonly ok: false; readonly reason: LibraryFailure };

function decodeCell(value: unknown): Cell | null {
  if (!isRecord(value)) return null;
  const { x, y } = value;
  if (!isIntInRange(x, 0, FIELD_WIDTH - FOOTPRINT_SIZE)) return null;
  if (!isIntInRange(y, 0, FIELD_HEIGHT - FOOTPRINT_SIZE)) return null;
  return { x, y };
}

function decodeOptionalCell(value: unknown): Cell | null | undefined {
  if (value === null) return null;
  return decodeCell(value) ?? undefined;
}

/** The shape of a document, checked field by field. Nothing is trusted. */
export function decodeDocument(value: unknown): EditorDocument | null {
  if (!isRecord(value)) return null;
  const { name, terrain, base, playerSpawns, enemySpawns, roster } = value;
  if (typeof name !== 'string') return null;
  if (!Array.isArray(terrain) || terrain.length !== FIELD_HEIGHT) return null;
  const rows = terrain as unknown[];
  const pattern = new RegExp(`^[.BSWF]{${String(FIELD_WIDTH)}}$`, 'u');
  if (!rows.every((row) => typeof row === 'string' && pattern.test(row))) {
    return null;
  }
  const decodedBase = decodeOptionalCell(base);
  if (decodedBase === undefined) return null;
  if (!Array.isArray(playerSpawns) || playerSpawns.length !== 2) return null;
  const first = decodeOptionalCell((playerSpawns as unknown[])[0]);
  const second = decodeOptionalCell((playerSpawns as unknown[])[1]);
  if (first === undefined || second === undefined) return null;
  if (
    !Array.isArray(enemySpawns) ||
    enemySpawns.length < 1 ||
    enemySpawns.length > MAX_ENEMY_SPAWNS
  ) {
    return null;
  }
  const spawns: Cell[] = [];
  for (const raw of enemySpawns as unknown[]) {
    const cell = decodeCell(raw);
    if (!cell) return null;
    spawns.push(cell);
  }
  if (!Array.isArray(roster) || roster.length > MAX_ROSTER) return null;
  const kinds = roster as unknown[];
  if (!kinds.every((kind) => ENEMY_KINDS.includes(kind as string))) return null;
  if (!isIntInRange(value.maxAlive, MIN_MAX_ALIVE, MAX_MAX_ALIVE)) return null;
  if (!isIntInRange(value.spawnIntervalSteps, MIN_INTERVAL, MAX_INTERVAL)) {
    return null;
  }
  return {
    name: limitName(name),
    terrain: rows as string[],
    base: decodedBase,
    playerSpawns: [first, second],
    enemySpawns: spawns,
    roster: kinds as EnemyKind[],
    maxAlive: value.maxAlive,
    spawnIntervalSteps: value.spawnIntervalSteps,
  };
}

function decodeEntry(value: unknown): LibraryEntry | null {
  if (!isRecord(value)) return null;
  const { id, draft } = value;
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    id.length > MAX_ID_LENGTH ||
    !/^[0-9a-z]+$/u.test(id)
  ) {
    return null;
  }
  if (typeof draft !== 'boolean') return null;
  const document = decodeDocument(value.document);
  if (!document) return null;
  // A level marked as playable must really be playable.
  if (!draft && !canPlay(document)) return null;
  return { id, draft, document };
}

/** Each level is checked on its own: a bad one is counted and left out. */
export function decodeLibrary(value: unknown): LibraryContents | null {
  if (!isRecord(value) || !Array.isArray(value.levels)) return null;
  const entries: LibraryEntry[] = [];
  const seen = new Set<string>();
  let unreadable = 0;
  for (const raw of value.levels as unknown[]) {
    const entry = decodeEntry(raw);
    if (!entry || seen.has(entry.id) || entries.length >= LIBRARY_MAX_LEVELS) {
      unreadable += 1;
      continue;
    }
    seen.add(entry.id);
    entries.push(entry);
  }
  return { entries, unreadable };
}

function nextId(entries: readonly LibraryEntry[]): string {
  let highest = 0;
  for (const { id } of entries) {
    const number = Number.parseInt(id, 36);
    if (Number.isFinite(number)) highest = Math.max(highest, number);
  }
  return (highest + 1).toString(36);
}

function failure(result: WriteResult): LibraryFailure {
  return result === 'full' ? 'full' : 'unavailable';
}

/**
 * The levels saved on this device. Every change reads the storage again just
 * before writing, so a second tab never has its levels erased by the first.
 */
export class LevelLibrary {
  constructor(private readonly storage: Store = store) {}

  list(): LibraryContents {
    return (
      this.storage.read('levels', decodeLibrary) ?? {
        entries: [],
        unreadable: 0,
      }
    );
  }

  get(id: string): LibraryEntry | undefined {
    return this.list().entries.find((entry) => entry.id === id);
  }

  /**
   * Saves `document`: over the level `id` when it still exists, else as a new
   * one. A level with errors is kept as a draft. Saving also drops the levels
   * that could not be read, which is the first time anything is deleted.
   */
  save(document: EditorDocument, id?: string): LibraryResult {
    return this.change((entries) => {
      const entry: LibraryEntry = {
        id: id ?? '',
        draft: !canPlay(document),
        document,
      };
      const at = id === undefined ? -1 : entries.findIndex((e) => e.id === id);
      if (at >= 0) {
        const next = [...entries];
        next[at] = { ...entry, id: entries[at].id };
        return { entries: next, entry: next[at] };
      }
      return this.append(entries, entry);
    });
  }

  rename(id: string, name: string): LibraryResult {
    return this.change((entries) => {
      const at = entries.findIndex((entry) => entry.id === id);
      if (at < 0) return 'missing';
      const document = setName(entries[at].document, name);
      if (document.name.trim().length === 0) return 'invalid';
      const next = [...entries];
      next[at] = { ...entries[at], document };
      return { entries: next, entry: next[at] };
    });
  }

  /** A copy at the end of the list, called `name`. */
  duplicate(id: string, name: string): LibraryResult {
    return this.change((entries) => {
      const original = entries.find((entry) => entry.id === id);
      if (!original) return 'missing';
      const document = setName(original.document, name);
      if (document.name.trim().length === 0) return 'invalid';
      return this.append(entries, {
        id: '',
        draft: original.draft,
        document,
      });
    });
  }

  remove(id: string): LibraryResult {
    return this.change((entries) => {
      const found = entries.find((entry) => entry.id === id);
      if (!found) return 'missing';
      return {
        entries: entries.filter((entry) => entry !== found),
        entry: found,
      };
    });
  }

  private append(
    entries: readonly LibraryEntry[],
    entry: LibraryEntry,
  ): { entries: LibraryEntry[]; entry: LibraryEntry } | 'limit' {
    if (entries.length >= LIBRARY_MAX_LEVELS) return 'limit';
    const added = { ...entry, id: nextId(entries) };
    return { entries: [...entries, added], entry: added };
  }

  private change(
    apply: (entries: readonly LibraryEntry[]) =>
      | {
          entries: readonly LibraryEntry[];
          entry: LibraryEntry;
        }
      | LibraryFailure,
  ): LibraryResult {
    const outcome = apply(this.list().entries);
    if (typeof outcome === 'string') return { ok: false, reason: outcome };
    const written = this.storage.write('levels', {
      levels: outcome.entries.map(({ id, draft, document }) => ({
        id,
        draft,
        document,
      })),
    });
    if (written !== 'saved') return { ok: false, reason: failure(written) };
    return { ok: true, entry: outcome.entry };
  }
}

/** A library that lives in memory only: for tests and for a page without storage. */
export function memoryLibrary(): LevelLibrary {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  } as unknown as Storage;
  return new LevelLibrary(createStore(() => storage));
}
