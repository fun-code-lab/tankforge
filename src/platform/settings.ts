import { LANGUAGES, pickLanguage } from '../i18n';
import type { Language } from '../i18n';
import { isRecord, store } from './storage';
import type { Store, WriteResult } from './storage';

export interface Settings {
  /** 0–100. */
  volume: number;
  language: Language;
  shake: boolean;
  fullscreen: boolean;
}

export interface SettingsEnvironment {
  languages: readonly string[];
  reducedMotion: boolean;
}

export const DEFAULT_VOLUME = 70;

export function defaultSettings(env: SettingsEnvironment): Settings {
  return {
    volume: DEFAULT_VOLUME,
    language: pickLanguage(env.languages),
    shake: !env.reducedMotion,
    fullscreen: false,
  };
}

/** Never fails: a missing or wrong field takes its default, a number is clamped. */
export function normalizeSettings(
  value: unknown,
  defaults: Settings,
): Settings {
  const input = isRecord(value) ? value : {};
  const volume =
    typeof input.volume === 'number' && Number.isFinite(input.volume)
      ? Math.round(Math.min(100, Math.max(0, input.volume)))
      : defaults.volume;
  const language = LANGUAGES.find((candidate) => candidate === input.language);
  return {
    volume,
    language: language ?? defaults.language,
    shake: typeof input.shake === 'boolean' ? input.shake : defaults.shake,
    fullscreen:
      typeof input.fullscreen === 'boolean'
        ? input.fullscreen
        : defaults.fullscreen,
  };
}

export function loadSettings(
  defaults: Settings,
  storage: Store = store,
): Settings {
  return (
    storage.read('settings', (data) =>
      isRecord(data) ? normalizeSettings(data, defaults) : null,
    ) ?? defaults
  );
}

export function saveSettings(
  settings: Settings,
  storage: Store = store,
): WriteResult {
  return storage.write('settings', settings);
}
