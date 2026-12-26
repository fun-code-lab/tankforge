import { PRODUCT_NAME } from '../../app/config';
import { t } from '../../i18n';
import type { MenuItem, Screen } from '../screen-manager';
import { buildMenu } from './menu';

export interface TitleActions {
  start: () => void;
  settings?: () => void;
  credits?: () => void;
  /** The level editor. */
  editor?: () => void;
  /** Left or right on Start switches between one and two players. */
  players?: { count: 1 | 2; change: (count: 1 | 2) => void };
  /** A saved run: "Continue" comes first and gets the focus. */
  resume?: { level: number; total: number; action: () => void };
  /** Best score on this device; shown only when above 0. */
  best?: number;
  /** A touch device: no hints about keys. */
  touch?: boolean;
}

export function buildTitleScreen(doc: Document, actions: TitleActions): Screen {
  const { settings, credits, editor, players } = actions;
  const start: MenuItem = {
    label: t(players?.count === 2 ? 'title.startTwo' : 'title.start'),
    action: actions.start,
  };
  if (players) {
    start.adjust = () => {
      players.change(players.count === 2 ? 1 : 2);
    };
  }
  const items: MenuItem[] = [start];
  if (actions.resume) {
    const { level, total, action } = actions.resume;
    items.unshift({ label: t('title.continue', { level, total }), action });
  }
  if (settings) items.push({ label: t('title.settings'), action: settings });
  if (credits) items.push({ label: t('title.credits'), action: credits });
  if (editor) items.push({ label: t('title.editor'), action: editor });
  const lines = [t('title.tagline')];
  if (actions.touch !== true) lines.push(t('title.hint'));
  if (players) lines.push(t('title.players'));
  if (actions.best !== undefined && actions.best > 0)
    lines.push(t('title.best', { score: actions.best }));
  return buildMenu(doc, { id: 'title', heading: PRODUCT_NAME, lines, items });
}
