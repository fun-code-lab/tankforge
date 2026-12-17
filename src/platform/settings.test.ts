import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  loadSettings,
  normalizeSettings,
  saveSettings,
} from './settings';
import { createStore } from './storage';

const env = { languages: ['es-ES'], reducedMotion: false };

describe('settings', () => {
  it('applies defaults and clamps values', () => {
    const defaults = defaultSettings(env);
    expect(defaults).toEqual({
      volume: 70,
      language: 'es',
      shake: true,
      fullscreen: false,
      campaignMaxAlive: 0,
      campaignPace: 'level',
    });
    expect(defaultSettings({ languages: ['fr'], reducedMotion: true })).toEqual(
      {
        volume: 70,
        language: 'en',
        shake: false,
        fullscreen: false,
        campaignMaxAlive: 0,
        campaignPace: 'level',
      },
    );
    expect(normalizeSettings(undefined, defaults)).toEqual(defaults);
    expect(normalizeSettings('x', defaults)).toEqual(defaults);
    expect(normalizeSettings({ volume: 250 }, defaults).volume).toBe(100);
    expect(normalizeSettings({ volume: -5 }, defaults).volume).toBe(0);
    expect(normalizeSettings({ volume: 33.6 }, defaults).volume).toBe(34);
    expect(normalizeSettings({ volume: Infinity }, defaults).volume).toBe(70);
    expect(normalizeSettings({ volume: '9' }, defaults).volume).toBe(70);
    expect(normalizeSettings({ language: 'de' }, defaults).language).toBe('es');
    expect(
      normalizeSettings(
        { language: 'en', shake: false, fullscreen: true },
        defaults,
      ),
    ).toMatchObject({ language: 'en', shake: false, fullscreen: true });
    expect(normalizeSettings({ shake: 1 }, defaults).shake).toBe(true);
  });

  it('keeps valid campaign enemy settings and drops the rest', () => {
    const defaults = defaultSettings(env);
    expect(
      normalizeSettings(
        { campaignMaxAlive: 8, campaignPace: 'fast' },
        defaults,
      ),
    ).toMatchObject({ campaignMaxAlive: 8, campaignPace: 'fast' });
    for (const campaignMaxAlive of [9, -1, 2.5, '3'])
      expect(
        normalizeSettings({ campaignMaxAlive }, defaults).campaignMaxAlive,
      ).toBe(0);
    expect(
      normalizeSettings({ campaignPace: 'turbo' }, defaults).campaignPace,
    ).toBe('level');
  });

  it('persists and restores settings, falling back to defaults', () => {
    const data = new Map<string, string>();
    const store = createStore(
      () =>
        ({
          getItem: (key: string) => data.get(key) ?? null,
          setItem: (key: string, value: string) => void data.set(key, value),
        }) as never,
    );
    const defaults = defaultSettings(env);
    expect(loadSettings(defaults, store)).toEqual(defaults);
    const changed = { ...defaults, volume: 10, language: 'en' as const };
    expect(saveSettings(changed, store)).toBe('saved');
    expect(loadSettings(defaults, store)).toEqual(changed);
    data.set('tankforge.settings', '{"version":1,"data":7}');
    expect(loadSettings(defaults, store)).toEqual(defaults);
  });
});
