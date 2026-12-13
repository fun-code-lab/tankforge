export const CELL_SIZE = 32;

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Cell {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DIRECTION_VECTORS: Readonly<Record<Direction, Readonly<Cell>>> =
  Object.freeze({
    up: Object.freeze({ x: 0, y: -1 }),
    down: Object.freeze({ x: 0, y: 1 }),
    left: Object.freeze({ x: -1, y: 0 }),
    right: Object.freeze({ x: 1, y: 0 }),
  });

export function cellToPixel(cell: number): number {
  return cell * CELL_SIZE;
}

export function pixelToCell(pixel: number): number {
  return Math.floor(pixel / CELL_SIZE);
}

/** Rectangles include their top and left edges and exclude their bottom and right edges. */
export function overlaps(a: Rect, b: Rect): boolean {
  return (
    Math.max(a.x, b.x) < Math.min(a.x + a.width, b.x + b.width) &&
    Math.max(a.y, b.y) < Math.min(a.y + a.height, b.y + b.height)
  );
}
