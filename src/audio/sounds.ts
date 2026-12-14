/** ZzFX parameters in the order the synthesiser expects them. */
const PARAMETER_ORDER = [
  'volume',
  'randomness',
  'frequency',
  'attack',
  'sustain',
  'release',
  'shape',
  'shapeCurve',
  'slide',
  'deltaSlide',
  'pitchJump',
  'pitchJumpTime',
  'repeatTime',
  'noise',
  'modulation',
  'bitCrush',
  'delay',
  'sustainVolume',
  'decay',
  'tremolo',
  'filter',
] as const;

type ParameterName = (typeof PARAMETER_ORDER)[number];
type Parameters = Partial<Record<ParameterName, number>>;

/** The defaults of ZzFX itself, so a sound lists only what it changes. */
const DEFAULTS: Readonly<Record<ParameterName, number>> = {
  volume: 1,
  randomness: 0.05,
  frequency: 220,
  attack: 0,
  sustain: 0,
  release: 0.1,
  shape: 0,
  shapeCurve: 1,
  slide: 0,
  deltaSlide: 0,
  pitchJump: 0,
  pitchJumpTime: 0,
  repeatTime: 0,
  noise: 0,
  modulation: 0,
  bitCrush: 0,
  delay: 0,
  sustainVolume: 1,
  decay: 0,
  tremolo: 0,
  filter: 0,
};

export interface Sound {
  /** The positional parameters of `zzfx(...)`. */
  readonly params: readonly number[];
  /** How long it sounds, in milliseconds. */
  readonly durationMs: number;
}

function sound(parameters: Parameters): Sound {
  const merged = { ...DEFAULTS, ...parameters };
  const seconds =
    Math.max(merged.attack, 0.0002) +
    merged.decay +
    merged.sustain +
    merged.release +
    merged.delay;
  return {
    params: PARAMETER_ORDER.map((name) => merged[name]),
    durationMs: Math.ceil(seconds * 1000),
  };
}

/** Square waves for the player, saws for enemies, noise for impacts. */
export const SOUND_IDS = [
  'playerShot',
  'enemyShot',
  'brickBreak',
  'steelHit',
  'wallHit',
  'shotsClash',
  'ricochet',
  'tankHit',
  'enemyDestroyed',
  'playerDestroyed',
  'explosion',
  'shield',
  'spawnWarning',
  'spawn',
  'sniperAim',
  'baseHit',
  'win',
  'loss',
  'upgradePick',
  'levelStart',
] as const;

export type SoundId = (typeof SOUND_IDS)[number];

export const SOUNDS: Readonly<Record<SoundId, Sound>> = {
  // Bright and high: the player's own shot.
  playerShot: sound({
    volume: 0.55,
    frequency: 640,
    shape: 5,
    shapeCurve: 0.5,
    slide: -14,
    sustain: 0.02,
    release: 0.07,
  }),
  // Lower and buzzy: an enemy shot cannot be mistaken for the player's.
  enemyShot: sound({
    volume: 0.5,
    frequency: 210,
    shape: 2,
    slide: -6,
    noise: 0.15,
    sustain: 0.03,
    release: 0.1,
  }),
  brickBreak: sound({
    volume: 0.5,
    frequency: 140,
    shape: 4,
    sustain: 0.01,
    release: 0.09,
    bitCrush: 0.1,
  }),
  steelHit: sound({
    volume: 0.45,
    frequency: 1100,
    shape: 3,
    slide: -30,
    release: 0.06,
    modulation: 40,
  }),
  wallHit: sound({
    volume: 0.3,
    frequency: 90,
    shape: 4,
    release: 0.05,
  }),
  shotsClash: sound({
    volume: 0.35,
    frequency: 780,
    shape: 1,
    slide: 20,
    release: 0.05,
  }),
  ricochet: sound({
    volume: 0.4,
    frequency: 900,
    shape: 3,
    slide: 40,
    repeatTime: 0.04,
    release: 0.12,
  }),
  tankHit: sound({
    volume: 0.55,
    frequency: 180,
    shape: 2,
    slide: -12,
    noise: 0.4,
    release: 0.12,
  }),
  enemyDestroyed: sound({
    volume: 0.8,
    frequency: 70,
    shape: 4,
    slide: -3,
    attack: 0.005,
    sustain: 0.05,
    release: 0.35,
    bitCrush: 0.2,
    filter: 900,
  }),
  playerDestroyed: sound({
    volume: 0.9,
    frequency: 55,
    shape: 4,
    slide: -2,
    attack: 0.005,
    sustain: 0.1,
    release: 0.6,
    bitCrush: 0.3,
    tremolo: 0.4,
    repeatTime: 0.09,
  }),
  explosion: sound({
    volume: 0.8,
    frequency: 60,
    shape: 4,
    attack: 0.005,
    sustain: 0.08,
    release: 0.4,
    bitCrush: 0.15,
    filter: 700,
  }),
  shield: sound({
    volume: 0.45,
    frequency: 520,
    shape: 0,
    pitchJump: 220,
    pitchJumpTime: 0.04,
    release: 0.18,
  }),
  // Quiet: it can sound many times in a row at a short spawn interval.
  spawnWarning: sound({
    volume: 0.25,
    frequency: 330,
    shape: 1,
    sustain: 0.04,
    release: 0.12,
    repeatTime: 0.06,
  }),
  spawn: sound({
    volume: 0.4,
    frequency: 260,
    shape: 1,
    slide: 12,
    sustain: 0.05,
    release: 0.15,
  }),
  sniperAim: sound({
    volume: 0.3,
    frequency: 1300,
    shape: 0,
    sustain: 0.1,
    release: 0.05,
    tremolo: 0.6,
    repeatTime: 0.03,
  }),
  // Slow, low and long: a hit on the base is felt as well as heard.
  baseHit: sound({
    volume: 1,
    frequency: 45,
    shape: 2,
    slide: -1,
    attack: 0.01,
    sustain: 0.15,
    release: 0.7,
    noise: 0.2,
    tremolo: 0.5,
    repeatTime: 0.12,
    filter: 600,
  }),
  win: sound({
    volume: 0.6,
    frequency: 440,
    shape: 1,
    pitchJump: 220,
    pitchJumpTime: 0.12,
    repeatTime: 0.24,
    sustain: 0.3,
    release: 0.4,
  }),
  loss: sound({
    volume: 0.7,
    frequency: 200,
    shape: 2,
    slide: -2,
    deltaSlide: -0.2,
    sustain: 0.4,
    release: 0.8,
    tremolo: 0.3,
    repeatTime: 0.2,
  }),
  // Screens, not events: a rising pair of notes when a card is confirmed.
  upgradePick: sound({
    volume: 0.5,
    frequency: 523,
    shape: 0,
    pitchJump: 262,
    pitchJumpTime: 0.07,
    sustain: 0.1,
    release: 0.2,
  }),
  // A short low-to-high sweep when a level begins.
  levelStart: sound({
    volume: 0.4,
    frequency: 196,
    shape: 1,
    slide: 4,
    sustain: 0.12,
    release: 0.25,
  }),
};
