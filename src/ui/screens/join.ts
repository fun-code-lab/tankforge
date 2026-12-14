import { t } from '../../i18n';
import type { DeviceId } from '../../input/types';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export interface JoinScreen {
  screen: Screen;
  /** Shows which device each player took; null means the place is free. */
  update(devices: readonly (DeviceId | null)[]): void;
}

/** What the player is told a device is called. */
export function deviceName(device: DeviceId): string {
  if (device.kind === 'keyboard') {
    return t(
      device.layout === 'left' ? 'device.keyboardLeft' : 'device.keyboardRight',
    );
  }
  return t('device.gamepad', { n: device.index + 1 });
}

/** The two-player join screen. Presses are read by the app, not by the menu. */
export function buildJoinScreen(
  doc: Document,
  actions: { back: () => void },
): JoinScreen {
  const screen = buildMenu(doc, {
    id: 'join',
    heading: t('join.heading'),
    lines: [t('join.hint'), t('join.gamepadNote')],
    items: [{ label: t('join.back'), action: actions.back }],
    onBack: actions.back,
  });
  const list = doc.createElement('ul');
  list.className = 'join-slots';
  list.setAttribute('role', 'status');
  const rows = [0, 1].map((player) => {
    const row = doc.createElement('li');
    row.className = `join-slot join-slot-${String(player + 1)}`;
    row.dataset.slot = String(player);
    list.append(row);
    return row;
  });
  screen.element.querySelector('.menu')?.before(list);
  const update = (devices: readonly (DeviceId | null)[]): void => {
    rows.forEach((row, player) => {
      const device = devices[player] ?? null;
      row.dataset.joined = String(device !== null);
      row.textContent =
        device === null
          ? t('join.waiting', { n: player + 1 })
          : t('join.joined', { n: player + 1, device: deviceName(device) });
    });
  };
  update([null, null]);
  return { screen, update };
}

/** Shown while a player's gamepad is gone. Fire on a device continues. */
export function buildDeviceLostScreen(
  doc: Document,
  player: number,
  actions: { quit: () => void },
): Screen {
  return buildMenu(doc, {
    id: 'device-lost',
    heading: t('lost.heading', { n: player + 1 }),
    lines: [t('lost.hint')],
    modal: true,
    items: [{ label: t('lost.quit'), action: actions.quit }],
  });
}
