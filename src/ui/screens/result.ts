import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export function buildResultScreen(
  doc: Document,
  outcome: 'won' | 'lost',
  actions: { restart: () => void; quit: () => void },
  /** Text of the second button; omitted: "Quit to title". */
  quitLabel?: string,
): Screen {
  const won = outcome === 'won';
  return buildMenu(doc, {
    id: won ? 'won' : 'lost',
    heading: t(won ? 'result.won' : 'result.lost'),
    lines: [t(won ? 'result.wonDetail' : 'result.lostDetail')],
    modal: true,
    items: [
      { label: t('result.restart'), action: actions.restart },
      { label: quitLabel ?? t('result.quit'), action: actions.quit },
    ],
  });
}
