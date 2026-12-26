import { LANGUAGES, t } from '../../i18n';
import type { Language } from '../../i18n';
import { CAMPAIGN_PACES } from '../../platform/settings';
import type { CampaignPace, Settings } from '../../platform/settings';
import type { MenuItem, Screen } from '../screen-manager';
import { buildMenu } from './menu';

export const VOLUME_STEP = 10;

export interface SettingsActions {
  /** Applies and saves a change. The caller shows the screen again. */
  change: (patch: Partial<Settings>) => void;
  back: () => void;
}

export interface SettingsOptions {
  settings: Settings;
  /** False hides the full screen item. */
  fullscreenAvailable: boolean;
  /** A message for the user, such as a refused full screen request. */
  notice?: string;
  /** A touch device: no hint about keys. */
  touch?: boolean;
}

/** Volume steps by `delta`, clamped to 0–100. */
export function stepVolume(volume: number, delta: -1 | 1): number {
  return Math.min(100, Math.max(0, volume + delta * VOLUME_STEP));
}

/** Confirming on the volume wraps from the top back to silence. */
function cycleVolume(volume: number): number {
  return volume >= 100 ? 0 : stepVolume(volume, 1);
}

/** The next value of a list, wrapping at both ends. */
function cycle<T>(values: readonly T[], value: T, delta: -1 | 1): T {
  const index = values.indexOf(value) + delta + values.length;
  return values[index % values.length];
}

const MAX_ALIVE_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

const PACE_LABELS = {
  level: 'settings.byLevel',
  slow: 'settings.paceSlow',
  normal: 'settings.paceNormal',
  fast: 'settings.paceFast',
} as const satisfies Record<CampaignPace, string>;

/** The screen is rebuilt after every change, so labels always show the state. */
export function buildSettingsScreen(
  doc: Document,
  options: SettingsOptions,
  actions: SettingsActions,
): Screen {
  const { settings } = options;
  const state = (on: boolean): string => t(on ? 'settings.on' : 'settings.off');
  const other = (language: Language): Language =>
    LANGUAGES[(LANGUAGES.indexOf(language) + 1) % LANGUAGES.length];
  const items: MenuItem[] = [
    {
      label: t('settings.volume', { value: settings.volume }),
      action: () => {
        actions.change({ volume: cycleVolume(settings.volume) });
      },
      adjust: (delta: -1 | 1) => {
        actions.change({ volume: stepVolume(settings.volume, delta) });
      },
    },
    {
      label: t('settings.language', {
        name: t(settings.language === 'es' ? 'language.es' : 'language.en'),
      }),
      action: () => {
        actions.change({ language: other(settings.language) });
      },
      adjust: () => {
        actions.change({ language: other(settings.language) });
      },
    },
    {
      label: t('settings.shake', { state: state(settings.shake) }),
      action: () => {
        actions.change({ shake: !settings.shake });
      },
      adjust: () => {
        actions.change({ shake: !settings.shake });
      },
    },
  ];
  const stepMaxAlive = (delta: -1 | 1): void => {
    actions.change({
      campaignMaxAlive: cycle<number>(
        MAX_ALIVE_CHOICES,
        settings.campaignMaxAlive,
        delta,
      ),
    });
  };
  const stepPace = (delta: -1 | 1): void => {
    actions.change({
      campaignPace: cycle(CAMPAIGN_PACES, settings.campaignPace, delta),
    });
  };
  if (options.fullscreenAvailable) {
    items.push({
      label: t('settings.fullscreen', { state: state(settings.fullscreen) }),
      action: () => {
        actions.change({ fullscreen: !settings.fullscreen });
      },
      adjust: () => {
        actions.change({ fullscreen: !settings.fullscreen });
      },
    });
  }
  items.push(
    {
      label: t('settings.maxAlive', {
        value:
          settings.campaignMaxAlive === 0
            ? t('settings.byLevel')
            : settings.campaignMaxAlive,
      }),
      action: () => {
        stepMaxAlive(1);
      },
      adjust: stepMaxAlive,
    },
    {
      label: t('settings.pace', {
        name: t(PACE_LABELS[settings.campaignPace]),
      }),
      action: () => {
        stepPace(1);
      },
      adjust: stepPace,
    },
  );
  items.push({
    label: t('settings.back'),
    action: actions.back,
  });
  return buildMenu(doc, {
    id: 'settings',
    heading: t('settings.heading'),
    lines: options.touch === true ? [] : [t('settings.hint')],
    notice: options.notice,
    items,
    onBack: actions.back,
  });
}
