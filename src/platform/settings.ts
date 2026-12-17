import { LANGUAGES, pickLanguage } from '../i18n';
import type { Language } from '../i18n';
import { isRecord, store } from './storage';
import type { Store, WriteResult } from './storage';

/** The enemy spawn pace of the campaign; `level` keeps each level's own. */
export const CAMPAIGN_PACES = ['level', 'slow', 'normal', 'fast'] as const;
export type CampaignPace = (typeof CAMPAIGN_PACES)[number];

export interface Settings {
  /** 0–100. */
  volume: number;
  language: Language;
  shake: boolean;
  fullscreen: boolean;
  /** Enemies alive at once in the campaign, 1–8; 0 keeps each level's own. */
  campaignMaxAlive: number;
  campaignPace: CampaignPace;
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
    campaignMaxAlive: 0,
    campaignPace: 'level',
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
  const pace = CAMPAIGN_PACES.find(
    (candidate) => candidate === input.campaignPace,
  );
  const maxAlive = input.campaignMaxAlive;
  return {
    campaignMaxAlive:
      typeof maxAlive === 'number' &&
      Number.isInteger(maxAlive) &&
      maxAlive >= 0 &&
      maxAlive <= 8
        ? maxAlive
        : defaults.campaignMaxAlive,
    campaignPace: pace ?? defaults.campaignPace,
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
