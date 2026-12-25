import { RESERVE_TWO_PLAYERS, CAMPAIGN_LEVELS } from '../core/balance';
import type { RunState } from '../core/run/run';
import { UPGRADE_IDS, maxStacks } from '../core/upgrades/catalog';
import type { UpgradeId } from '../core/upgrades/catalog';
import { isIntInRange, isRecord, store } from './storage';
import type { Store, WriteResult } from './storage';

const MAX_COUNTER = 1_000_000_000;
const MAX_ATTEMPT = 10_000;
/** Upgrades a run saved by an earlier version may name, and what replaced them. */
const RENAMED_UPGRADES: ReadonlyMap<unknown, UpgradeId> = new Map([
  ['twinShot', 'tripleShot'],
]);

function decodeUpgrades(value: unknown): UpgradeId[] | null {
  if (!Array.isArray(value)) return null;
  const owned: UpgradeId[] = [];
  const counts = new Map<UpgradeId, number>();
  for (const id of value as unknown[]) {
    const known =
      RENAMED_UPGRADES.get(id) ??
      UPGRADE_IDS.find((candidate) => candidate === id);
    if (!known) return null;
    const count = (counts.get(known) ?? 0) + 1;
    if (count > maxStacks(known)) return null;
    counts.set(known, count);
    owned.push(known);
  }
  return owned;
}

/** A run is saved at the start of a level, so only a run being played is acceptable. */
export function decodeRun(value: unknown): RunState | null {
  if (!isRecord(value)) return null;
  const { seed, playerCount, level, attempt, phase, reserve, score, steps } =
    value;
  if (phase !== 'playing') return null;
  if (!isIntInRange(playerCount, 1, 2)) return null;
  if (!isIntInRange(seed, 0, 0xffffffff)) return null;
  if (!isIntInRange(level, 0, CAMPAIGN_LEVELS - 1)) return null;
  if (!isIntInRange(attempt, 0, MAX_ATTEMPT)) return null;
  if (!isIntInRange(reserve, 0, RESERVE_TWO_PLAYERS)) return null;
  if (!isIntInRange(score, 0, MAX_COUNTER)) return null;
  if (!isIntInRange(steps, 0, MAX_COUNTER)) return null;
  if (!Array.isArray(value.upgrades) || value.upgrades.length !== playerCount)
    return null;
  if (!Array.isArray(value.picks) || value.picks.length !== 0) return null;
  const upgrades: UpgradeId[][] = [];
  for (const owned of value.upgrades as unknown[]) {
    const decoded = decodeUpgrades(owned);
    if (!decoded) return null;
    upgrades.push(decoded);
  }
  return {
    seed,
    playerCount,
    level,
    attempt,
    phase,
    upgrades,
    reserve,
    score,
    steps,
    picks: [],
  };
}

export function saveRun(run: RunState, storage: Store = store): WriteResult {
  return storage.write('run', run);
}

export function loadRun(storage: Store = store): RunState | null {
  return storage.read('run', decodeRun);
}

export function clearRun(storage: Store = store): void {
  storage.remove('run');
}

export function loadBestScore(storage: Store = store): number {
  return (
    storage.read('best', (data) =>
      isIntInRange(data, 0, MAX_COUNTER) ? data : null,
    ) ?? 0
  );
}

/** Keeps the higher of the stored and the given score. */
export function saveBestScore(
  score: number,
  storage: Store = store,
): WriteResult {
  if (!isIntInRange(score, 0, MAX_COUNTER)) return 'unavailable';
  if (score <= loadBestScore(storage)) return 'saved';
  return storage.write('best', score);
}

/** What the campaign needs from storage, so the app does not depend on `localStorage`. */
export interface RunStorage {
  load(): RunState | null;
  save(run: RunState): WriteResult;
  clear(): void;
  best(): number;
  saveBest(score: number): WriteResult;
}

/** The run and the best score kept on the device. */
export function deviceRunStorage(storage: Store = store): RunStorage {
  return {
    load: () => loadRun(storage),
    save: (run) => saveRun(run, storage),
    clear: () => {
      clearRun(storage);
    },
    best: () => loadBestScore(storage),
    saveBest: (score) => saveBestScore(score, storage),
  };
}

/** A run kept in memory only: for tests and for a page without storage. */
export function memoryRunStorage(): RunStorage {
  let saved: RunState | null = null;
  let best = 0;
  return {
    load: () => (saved === null ? null : structuredClone(saved)),
    save: (run) => {
      saved = structuredClone(run);
      return 'saved';
    },
    clear: () => {
      saved = null;
    },
    best: () => best,
    saveBest: (score) => {
      best = Math.max(best, score);
      return 'saved';
    },
  };
}
