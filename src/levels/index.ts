import type { Level } from '../core/level/types';
import { validateLevel } from '../core/level/validate';
import { t } from '../i18n';
import type { MessageKey } from '../i18n';
import level01 from './campaign/01.json';
import level02 from './campaign/02.json';
import level03 from './campaign/03.json';
import level04 from './campaign/04.json';
import level05 from './campaign/05.json';
import level06 from './campaign/06.json';
import level07 from './campaign/07.json';
import level08 from './campaign/08.json';
import level09 from './campaign/09.json';
import level10 from './campaign/10.json';
import level11 from './campaign/11.json';
import level12 from './campaign/12.json';
import level13 from './campaign/13.json';
import level14 from './campaign/14.json';
import level15 from './campaign/15.json';
import level16 from './campaign/16.json';
import level17 from './campaign/17.json';
import level18 from './campaign/18.json';

function checked(input: unknown): Level {
  const result = validateLevel(input);
  if (!result.ok) throw new Error('A campaign level is invalid');
  return result.level;
}

/** The campaign level documents in play order, as stored. */
export const CAMPAIGN_DOCUMENTS: readonly unknown[] = [
  level01,
  level02,
  level03,
  level04,
  level05,
  level06,
  level07,
  level08,
  level09,
  level10,
  level11,
  level12,
  level13,
  level14,
  level15,
  level16,
  level17,
  level18,
];

/** The campaign in play order (FR-9). */
export const CAMPAIGN: readonly Level[] = CAMPAIGN_DOCUMENTS.map(checked);

/** The visible names of the campaign levels, in play order. */
export const CAMPAIGN_NAME_KEYS = [
  'campaign.level1',
  'campaign.level2',
  'campaign.level3',
  'campaign.level4',
  'campaign.level5',
  'campaign.level6',
  'campaign.level7',
  'campaign.level8',
  'campaign.level9',
  'campaign.level10',
  'campaign.level11',
  'campaign.level12',
  'campaign.level13',
  'campaign.level14',
  'campaign.level15',
  'campaign.level16',
  'campaign.level17',
  'campaign.level18',
] as const satisfies readonly MessageKey[];

/**
 * The name to show for a level: in the current language for the campaign's
 * own levels, as stored for any other level.
 */
export function levelName(level: Level): string {
  const index = CAMPAIGN.indexOf(level);
  const key = CAMPAIGN_NAME_KEYS.at(index);
  return index < 0 || key === undefined ? level.name : t(key);
}
