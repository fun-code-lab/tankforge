import type { Direction } from '../core/geometry';

export type MenuAction =
  'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause';

export type KeyboardLayout = 'left' | 'right';

export const MENU_DIRECTIONS: Readonly<Record<Direction, MenuAction>> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
};
