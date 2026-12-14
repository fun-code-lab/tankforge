import { PRODUCT_NAME } from '../../app/config';
import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export function buildTitleScreen(
  doc: Document,
  actions: { start: () => void; settings?: () => void; credits?: () => void },
): Screen {
  const items = [{ label: t('title.start'), action: actions.start }];
  const { settings, credits } = actions;
  if (settings) items.push({ label: t('title.settings'), action: settings });
  if (credits) items.push({ label: t('title.credits'), action: credits });
  return buildMenu(doc, {
    id: 'title',
    heading: PRODUCT_NAME,
    lines: [t('title.tagline'), t('title.hint')],
    items,
  });
}
