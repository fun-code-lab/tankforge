import { CELL_SIZE } from '../../core/geometry';
import type { Cell } from '../../core/geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../../core/level/types';

/** The size of the field in game pixels. */
export const FIELD_PIXEL_WIDTH = FIELD_WIDTH * CELL_SIZE;
export const FIELD_PIXEL_HEIGHT = FIELD_HEIGHT * CELL_SIZE;

/** Where the canvas is on the page, as `getBoundingClientRect` reports it. */
export interface CanvasRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The cell under a pointer, whatever the size the canvas is shown at. The
 * result can lie outside the field (the pointer is captured and may leave it);
 * the model ignores such cells. A canvas with no size gives `null`.
 */
export function pointerToCell(
  clientX: number,
  clientY: number,
  rect: CanvasRect,
): Cell | null {
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  const x = ((clientX - rect.left) * FIELD_PIXEL_WIDTH) / rect.width;
  const y = ((clientY - rect.top) * FIELD_PIXEL_HEIGHT) / rect.height;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.floor(x / CELL_SIZE), y: Math.floor(y / CELL_SIZE) };
}
