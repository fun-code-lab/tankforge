import { CORNER_SLIDE_SPEED } from '../balance';
import { CELL_SIZE, cellToPixel, pixelToCell } from '../geometry';
import type { Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { Terrain } from './world';
import type { Tank, World } from './world';

const SIZE = cellToPixel(FOOTPRINT_SIZE);
type Axis = 'x' | 'y';

// Project onto the movement axis. Both directions use the same half-open
// transverse interval [across, across + SIZE), including fractional positions.
function clearance(
  world: World,
  tank: Tank,
  axis: Axis,
  along: number,
  across: number,
  sign: number,
  limit: number,
): number {
  const horizontal = axis === 'x';
  const other = horizontal ? 'y' : 'x';
  const border = cellToPixel(horizontal ? FIELD_WIDTH : FIELD_HEIGHT);
  let free = Math.min(limit, sign > 0 ? border - SIZE - along : along);
  const front = sign > 0 ? along + SIZE : along;
  const gap = (start: number, size: number) =>
    sign > 0 ? start - front : front - (start + size);

  // Only cells swept by the leading edge can become new contacts.
  const end = front + sign * free;
  const first = pixelToCell(Math.min(front, end));
  const last = Math.ceil(Math.max(front, end) / CELL_SIZE);
  for (
    let lane = pixelToCell(across);
    lane < Math.ceil((across + SIZE) / CELL_SIZE);
    lane++
  ) {
    for (let cell = first; cell < last; cell++) {
      const index = horizontal
        ? lane * FIELD_WIDTH + cell
        : cell * FIELD_WIDTH + lane;
      const tile = world.terrain[index];
      // A butcher drives through brick, crushing it afterwards (see `crushBricks`).
      const crushed = tank.kind === 'butcher' && tile === Terrain.brick;
      if (tile !== Terrain.empty && tile !== Terrain.forest && !crushed) {
        free = Math.min(free, gap(cellToPixel(cell), CELL_SIZE));
      }
    }
  }

  function clipBody(start: number, side: number): void {
    if (side >= across + SIZE || side + SIZE <= across) return;
    const distance = gap(start, SIZE);
    if (distance >= 0) free = Math.min(free, distance);
  }
  clipBody(
    cellToPixel(world.base.cell[axis]),
    cellToPixel(world.base.cell[other]),
  );
  for (const body of world.tanks) {
    if (body !== tank && body.hp > 0) clipBody(body[axis], body[other]);
  }
  return free;
}

export function canAdvance(
  world: World,
  tank: Tank,
  direction: Direction,
): boolean {
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
  const other = axis === 'x' ? 'y' : 'x';
  const sign = direction === 'up' || direction === 'left' ? -1 : 1;
  return (
    clearance(world, tank, axis, tank[axis], tank[other], sign, tank.speed) > 0
  );
}

export function moveTank(world: World, tank: Tank, direction: Direction): void {
  tank.facing = direction;
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
  const other = axis === 'x' ? 'y' : 'x';
  const sign = direction === 'up' || direction === 'left' ? -1 : 1;
  const along = tank[axis];
  const across = tank[other];
  const offset = across % CELL_SIZE;
  if (offset !== 0) {
    const lower = -offset;
    const upper = CELL_SIZE - offset;
    const nearest = -lower <= upper ? lower : upper;
    const alternate = nearest === lower ? upper : lower;
    const canEnter = (delta: number) =>
      clearance(
        world,
        tank,
        other,
        across,
        along,
        Math.sign(delta),
        Math.abs(delta),
      ) === Math.abs(delta) &&
      clearance(world, tank, axis, along, across + delta, sign, CELL_SIZE) ===
        CELL_SIZE;
    const delta =
      !canEnter(nearest) && canEnter(alternate) ? alternate : nearest;
    const slide = clearance(
      world,
      tank,
      other,
      across,
      along,
      Math.sign(delta),
      Math.min(CORNER_SLIDE_SPEED, Math.abs(delta)),
    );
    tank[other] += Math.sign(delta) * slide;
  }
  // A brain can turn at every cell line even when its speed does not divide 32.
  const offsetAlong = along % CELL_SIZE;
  const toLine = sign > 0 ? CELL_SIZE - offsetAlong : offsetAlong || CELL_SIZE;
  const limit =
    tank.kind !== 'player' && tank.memory
      ? Math.min(tank.speed, toLine)
      : tank.speed;
  tank[axis] +=
    sign * clearance(world, tank, axis, along, tank[other], sign, limit);
}
