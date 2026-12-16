import Phaser from 'phaser';
import { CELL_SIZE, cellToPixel } from '../core/geometry';
import type { Cell } from '../core/geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../core/level/types';
import { DEPTH } from './field-renderer';
import type { TextureKey } from './texture-keys';

/** What the editor asks the field to show. Plain data: the renderer only reads it. */
export interface EditorFieldView {
  /** One string per row, one character per cell: `.`, `B`, `S`, `W` or `F`. */
  terrain: readonly string[];
  base: Cell | null;
  playerSpawns: readonly (Cell | null)[];
  enemySpawns: readonly Cell[];
  /** The preview under the pointer, or null when the pointer is elsewhere. */
  cursor: {
    cell: Cell;
    /** Cells wide and high. */
    size: number;
    /** What would be drawn there; null for an outline only (erasing). */
    texture: TextureKey | null;
  } | null;
  /** The 2×2 areas to mark because a check points at them. */
  marks?: readonly Cell[];
}

const TERRAIN_KEYS: Readonly<Record<string, TextureKey | undefined>> = {
  B: 'terrain.brick',
  S: 'terrain.steel',
  W: 'terrain.water',
  F: 'terrain.forest',
};

const EDITOR_DEPTH = {
  grid: DEPTH.forest + 1,
  cursor: DEPTH.effects + 10,
} as const;

const FOREST_ALPHA = 0.9;
const CURSOR_ALPHA = 0.6;
const GRID_COLOR = 0x1a1208;
const GRID_ALPHA = 0.16;
const OUTLINE_COLOR = 0xfff3d6;
const MARK_COLOR = 0xff3b6b;
const MARK_SIZE = 2;

/**
 * Draws the editor's document on the same field as the game: over its ground,
 * with the same terrain and base textures and the same tank sprites. Only the cells
 * that changed are redrawn.
 */
export class EditorRenderer {
  private readonly grid: Phaser.GameObjects.Graphics;
  private readonly cursor: Phaser.GameObjects.Graphics;
  private readonly marks: Phaser.GameObjects.Graphics;
  private cursorImage: Phaser.GameObjects.Image | null = null;
  private readonly cells = new Map<number, Phaser.GameObjects.Image>();
  private shown: readonly string[] = [];
  private readonly markers = new Map<string, Phaser.GameObjects.Image>();

  constructor(private readonly scene: Phaser.Scene) {
    this.grid = scene.add.graphics().setDepth(EDITOR_DEPTH.grid);
    this.grid.lineStyle(1, GRID_COLOR, GRID_ALPHA);
    for (let x = 1; x < FIELD_WIDTH; x += 1) {
      this.grid.lineBetween(
        x * CELL_SIZE,
        0,
        x * CELL_SIZE,
        FIELD_HEIGHT * CELL_SIZE,
      );
    }
    for (let y = 1; y < FIELD_HEIGHT; y += 1) {
      this.grid.lineBetween(
        0,
        y * CELL_SIZE,
        FIELD_WIDTH * CELL_SIZE,
        y * CELL_SIZE,
      );
    }
    this.cursor = scene.add.graphics().setDepth(EDITOR_DEPTH.cursor);
    this.marks = scene.add.graphics().setDepth(EDITOR_DEPTH.cursor - 2);
  }

  /** Number of Phaser objects this renderer keeps alive (for leak checks). */
  get objectCount(): number {
    return (
      3 +
      this.cells.size +
      this.markers.size +
      (this.cursorImage === null ? 0 : 1)
    );
  }

  render(view: EditorFieldView): void {
    this.syncTerrain(view.terrain);
    const wanted = new Map<string, { cell: Cell; key: TextureKey }>();
    if (view.base) wanted.set('base', { cell: view.base, key: 'base.hp3' });
    view.playerSpawns.forEach((cell, index) => {
      if (cell) {
        wanted.set(`player${String(index)}`, {
          cell,
          key: index === 1 ? 'tank.player2' : 'tank.player1',
        });
      }
    });
    view.enemySpawns.forEach((cell, index) => {
      wanted.set(`enemy${String(index)}`, { cell, key: 'marker.spawn' });
    });
    this.syncMarkers(wanted);
    this.drawMarks(view.marks ?? []);
    this.drawCursor(view.cursor);
  }

