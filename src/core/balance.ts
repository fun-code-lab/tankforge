import { STEPS_PER_SECOND } from './fixed-step';
import type { EnemyKind } from './level/types';
import type { UpgradeId } from './upgrades/catalog';

export const CORNER_SLIDE_SPEED = 4;
export const BASE_HP = 3;
export const NAV_BRICK_COST = 6;
export const NAV_REFRESH_STEPS = 15;
export const STUCK_STEPS = 30;
/** Forest hides a player from an enemy farther than this (largest axis, centre to centre). */
export const FOREST_REVEAL_DISTANCE = 128;
/** A hidden player who fires stays visible for this many steps. */
export const FOREST_REVEAL_AFTER_SHOT_STEPS = 60;
/** A hunter that lost sight of a player searches for this long before heading for the base. */
export const HUNTER_SEARCH_STEPS = 180;
/** A sniper shows its aiming line for this many steps, still, before it fires (0.75 s). */
export const SNIPER_AIM_STEPS = 45;
/** Preferred firing distance of a sniper, in cells between centres along the line of fire. */
export const SNIPER_MIN_RANGE_CELLS = 6;
export const SNIPER_MAX_RANGE_CELLS = 14;
/** A visible player closer than this (cells, largest axis between centres) makes a sniper retreat. */
export const SNIPER_RETREAT_CELLS = 5;
/** A retreating sniper looks this many moves ahead for the farthest position. */
export const SNIPER_RETREAT_MOVES = 6;
/** Firing positions are chosen again at most this often. */
export const SNIPER_EVALUATE_STEPS = 30;
/** A cornered sniper fires without aiming, at the normal enemy projectile speed. */
export const SNIPER_QUICK_SHOT_SPEED = 6;
/** Rivals alive at once, whatever the level allows. */
export const RIVAL_MAX_ALIVE = 2;
/** A butcher's charge: its speed, the warning before it, and the rest after it. */
export const BUTCHER_CHARGE_SPEED = 4;
export const BUTCHER_WINDUP_STEPS = 30;
export const BUTCHER_REST_STEPS = 180;
/** A charge that ends against a wall leaves the butcher stunned (1.5 s). */
export const BUTCHER_STUN_STEPS = 90;
/** At this many hit points or fewer it walks faster and warns for less time. */
export const BUTCHER_FURY_HP = 1;
export const BUTCHER_FURY_SPEED = 2.25;
export const BUTCHER_FURY_WINDUP_STEPS = 18;
/** At most this many of a kind are alive at once; the next one waits. */
export const BUTCHER_MAX_ALIVE = 1;
/** A rival notices a shot, or a line of fire, this late (0.1 s). */
export const RIVAL_REACTION_STEPS = 6;
/** Shots farther than this (pixels) are not worth dodging yet. */
export const RIVAL_DODGE_RANGE = 448;
/** A rival thinks its plan over at most this often. */
export const RIVAL_REPLAN_STEPS = 45;
/** A player this near the base (cells) is worth hunting. */
export const RIVAL_AMBUSH_REACH = 10;
/** How far a rival walks to a forest ambush, how long it waits and how long until the next. */
export const RIVAL_AMBUSH_WALK = 8;
export const RIVAL_AMBUSH_STEPS = 180;
export const RIVAL_AMBUSH_REST_STEPS = 420;
/** After this many standing shots a rival drops the duel and keeps to the base for a while. */
export const RIVAL_PATIENCE = 6;
export const RIVAL_SULK_STEPS = 300;
export const ESCAPE_MIN_STEPS = 30;
export const ESCAPE_MAX_STEPS = 60;
export const ENEMY_SPAWN_WARNING_STEPS = STEPS_PER_SECOND;
export const PLAYER_RESPAWN_STEPS = 2 * STEPS_PER_SECOND;
export const PLAYER_RESPAWN_INVULNERABILITY_STEPS = 2 * STEPS_PER_SECOND;
export const PROJECTILE_SIZE = 8;
export const MAX_PROJECTILE_SUBSTEP = 4;
export const BRICK_STRIP_MIN_OVERLAP = 8;
export const PROJECTILE_DAMAGE = 1;
export const TANK_STATS = {
  player: {
    speed: 2.5,
    hp: 1,
    projectileSpeed: 8,
    cooldown: 24,
    liveVolleys: 2,
  },
  raider: {
    speed: 1.5,
    hp: 1,
    projectileSpeed: 6,
    cooldown: 75,
    liveVolleys: 1,
  },
  hunter: { speed: 2, hp: 2, projectileSpeed: 6, cooldown: 60, liveVolleys: 1 },
  sniper: {
    speed: 1.25,
    hp: 1,
    projectileSpeed: 12,
    cooldown: 120,
    liveVolleys: 1,
  },
  runner: {
    speed: 3,
    hp: 1,
    projectileSpeed: 6,
    cooldown: 120,
    liveVolleys: 1,
  },
  // The same figures as a player without upgrades.
  rival: {
    speed: 2.5,
    hp: 1,
    projectileSpeed: 8,
    cooldown: 24,
    liveVolleys: 2,
  },
  butcher: {
    speed: 1.75,
    hp: 4,
    projectileSpeed: 6,
    cooldown: 90,
    liveVolleys: 1,
  },
} as const satisfies Record<
  'player' | EnemyKind,
  {
    speed: number;
    hp: number;
    projectileSpeed: number;
    cooldown: number;
    liveVolleys: number;
  }
