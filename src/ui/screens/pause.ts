import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export function buildPauseScreen(
  doc: Document,
  actions: { resume: () => void; quit: () => void; settings?: () => void },
  quitLabel?: string,
): Screen {
  const items = [{ label: t('pause.resume'), action: actions.resume }];
  if (actions.settings) {
    items.push({ label: t('pause.settings'), action: actions.settings });
  }
  items.push({ label: quitLabel ?? t('pause.quit'), action: actions.quit });
  return buildMenu(doc, {
    id: 'pause',
    heading: t('pause.heading'),
    modal: true,
    items,
    onBack: actions.resume,
    onPause: actions.resume,
  });
}
