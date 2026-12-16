import './ui/styles.css';
import { App } from './app/app';
import {
  createFocus,
  createFrames,
  createFullscreen,
  createLinkHost,
} from './app/browser';
import { PRODUCT_NAME } from './app/config';
import { installE2eHook } from './app/e2e-hook';
import { setLanguage } from './i18n';
import { Sfx } from './audio/sfx';
import { ZzfxPlayer } from './audio/output';
import { Devices } from './input/devices';
import { KeyboardInput } from './input/keyboard';
import { CAMPAIGN } from './levels';
import { LevelLibrary } from './platform/level-store';
import { deviceRunStorage } from './platform/run-store';
import {
  defaultSettings,
  loadSettings,
  saveSettings,
} from './platform/settings';
import { startField } from './render/field-scene';
import { installNotice } from './ui/notice';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let settings = loadSettings(
  defaultSettings({
    languages: navigator.languages,
    reducedMotion: reducedMotion.matches,
  }),
);
document.title = PRODUCT_NAME;
setLanguage(settings.language);
document.documentElement.lang = settings.language;

// Browsers start audio only after a key or a click.
const player = new ZzfxPlayer();
const sfx = new Sfx({ player, now: () => performance.now() });
for (const type of ['keydown', 'pointerdown'] as const) {
  window.addEventListener(type, () => {
    player.unlock();
  });
}
player.setVolume(settings.volume);
const notice = installNotice(document, window);

let app: App | null = null;
const isPlaying = (): boolean => app?.isPlaying() ?? false;
const keyboard = new KeyboardInput(window, { isPlaying, blurTarget: window });
const devices = new Devices({
  keyboard,
  getGamepads: () => navigator.getGamepads(),
  isPlaying,
});
const ui = document.getElementById('ui');
const appElement = document.getElementById('app');
if (!ui || !appElement) throw new Error('The page has no #app or #ui element');

startField(
  'field',
  (field) => {
    app = new App({
      doc: document,
      ui,
      field,
      devices,
      frames: createFrames(window),
      focus: createFocus(window, document),
      sfx,
      resetInput: () => {
        devices.releaseAll();
      },
      settings,
      onSettingsChange: (next) => {
        settings = next;
        saveSettings(next);
        player.setVolume(next.volume);
        notice.update();
      },
      fullscreen: createFullscreen(appElement, document),
      firstLevel: CAMPAIGN[0],
      campaign: CAMPAIGN,
      runs: deviceRunStorage(),
      library: new LevelLibrary(),
      links: createLinkHost(window),
      nextSeed: () => Math.floor(Math.random() * 2 ** 32),
    });
    app.showTitle();
    // A level in the address opens as a preview, over the title.
    app.watchLinks();
    if (settings.fullscreen) {
      // The browser only allows full screen from a key press or a click.
      const restore = new AbortController();
      for (const type of ['keydown', 'pointerdown'] as const) {
        window.addEventListener(
          type,
          () => {
            restore.abort();
            app?.restoreFullscreen();
          },
          { signal: restore.signal },
        );
      }
    }
    if (import.meta.env.PROD && import.meta.env.MODE === 'e2e') {
      installE2eHook(app, field);
    }
  },
  { reducedMotion: () => reducedMotion.matches, shake: () => settings.shake },
);