>;

/** Shared respawn reserve at the start of a level (DECISIONS #8). */
export const RESERVE_ONE_PLAYER = 2;
export const RESERVE_TWO_PLAYERS = 4;

/** Game-feel limits (P1.S10). They shape sound and effects, never the simulation. */
export const MAX_SIMULTANEOUS_SOUNDS = 8;
/** The same sound is not started again within this many milliseconds. */
export const SOUND_REPEAT_MS = 40;
export const MAX_PARTICLES = 200;
/** Particles kept free for impacts and explosions: tread marks never take them. */
export const PARTICLE_RESERVE = 80;
export const MAX_SHAKE_PX = 6;
export const MAX_SHAKE_MS = 200;
/** Nothing flashes more often than this (NFR-7). */
export const MAX_FLASHES_PER_SECOND = 3;

/** Upgrades (FR-10). */
export const UPGRADE_MAX: Readonly<Record<UpgradeId, number>> = {
  ricochet: 2,
  tripleShot: 1,
  piercing: 2,
  explosive: 2,
  rapidFire: 3,
  engine: 2,
  armor: 2,
  shield: 2,
};
export const RAPID_FIRE_COOLDOWN_STEP = 4;
export const RAPID_FIRE_VOLLEYS_PER_STACK = 1;
export const ENGINE_SPEED_PER_STACK = 0.5;
export const ARMOR_HP_PER_STACK = 1;
/** Shield recharge by stacks (1, 2): 15 s and 10 s. */
export const SHIELD_RECHARGE_STEPS: readonly number[] = [
  15 * STEPS_PER_SECOND,
  10 * STEPS_PER_SECOND,
];
/** Explosion radius in pixels by stacks (1, 2). */
export const EXPLOSIVE_BLAST_RADIUS: readonly number[] = [48, 80];
/** A triple shot's outer projectiles fly this many pixels either side of the middle one. */
export const TRIPLE_SHOT_OFFSET = 12;
/**
 * The first projectile of a triple volley to damage a tank does the usual damage;
 * each further one adds this, so all three together do twice the usual.
 */
export const TRIPLE_SHOT_EXTRA_DAMAGE = 0.5;
/** Only this many projectiles of a triple volley destroy brick. */
export const TRIPLE_SHOT_DIGGERS = 2;

/** Campaign length and scoring (FR-11, FR-12). */
export const CAMPAIGN_LEVELS = 18;
export const KILL_POINTS: Readonly<Record<EnemyKind, number>> = {
  raider: 100,
  hunter: 200,
  sniper: 250,
  runner: 200,
  rival: 500,
  butcher: 600,
};
/** How long the level intro holds the game, unless a player presses fire. */
export const LEVEL_INTRO_MS = 3500;
/** After a level is won, the upgrade cards ignore fire this long, so a last shot does not pick one. */
export const UPGRADE_LOCK_MS = 500;
export const LEVEL_WIN_POINTS = 500;
export const BASE_HP_POINTS = 250;

/** The spawn paces of the level editor, as steps between enemy spawns (SPEC §7.1). */
export const EDITOR_PACE_STEPS = { slow: 240, normal: 150, fast: 75 } as const;

/** How many levels the library keeps on the device (SPEC FR-25). */
export const LIBRARY_MAX_LEVELS = 50;