  destroy(): void {
    for (const image of this.cells.values()) image.destroy();
    this.cells.clear();
    for (const image of this.markers.values()) image.destroy();
    this.markers.clear();
    this.cursorImage?.destroy();
    this.cursorImage = null;
    this.grid.destroy();
    this.cursor.destroy();
    this.marks.destroy();
    this.shown = [];
  }

  private syncTerrain(rows: readonly string[]): void {
    for (let y = 0; y < FIELD_HEIGHT; y += 1) {
      const row = rows[y] ?? '';
      const before = this.shown[y] ?? '';
      if (row === before) continue;
      for (let x = 0; x < FIELD_WIDTH; x += 1) {
        const tile = row[x] ?? '.';
        if (tile === (before[x] ?? '.')) continue;
        const index = y * FIELD_WIDTH + x;
        this.cells.get(index)?.destroy();
        this.cells.delete(index);
        const key = TERRAIN_KEYS[tile];
        if (key === undefined) continue;
        const image = this.scene.add
          .image(cellToPixel(x), cellToPixel(y), key)
          .setOrigin(0)
          .setDepth(
            tile === 'W'
              ? DEPTH.water
              : tile === 'F'
                ? DEPTH.forest
                : DEPTH.solid,
          );
        if (tile === 'F') image.setAlpha(FOREST_ALPHA);
        this.cells.set(index, image);
      }
    }
    this.shown = rows;
  }

  private syncMarkers(
    wanted: ReadonlyMap<string, { cell: Cell; key: TextureKey }>,
  ): void {
    for (const [name, image] of this.markers) {
      if (!wanted.has(name)) {
        image.destroy();
        this.markers.delete(name);
      }
    }
    for (const [name, { cell, key }] of wanted) {
      let image = this.markers.get(name);
      if (image?.texture.key !== key) {
        image?.destroy();
        image = this.scene.add
          .image(0, 0, key)
          .setOrigin(0)
          .setDepth(name === 'base' ? DEPTH.base : DEPTH.tanks);
        this.markers.set(name, image);
      }
      image.setPosition(cellToPixel(cell.x), cellToPixel(cell.y));
    }
  }

  /** A thick double frame (dark inside, bright outside) that shows on any ground. */
  private drawMarks(marks: readonly Cell[]): void {
    this.marks.clear();
    const size = MARK_SIZE * CELL_SIZE;
    for (const cell of marks) {
      const x = cellToPixel(cell.x);
      const y = cellToPixel(cell.y);
      this.marks.lineStyle(6, 0x14181c, 1);
      this.marks.strokeRect(x + 3, y + 3, size - 6, size - 6);
      this.marks.lineStyle(3, MARK_COLOR, 1);
      this.marks.strokeRect(x + 3, y + 3, size - 6, size - 6);
    }
  }

  private drawCursor(cursor: EditorFieldView['cursor']): void {
    this.cursor.clear();
    if (cursor === null) {
      this.cursorImage?.destroy();
      this.cursorImage = null;
      return;
    }
    const x = cellToPixel(cursor.cell.x);
    const y = cellToPixel(cursor.cell.y);
    const size = cursor.size * CELL_SIZE;
    if (cursor.texture === null) {
      this.cursorImage?.destroy();
      this.cursorImage = null;
    } else {
      if (this.cursorImage?.texture.key !== cursor.texture) {
        this.cursorImage?.destroy();
        this.cursorImage = this.scene.add
          .image(0, 0, cursor.texture)
          .setOrigin(0)
          .setAlpha(CURSOR_ALPHA)
          .setDepth(EDITOR_DEPTH.cursor - 1);
      }
      // A terrain texture is one cell; a brush of two repeats it.
      this.cursorImage.setPosition(x, y);
      this.cursorImage.setDisplaySize(size, size);
    }
    this.cursor.lineStyle(2, OUTLINE_COLOR, 1);
    this.cursor.strokeRect(x + 1, y + 1, size - 2, size - 2);
  }
}
