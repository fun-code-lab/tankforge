import type { Cell } from '../../core/geometry';
import {
  addEnemySpawn,
  clearTerrain,
  enemySpawnAt,
  inField,
  paintCells,
  placeBase,
  placePlayerSpawn,
  removeEnemySpawn,
} from './document';
import type { EditorDocument, Tile } from './document';
import { History } from './history';

export type EditorTool =
  | 'brick'
  | 'steel'
  | 'water'
  | 'forest'
  | 'erase'
  | 'base'
  | 'player1'
  | 'player2'
  | 'enemy';

/** In the order the toolbar shows them. */
export const EDITOR_TOOLS: readonly EditorTool[] = [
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

export type Brush = 1 | 2;

const TERRAIN_TOOLS: Readonly<Partial<Record<EditorTool, Tile>>> = {
  brick: 'B',
  steel: 'S',
  water: 'W',
  forest: 'F',
  erase: '.',
};

/**
 * The cells on the line from `from` to `to`, both included, with no gaps
 * (Bresenham), so a fast pointer movement still paints a continuous stroke.
 */
export function lineCells(from: Cell, to: Cell): Cell[] {
  const cells: Cell[] = [];
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const stepX = from.x < to.x ? 1 : -1;
  const stepY = from.y < to.y ? 1 : -1;
  let error = dx - dy;
  let { x, y } = from;
  for (;;) {
    cells.push({ x, y });
    if (x === to.x && y === to.y) return cells;
    const doubled = 2 * error;
    if (doubled > -dy) {
      error -= dy;
      x += stepX;
    }
    if (doubled < dx) {
      error += dx;
      y += stepY;
    }
  }
}

/** The cells a brush covers when its top-left cell is `cell`. */
export function brushCells(cell: Cell, brush: Brush): Cell[] {
  const cells: Cell[] = [];
  for (let y = cell.y; y < cell.y + brush; y += 1) {
    for (let x = cell.x; x < cell.x + brush; x += 1) cells.push({ x, y });
  }
  return cells;
}

/**
 * The editor's state with no interface: the document, the active tool and
 * brush, and the undo history. One stroke, from pointer down to pointer up,
 * is one undo step however many cells it crosses.
 */
export class EditorSession {
  private readonly history: History<EditorDocument>;
  private working: EditorDocument | undefined;
  private last: Cell | undefined;
  private activeTool: EditorTool = 'brick';
  private activeBrush: Brush = 1;

  constructor(initial: EditorDocument) {
    this.history = new History(initial);
  }

  /** The document as it looks now, including a stroke in progress. */
  get document(): EditorDocument {
    return this.working ?? this.history.current;
  }

  get tool(): EditorTool {
    return this.activeTool;
  }

  get brush(): Brush {
    return this.activeBrush;
  }

  get stroking(): boolean {
    return this.last !== undefined;
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  setTool(tool: EditorTool): void {
    this.endStroke();
    this.activeTool = tool;
  }

  setBrush(brush: Brush): void {
    this.endStroke();
    this.activeBrush = brush;
  }

  /** Starts a stroke at `cell`. Placement tools and the enemy tool act once. */
  pointerDown(cell: Cell): void {
    this.endStroke();
    if (!inField(cell)) return;
    this.last = cell;
    this.working = this.history.current;
    this.applyAt([cell], cell);
  }

  /** Continues the stroke to `cell`, filling in the cells between. */
  pointerMove(cell: Cell): void {
    const from = this.last;
    if (from === undefined || !inField(cell)) return;
    if (from.x === cell.x && from.y === cell.y) return;
    this.last = cell;
    // The enemy tool adds or removes one spawn per click, not per cell.
    if (this.activeTool !== 'enemy') this.applyAt(lineCells(from, cell), cell);
  }

  /** Ends the stroke and records it as one undo step if it changed anything. */
  endStroke(): void {
    const working = this.working;
    this.working = undefined;
    this.last = undefined;
    if (working && working !== this.history.current) this.history.push(working);
  }

  /** Applies a change that is one step by itself (settings, clear, …). */
  apply(change: (document: EditorDocument) => EditorDocument): void {
    this.endStroke();
    const next = change(this.history.current);
    if (next !== this.history.current) this.history.push(next);
  }

  clear(): void {
    this.apply(clearTerrain);
  }

  undo(): void {
    this.endStroke();
    this.history.undo();
  }

  redo(): void {
    this.endStroke();
    this.history.redo();
  }

  private applyAt(path: readonly Cell[], target: Cell): void {
    let document = this.document;
    const tile = TERRAIN_TOOLS[this.activeTool];
    if (tile !== undefined) {
      const cells = path.flatMap((cell) => brushCells(cell, this.activeBrush));
      document = paintCells(document, cells, tile);
    } else if (this.activeTool === 'base') {
      document = placeBase(document, target);
    } else if (this.activeTool === 'player1') {
      document = placePlayerSpawn(document, 0, target);
    } else if (this.activeTool === 'player2') {
      document = placePlayerSpawn(document, 1, target);
    } else {
      const index = enemySpawnAt(document, target);
      document =
        index >= 0
          ? removeEnemySpawn(document, index)
          : addEnemySpawn(document, target);
    }
    this.working = document;
  }
}
