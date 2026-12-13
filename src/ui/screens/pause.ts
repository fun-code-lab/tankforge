import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

export function buildPauseScreen(
  doc: Document,
  actions: { resume: () => void; quit: () => void },
): Screen {
  return buildMenu(doc, {
    id: 'pause',
    heading: t('pause.heading'),
    modal: true,
    items: [
      { label: t('pause.resume'), action: actions.resume },
      { label: t('pause.quit'), action: actions.quit },
    ],
    onBack: actions.resume,
    onPause: actions.resume,
  });
}
