// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n';
import { installNotice, noticeReason } from './notice';

describe('window notice', () => {
  it('asks for a bigger window only when needed', () => {
    const base = { width: 1280, height: 720, touch: false };
    expect(noticeReason(base)).toBeNull();
    expect(noticeReason({ ...base, width: 1024, height: 640 })).toBeNull();
    expect(noticeReason({ ...base, width: 1023 })).toBe('small');
    expect(noticeReason({ ...base, height: 639 })).toBe('small');
    // A touch device only has to be held sideways, whatever its size.
    const phone = { width: 844, height: 390, touch: true };
    expect(noticeReason(phone)).toBeNull();
    expect(noticeReason({ ...phone, width: 390, height: 844 })).toBe('rotate');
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

  it('asks to turn an upright phone, and says so to the game', () => {
    setLanguage('en');
    const win = Object.assign(new EventTarget(), {
      innerWidth: 390,
      innerHeight: 844,
      matchMedia: (query: string) => ({
        matches: query === '(pointer: coarse)',
      }),
    }) as unknown as Window;
    document.body.replaceChildren();
    let rotations = 0;
    installNotice(document, win, () => {
      rotations++;
    });
    const element = document.querySelector<HTMLElement>('.notice');
    expect(element?.textContent).toContain('sideways');
    expect(rotations).toBe(1);

    Object.assign(win, { innerWidth: 844, innerHeight: 390 });
    win.dispatchEvent(new Event('resize'));
    expect(element?.hidden).toBe(true);
    expect(rotations).toBe(1);
  });
});
