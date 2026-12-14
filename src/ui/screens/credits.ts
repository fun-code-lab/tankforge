import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export function buildCreditsScreen(
  doc: Document,
  actions: { back: () => void },
): Screen {
  return buildMenu(doc, {
    id: 'credits',
    heading: t('credits.heading'),
    lines: [t('credits.licence'), t('credits.engine'), t('credits.art')],
    items: [{ label: t('credits.back'), action: actions.back }],
    onBack: actions.back,
  });
}
