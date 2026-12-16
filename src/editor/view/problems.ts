import type { Cell } from '../../core/geometry';
import type { Problem } from '../../core/level/types';
import { missingParts, toLevel } from '../model/document';
import type { EditorDocument, Missing } from '../model/document';

/** Everything the list can say: the validator's codes and the parts not placed yet. */
export type ProblemCode = Problem['code'] | Missing | 'name';

/**
 * `todo` is something still to place, in a draft that is just starting: it
 * blocks playing like an error, but is not shown as one.
 */
export type ProblemKind = 'todo' | 'error' | 'warning';

export interface ProblemEntry {
  code: ProblemCode;
  kind: ProblemKind;
  /** The top-left cell of the 2×2 area concerned, when there is one. */
  cell?: Cell;
}

export interface Checks {
  /** The document these results are about. */
  document: EditorDocument;
  entries: readonly ProblemEntry[];
  /** Nothing is a `todo` or an `error`: playing and sharing are allowed. */
  ok: boolean;
}

export const PROBLEM_CODES: readonly ProblemCode[] = [
  'base',
  'player1',
  'player2',
  'name',
  'schema',
  'overlap',
  'blockedSpawn',
  'outOfField',
  'emptyRoster',
  'unreachableBase',
  'isolatedPlayer',
  'exposedBase',
];

export function problemTextKey(
  code: ProblemCode,
): `editor.problem.${ProblemCode}` {
  return `editor.problem.${code}`;
}

export function problemFixKey(
  code: ProblemCode,
): `editor.problem.${ProblemCode}.fix` {
  return `editor.problem.${code}.fix`;
}

export function sameEntry(a: ProblemEntry, b: ProblemEntry): boolean {
  return (
    a.code === b.code && a.cell?.x === b.cell?.x && a.cell?.y === b.cell?.y
  );
}

/**
 * What is missing or wrong with a document, in the order to deal with it:
 * parts to place, then errors, then warnings. An incomplete draft is not run
 * through the validator, so it lists only what is still to do.
 */
export function checkDocument(document: EditorDocument): Checks {
  const found: ProblemEntry[] = missingParts(document).map((code) => ({
    code,
    kind: 'todo',
  }));
  const add = (entry: ProblemEntry): void => {
    if (!found.some((other) => sameEntry(other, entry))) found.push(entry);
  };
  const unnamed = document.name.trim() === '';
  if (unnamed) add({ code: 'name', kind: 'todo' });
  if (document.roster.length === 0) add({ code: 'emptyRoster', kind: 'error' });
  if (missingParts(document).length === 0) {
    const result = toLevel(document);
    const problems = result.ok ? result.warnings : result.problems;
    for (const problem of problems) {
      // An empty name is already listed, in plain words.
      if (unnamed && problem.code === 'schema') continue;
      add({
        code: problem.code,
        kind: problem.severity,
        ...(problem.cell ? { cell: { ...problem.cell } } : {}),
      });
    }
  }
  const rank: Readonly<Record<ProblemKind, number>> = {
    todo: 0,
    error: 1,
    warning: 2,
  };
  const entries = found.sort((a, b) => rank[a.kind] - rank[b.kind]);
  return {
    document,
    entries,
    ok: entries.every(({ kind }) => kind === 'warning'),
  };
}

export interface Timers {
  set(action: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const globalTimers: Timers = {
  set: (action, ms) => setTimeout(action, ms),
  clear: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export const VALIDATION_DELAY_MS = 200;

/**
 * Runs `compute` once, `delay` ms after the last `schedule()`: a burst of
 * changes (every cell of a stroke) costs one validation, not hundreds.
 */
export class LiveValidation {
  private handle: unknown = null;

  constructor(
    private readonly run: () => void,
    private readonly delay = VALIDATION_DELAY_MS,
    private readonly timers: Timers = globalTimers,
  ) {}

  /** A change is waiting to be validated. */
  get pending(): boolean {
    return this.handle !== null;
  }

  schedule(): void {
    if (this.handle !== null) this.timers.clear(this.handle);
    this.handle = this.timers.set(() => {
      this.handle = null;
      this.run();
    }, this.delay);
  }

  /** Validates now, dropping a waiting run. */
  flush(): void {
    this.cancel();
    this.run();
  }

  cancel(): void {
    if (this.handle !== null) this.timers.clear(this.handle);
    this.handle = null;
  }
}
