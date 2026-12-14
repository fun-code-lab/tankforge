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

/** One physical device a player can use. A device belongs to one player. */
export type DeviceId =
  | { kind: 'keyboard'; layout: KeyboardLayout }
  | { kind: 'gamepad'; index: number };

/**
 * A press of a device's own fire or back button. `back` from the keyboard
 * (Escape) belongs to no half, so its device is null.
 */
export interface DevicePress {
  device: DeviceId | null;
  action: 'fire' | 'back';
}

/** A fresh press of one device's own direction key or stick, for menus shared by two players. */
export interface MovePress {
  device: DeviceId;
  direction: Direction;
}
