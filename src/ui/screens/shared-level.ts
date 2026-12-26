import type { CodecError } from '../../core/share/codec';
import type { Level } from '../../core/level/types';
import { LINK_ERROR_TEXT } from '../../app/shared-link';
import { enemyCounts, fromLevel } from '../../editor/model/document';
import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildThumbnail, thumbnailAlt } from '../thumbnail';
import { buildMenu } from './menu';

export interface SharedLevelActions {
  play: () => void;
  /** Omitted on a touch device, like `edit`. */
  playTwo?: () => void;
  edit?: () => void;
  cancel: () => void;
}

/**
 * The preview of a level that came in a link. The level is untrusted: its name
 * is only ever set with `textContent`, and nothing starts or is saved until a
 * button is pressed.
 */
export function buildSharedLevelScreen(
  doc: Document,
  level: Level,
  warnings: number,
  actions: SharedLevelActions,
): Screen {
  const document = fromLevel(level);
  const counts = enemyCounts(document);
  const lines = [
    t('shared.name', { name: level.name }),
    t('shared.enemies', { ...counts, max: level.maxAlive }),
    thumbnailAlt(document),
  ];
  if (warnings > 0) lines.push(t('shared.warnings', { n: warnings }));
  lines.push(t('shared.notice'));
  const screen = buildMenu(doc, {
    id: 'shared',
    heading: t('shared.heading'),
    lines,
    items: [
      { label: t('shared.play'), action: actions.play },
      ...(actions.playTwo
        ? [{ label: t('shared.play2'), action: actions.playTwo }]
        : []),
      ...(actions.edit
        ? [{ label: t('shared.edit'), action: actions.edit }]
        : []),
      { label: t('shared.cancel'), action: actions.cancel },
    ],
    onBack: actions.cancel,
  });
  screen.element.querySelector('h1')?.after(buildThumbnail(doc, document));
  return screen;
}

export interface SharedLeaveActions {
  keep: () => void;
  open: () => void;
}

/** The question when a link arrives during a game or with unsaved changes. */
export function buildSharedLeaveScreen(
  doc: Document,
  actions: SharedLeaveActions,
): Screen {
  return buildMenu(doc, {
    id: 'shared-leave',
    heading: t('shared.leave.heading'),
    lines: [t('shared.leave.detail')],
    items: [
      { label: t('shared.leave.keep'), action: actions.keep },
      { label: t('shared.leave.open'), action: actions.open },
    ],
    initial: 0,
    onBack: actions.keep,
    modal: true,
  });
}

/** A link that could not be opened: why, and the way back to the title. */
export function buildSharedErrorScreen(
  doc: Document,
  error: CodecError,
  actions: { title: () => void },
): Screen {
  const screen = buildMenu(doc, {
    id: 'shared-error',
    heading: t('shared.error.heading'),
    lines: [t(LINK_ERROR_TEXT[error])],
    items: [{ label: t('shared.error.title'), action: actions.title }],
    onBack: actions.title,
    modal: true,
  });
  screen.element.dataset.error = error;
  return screen;
}

export interface LinkScreenInfo {
  url: string;
  /** The browser copied it; otherwise the field is there to copy by hand. */
  copied: boolean;
}

/** A link shown in a selected field, with the way back. */
export function buildLinkScreen(
  doc: Document,
  info: LinkScreenInfo,
  actions: { back: () => void },
): Screen & { focusField: () => void } {
  const screen = buildMenu(doc, {
    id: 'library-link',
    heading: t('library.link.heading'),
    lines: [t(info.copied ? 'library.link.copied' : 'library.link.manual')],
    items: [{ label: t('library.back'), action: actions.back }],
    onBack: actions.back,
  });
  const label = doc.createElement('label');
  label.className = 'library-rename-label';
  label.textContent = t('editor.share.field');
  const input = doc.createElement('input');
  input.type = 'text';
  input.readOnly = true;
  input.className = 'editor-input library-link-input';
  input.value = info.url;
  input.autocomplete = 'off';
  input.addEventListener('keydown', (event) => {
    // Selecting and copying need the keys; the screen layer cancels some.
    if (event.key === 'Escape') {
      event.preventDefault();
      actions.back();
      return;
    }
    event.stopPropagation();
  });
  label.append(input);
  screen.element.querySelector('p')?.after(label);
  return {
    ...screen,
    focusField: () => {
      input.focus();
      input.select();
    },
  };
}
