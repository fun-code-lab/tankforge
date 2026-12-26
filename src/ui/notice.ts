import { t } from '../i18n';

/** Smallest window the game is laid out for (NFR-6). */
export const MIN_WIDTH = 1024;
export const MIN_HEIGHT = 640;

export type NoticeReason = 'small' | 'rotate';

export interface WindowFacts {
  width: number;
  height: number;
  /** The main pointer is a finger: a phone or a tablet. */
  touch: boolean;
}

/** A phone or a tablet: the game then draws its own controls. */
export function isTouchDevice(win: Window): boolean {
  return win.matchMedia('(pointer: coarse)').matches;
}

/**
 * Why the game cannot be played comfortably here, if it cannot. A touch device
 * only has to be held sideways; the minimum size is for windows.
 */
export function noticeReason(facts: WindowFacts): NoticeReason | null {
  if (facts.touch) return facts.height > facts.width ? 'rotate' : null;
  if (facts.width < MIN_WIDTH || facts.height < MIN_HEIGHT) return 'small';
  return null;
}

export interface Notice {
  /** Reads the window again and redraws, for example after a language change. */
  update(): void;
  dispose(): void;
}

/**
 * A message over the whole page for windows below the minimum and for touch
 * devices held upright. `onRotate` runs when the latter appears.
 */
export function installNotice(
  doc: Document,
  win: Window,
  onRotate?: () => void,
): Notice {
  const element = doc.createElement('section');
  element.className = 'notice';
  element.hidden = true;
  const message = doc.createElement('p');
  message.setAttribute('role', 'alert');
  element.append(message);
  doc.body.append(element);

  const facts = (): WindowFacts => ({
    width: win.innerWidth,
    height: win.innerHeight,
    touch: isTouchDevice(win),
  });
  const update = (): void => {
    const reason = noticeReason(facts());
    element.hidden = reason === null;
    if (reason === 'rotate') onRotate?.();
    if (reason === null) return;
    element.setAttribute('aria-label', t('notice.label'));
    message.textContent = t(
      reason === 'rotate' ? 'notice.rotate' : 'notice.small',
    );
  };
  win.addEventListener('resize', update);
  update();
  return {
    update,
    dispose: () => {
      win.removeEventListener('resize', update);
      element.remove();
    },
  };
}
