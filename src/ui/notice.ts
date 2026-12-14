import { t } from '../i18n';

/** Smallest window the game is laid out for (NFR-6). */
export const MIN_WIDTH = 1024;
export const MIN_HEIGHT = 640;

export type NoticeReason = 'small' | 'touch';

export interface WindowFacts {
  width: number;
  height: number;
  /** Touch is the only way to point: no mouse or trackpad. */
  touchOnly: boolean;
}

/** Why the game cannot be played comfortably here, if it cannot. */
export function noticeReason(facts: WindowFacts): NoticeReason | null {
  if (facts.touchOnly) return 'touch';
  if (facts.width < MIN_WIDTH || facts.height < MIN_HEIGHT) return 'small';
  return null;
}

export interface Notice {
  /** Reads the window again and redraws, for example after a language change. */
  update(): void;
  dispose(): void;
}

/** A message over the whole page for windows below the minimum and touch-only devices. */
export function installNotice(doc: Document, win: Window): Notice {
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
    touchOnly:
      win.matchMedia('(any-pointer: coarse)').matches &&
      !win.matchMedia('(any-pointer: fine)').matches,
  });
  const update = (): void => {
    const reason = noticeReason(facts());
    element.hidden = reason === null;
    if (reason === null) return;
    element.setAttribute('aria-label', t('notice.label'));
    message.textContent = t(
      reason === 'touch' ? 'notice.touch' : 'notice.small',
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
