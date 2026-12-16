import { t } from '../../i18n';
import type { Screen } from '../../ui/screen-manager';

export interface EditorStartActions {
  /** Start from an empty field. */
  empty: () => void;
  /** Start from a copy of the campaign level at this index. */
  copy: (index: number) => void;
  /** Open "My levels"; `count` is how many are saved. Omitted: no entry. */
  library?: { count: number; open: () => void };
  back: () => void;
}

/** Where the editor starts: an empty field, or a copy of a campaign level. */
export function buildEditorStartScreen(
  doc: Document,
  levelNames: readonly string[],
  actions: EditorStartActions,
): Screen {
  const element = doc.createElement('section');
  element.className = 'screen screen-editor-start';
  element.dataset.screen = 'editor-start';
  const heading = doc.createElement('h1');
  heading.id = 'screen-editor-start-heading';
  heading.textContent = t('editor.startHeading');
  element.setAttribute('aria-labelledby', heading.id);
  const hint = doc.createElement('p');
  hint.textContent = t('editor.startHint');

  const button = (label: string, action: () => void): HTMLButtonElement => {
    const created = doc.createElement('button');
    created.type = 'button';
    created.textContent = label;
    created.addEventListener('click', action);
    return created;
  };

  const fresh = button(t('editor.new'), actions.empty);
  const list = doc.createElement('div');
  list.className = 'menu';
  list.append(fresh);
  const saved = actions.library
    ? button(t('editor.library', { n: actions.library.count }), () => {
        actions.library?.open();
      })
    : null;
  if (saved) list.append(saved);

  const copiesHeading = doc.createElement('p');
  copiesHeading.id = 'editor-copy-heading';
  copiesHeading.textContent = t('editor.copyHeading');
  const copies = doc.createElement('div');
  copies.className = 'menu menu-grid';
  copies.setAttribute('role', 'group');
  copies.setAttribute('aria-labelledby', copiesHeading.id);
  const copyButtons = levelNames.map((name, index) =>
    button(t('editor.copy', { n: index + 1, name }), () => {
      actions.copy(index);
    }),
  );
  copies.append(...copyButtons);

  const back = button(t('editor.startBack'), actions.back);
  const backList = doc.createElement('div');
  backList.className = 'menu';
  backList.append(back);

  element.append(heading, hint, list, copiesHeading, copies, backList);
  return {
    element,
    items: [fresh, ...(saved ? [saved] : []), ...copyButtons, back],
    onBack: actions.back,
  };
}
