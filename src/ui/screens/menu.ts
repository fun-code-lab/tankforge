import type { MenuItem, Screen } from '../screen-manager';

export interface MenuOptions {
  id: string;
  heading: string;
  /** Extra lines under the heading. */
  lines?: readonly string[];
  /** A message announced to screen readers, such as a refused request. */
  notice?: string;
  items: readonly MenuItem[];
  /** Index of the item that gets the focus first. */
  initial?: number;
  onBack?: () => void;
  onPause?: () => void;
  /** Dialog screens sit over a running or finished game. */
  modal?: boolean;
}

/** A heading, some text and a column of buttons. Text is set with textContent. */
export function buildMenu(doc: Document, options: MenuOptions): Screen {
  const element = doc.createElement('section');
  element.className = `screen screen-${options.id}`;
  element.dataset.screen = options.id;
  if (options.modal === true) {
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-modal', 'true');
  }
  const heading = doc.createElement('h1');
  heading.id = `screen-${options.id}-heading`;
  heading.textContent = options.heading;
  element.setAttribute('aria-labelledby', heading.id);
  element.append(heading);
  for (const line of options.lines ?? []) {
    const paragraph = doc.createElement('p');
    paragraph.textContent = line;
    element.append(paragraph);
  }
  if (options.notice !== undefined) {
    const notice = doc.createElement('p');
    notice.className = 'screen-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = options.notice;
    element.append(notice);
  }
  const list = doc.createElement('div');
  list.className = 'menu';
  const items = options.items.map(({ label, action }) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  });
  list.append(...items);
  element.append(list);
  return {
    element,
    items,
    initial: options.initial,
    adjust: (item, delta) => {
      const handler = options.items.at(
        items.findIndex((button) => button === item),
      )?.adjust;
      if (handler === undefined) return false;
      handler(delta);
      return true;
    },
    onBack: options.onBack,
    onPause: options.onPause,
  };
}
