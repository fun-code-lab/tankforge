import { PRODUCT_NAME } from '../../app/config';
import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export function buildTitleScreen(
  doc: Document,
  actions: { start: () => void },
): Screen {
  return buildMenu(doc, {
    id: 'title',
    heading: PRODUCT_NAME,
    lines: [t('title.tagline'), t('title.hint')],
    items: [{ label: t('title.start'), action: actions.start }],
  });
}
