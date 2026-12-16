import { LIBRARY_MAX_LEVELS } from '../../core/balance';
import { MAX_NAME_LENGTH } from '../../editor/model/document';
import { t } from '../../i18n';
import type { LibraryEntry } from '../../platform/level-store';
import type { Screen } from '../screen-manager';
import { buildThumbnail, thumbnailAlt } from '../thumbnail';
import { buildMenu } from './menu';

/** The name to show: a draft may still have none. */
export function displayName(entry: LibraryEntry): string {
  const name = entry.document.name.trim();
  return name.length > 0 ? name : t('library.untitled');
}

export interface LibraryListActions {
  open: (id: string) => void;
  back: () => void;
}

export interface LibraryListInfo {
  entries: readonly LibraryEntry[];
  /** Levels that could not be read. */
  unreadable: number;
  /** A message about the last action, announced to screen readers. */
  notice?: string;
}

/** "My levels": one button per saved level, with its thumbnail. */
export function buildLibraryScreen(
  doc: Document,
  info: LibraryListInfo,
  actions: LibraryListActions,
): Screen {
  const element = doc.createElement('section');
  element.className = 'screen screen-library';
  element.dataset.screen = 'library';
  const heading = doc.createElement('h1');
  heading.id = 'screen-library-heading';
  heading.textContent = t('library.title');
  element.setAttribute('aria-labelledby', heading.id);
  element.append(heading);

  const line = (text: string, className = ''): HTMLElement => {
    const paragraph = doc.createElement('p');
    paragraph.className = className;
    paragraph.textContent = text;
    return paragraph;
  };
  element.append(
    line(
      t('library.count', {
        n: info.entries.length,
        max: LIBRARY_MAX_LEVELS,
      }),
    ),
  );
  if (info.entries.length === 0) element.append(line(t('library.empty')));
  if (info.unreadable > 0) {
    const warning = line(
      t('library.unreadable', { n: info.unreadable }),
      'screen-notice',
    );
    warning.setAttribute('role', 'status');
    element.append(warning);
  }
  if (info.notice !== undefined) {
    const notice = line(info.notice, 'screen-notice');
    notice.setAttribute('role', 'status');
    element.append(notice);
  }

  const list = doc.createElement('div');
  list.className = 'library-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', t('library.title'));
  const levelButtons = info.entries.map((entry) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'library-item';
    button.dataset.levelId = entry.id;
    const name = displayName(entry);
    const label = entry.draft ? `${name} (${t('library.draft')})` : name;
    // The picture has no text of its own: the button carries the description.
    const description = [label, thumbnailAlt(entry.document)].join('. ');
    button.setAttribute('aria-label', description);
    const caption = doc.createElement('span');
    caption.className = 'library-name';
    caption.textContent = name;
    button.append(buildThumbnail(doc, entry.document), caption);
    if (entry.draft) {
      const tag = doc.createElement('span');
      tag.className = 'library-draft';
      tag.textContent = t('library.draft');
      button.append(tag);
    }
    button.addEventListener('click', () => {
      actions.open(entry.id);
    });
    return button;
  });
  list.append(...levelButtons);
  if (levelButtons.length > 0) element.append(list);

  const back = doc.createElement('button');
  back.type = 'button';
  back.textContent = t('library.back');
  back.addEventListener('click', actions.back);
  const backList = doc.createElement('div');
  backList.className = 'menu';
  backList.append(back);
  element.append(backList);

  return {
    element,
    items: [...levelButtons, back],
    onBack: actions.back,
  };
}

export interface LevelActions {
  edit: () => void;
  play: () => void;
  playTwo: () => void;
  copyLink: () => void;
  rename: () => void;
  duplicate: () => void;
  remove: () => void;
  back: () => void;
}

/** What can be done with one saved level. */
export function buildLevelScreen(
  doc: Document,
  entry: LibraryEntry,
  actions: LevelActions,
  notice?: string,
): Screen {
  const lines = [thumbnailAlt(entry.document)];
  if (entry.draft) lines.push(t('library.draftNote'));
  const items = [{ label: t('library.edit'), action: actions.edit }];
  if (!entry.draft) {
    items.push(
      { label: t('library.play'), action: actions.play },
      { label: t('library.play2'), action: actions.playTwo },
      { label: t('library.copyLink'), action: actions.copyLink },
    );
  }
  items.push(
    { label: t('library.rename'), action: actions.rename },
    { label: t('library.duplicate'), action: actions.duplicate },
    { label: t('library.delete'), action: actions.remove },
    { label: t('library.back'), action: actions.back },
  );
  const screen = buildMenu(doc, {
    id: 'library-level',
    heading: displayName(entry),
    lines,
    notice,
    items,
    onBack: actions.back,
  });
  screen.element
    .querySelector('h1')
    ?.after(buildThumbnail(doc, entry.document));
  return screen;
}

export interface DeleteActions {
  keep: () => void;
  remove: () => void;
}

/** The question before a level is deleted. Keeping it has the focus. */
export function buildDeleteScreen(
  doc: Document,
  entry: LibraryEntry,
  actions: DeleteActions,
): Screen {
  return buildMenu(doc, {
    id: 'library-delete',
    heading: t('library.delete.heading'),
    lines: [t('library.delete.detail', { name: displayName(entry) })],
    items: [
      { label: t('library.delete.keep'), action: actions.keep },
      { label: t('library.delete.confirm'), action: actions.remove },
    ],
    initial: 0,
    onBack: actions.keep,
    modal: true,
  });
}

export interface RenameActions {
  save: (name: string) => void;
  cancel: () => void;
}

/**
 * Renaming needs typing: the field takes the focus first, Enter saves and
 * Escape cancels. The two buttons are the screen's items.
 */
export function buildRenameScreen(
  doc: Document,
  current: string,
  actions: RenameActions,
): Screen & { focusInput: () => void } {
  const element = doc.createElement('section');
  element.className = 'screen screen-library-rename';
  element.dataset.screen = 'library-rename';
  const heading = doc.createElement('h1');
  heading.id = 'screen-library-rename-heading';
  heading.textContent = t('library.rename.heading');
  element.setAttribute('aria-labelledby', heading.id);

  const label = doc.createElement('label');
  label.className = 'library-rename-label';
  label.textContent = t('library.rename.label');
  const input = doc.createElement('input');
  input.type = 'text';
  input.className = 'editor-input library-rename-input';
  input.maxLength = MAX_NAME_LENGTH;
  input.value = current;
  input.autocomplete = 'off';
  label.append(input);
  input.addEventListener('keydown', (event) => {
    // The screen layer cancels Space and Enter; typing must keep them.
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      actions.save(input.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      actions.cancel();
    }
  });

  const button = (text: string, action: () => void): HTMLButtonElement => {
    const created = doc.createElement('button');
    created.type = 'button';
    created.textContent = text;
    created.addEventListener('click', action);
    return created;
  };
  const save = button(t('library.rename.save'), () => {
    actions.save(input.value);
  });
  const cancel = button(t('library.rename.cancel'), actions.cancel);
  const list = doc.createElement('div');
  list.className = 'menu';
  list.append(save, cancel);
  element.append(heading, label, list);
  return {
    element,
    items: [save, cancel],
    onBack: actions.cancel,
    focusInput: () => {
      input.focus();
      input.select();
    },
  };
}
