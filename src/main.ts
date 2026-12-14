import './ui/styles.css';
import { App } from './app/app';
import { createFocus, createFrames } from './app/browser';
import { PRODUCT_NAME } from './app/config';
import { installE2eHook } from './app/e2e-hook';
import { validateLevel } from './core/level/validate';
import { getLanguage, pickLanguage, setLanguage } from './i18n';
import { Sfx } from './audio/sfx';
import { ZzfxPlayer } from './audio/output';
import { Devices } from './input/devices';
import { KeyboardInput } from './input/keyboard';
import prototype from './levels/prototype.json';
import { startField } from './render/field-scene';

document.title = PRODUCT_NAME;
setLanguage(pickLanguage(navigator.languages));
document.documentElement.lang = getLanguage();

const checked = validateLevel(prototype);
if (!checked.ok) throw new Error('The prototype level is invalid');
const firstLevel = checked.level;

// Browsers start audio only after a key or a click.
const player = new ZzfxPlayer();
const sfx = new Sfx({ player, now: () => performance.now() });
for (const type of ['keydown', 'pointerdown'] as const) {
  window.addEventListener(type, () => {
    player.unlock();
  });
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let app: App | null = null;
const isPlaying = (): boolean => app?.isPlaying() ?? false;
const keyboard = new KeyboardInput(window, { isPlaying, blurTarget: window });
const devices = new Devices({
  keyboard,
  getGamepads: () => navigator.getGamepads(),
  isPlaying,
});
const ui = document.getElementById('ui');
if (!ui) throw new Error('The page has no #ui element');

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
        keyboard.releaseAll();
      },
      firstLevel,
      nextSeed: () => Math.floor(Math.random() * 2 ** 32),
    });
    app.showTitle();
    if (import.meta.env.PROD && import.meta.env.MODE === 'e2e') {
      installE2eHook(app, field);
    }
  },
  { reducedMotion: () => reducedMotion.matches },
);
