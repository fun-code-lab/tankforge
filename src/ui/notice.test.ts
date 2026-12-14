// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n';
import { installNotice, noticeReason } from './notice';

describe('window notice', () => {
  it('asks for a bigger window or a keyboard only when needed', () => {
    const base = { width: 1280, height: 720, touchOnly: false };
    expect(noticeReason(base)).toBeNull();
    expect(noticeReason({ ...base, width: 1024, height: 640 })).toBeNull();
    expect(noticeReason({ ...base, width: 1023 })).toBe('small');
    expect(noticeReason({ ...base, height: 639 })).toBe('small');
    expect(noticeReason({ ...base, touchOnly: true })).toBe('touch');
  });

  it('shows and hides with the window size, in the current language', () => {
    setLanguage('en');
    const win = Object.assign(new EventTarget(), {
      innerWidth: 800,
      innerHeight: 500,
      matchMedia: (query: string) => ({
        matches: query === '(any-pointer: fine)',
      }),
    }) as unknown as Window;
    document.body.replaceChildren();
    const notice = installNotice(document, win);
    const element = document.querySelector<HTMLElement>('.notice');
    expect(element?.hidden).toBe(false);
    expect(element?.textContent).toContain('too small');

    Object.assign(win, { innerWidth: 1280, innerHeight: 720 });
    win.dispatchEvent(new Event('resize'));
    expect(element?.hidden).toBe(true);

    Object.assign(win, { innerWidth: 900 });
    setLanguage('es');
    notice.update();
    expect(element?.hidden).toBe(false);
    expect(element?.textContent).toContain('demasiado pequeña');
    notice.dispose();
    expect(document.querySelector('.notice')).toBeNull();
    setLanguage('en');
  });

  it('explains touch-only devices', () => {
    setLanguage('en');
    const win = Object.assign(new EventTarget(), {
      innerWidth: 1366,
      innerHeight: 1024,
      matchMedia: (query: string) => ({
        matches: query === '(any-pointer: coarse)',
      }),
    }) as unknown as Window;
    document.body.replaceChildren();
    installNotice(document, win);
    expect(document.querySelector('.notice')?.textContent).toContain(
      'keyboard or a gamepad',
    );
  });
});
