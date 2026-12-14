import { PRODUCT_NAME } from '../../app/config';
import { t } from '../../i18n';
import type { MenuItem, Screen } from '../screen-manager';
import { buildMenu } from './menu';

export interface TitleActions {
  start: () => void;
  settings?: () => void;
  credits?: () => void;
  /** Left or right on Start switches between one and two players. */
  players?: { count: 1 | 2; change: (count: 1 | 2) => void };
}

export function buildTitleScreen(doc: Document, actions: TitleActions): Screen {
  const { settings, credits, players } = actions;
  const start: MenuItem = {
    label: t(players?.count === 2 ? 'title.startTwo' : 'title.start'),
    action: actions.start,
  };
  if (players) {
    start.adjust = () => {
      players.change(players.count === 2 ? 1 : 2);
    };
  }
  const items = [start];
  if (settings) items.push({ label: t('title.settings'), action: settings });
  if (credits) items.push({ label: t('title.credits'), action: credits });
  const lines = [t('title.tagline'), t('title.hint')];
  if (players) lines.push(t('title.players'));
  return buildMenu(doc, { id: 'title', heading: PRODUCT_NAME, lines, items });
}
