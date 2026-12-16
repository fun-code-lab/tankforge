import type { Brush, EditorTool } from '../model/tools';

/** What a key press asks the editor to do. */
export type EditorCommand =
  | { type: 'tool'; tool: EditorTool }
  /** `P` picks the player 1 spawn, and the player 2 spawn when pressed again. */
  | { type: 'player' }
  | { type: 'brush'; brush: Brush }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'play' }
  | { type: 'save' }
  | { type: 'help' }
  | { type: 'exit' };

/** The parts of a keyboard event the shortcuts read, so they can be tested. */
export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

const TERRAIN_KEYS: Readonly<Partial<Record<string, EditorTool>>> = {
  '1': 'brick',
  '2': 'steel',
  '3': 'water',
  '4': 'forest',
  '5': 'erase',
};

const LETTER_TOOLS: Readonly<Partial<Record<string, EditorCommand>>> = {
  b: { type: 'tool', tool: 'base' },
  p: { type: 'player' },
  e: { type: 'tool', tool: 'enemy' },
  t: { type: 'play' },
};

/** Keys shown on the tool buttons, in the order of `EDITOR_TOOLS`. */
export const TOOL_KEY_LABELS: Readonly<Record<EditorTool, string>> = {
  brick: '1',
  steel: '2',
  water: '3',
  forest: '4',
  erase: '5',
  base: 'B',
  player1: 'P',
  player2: 'P',
  enemy: 'E',
};

/**
 * The command for a key press, or null when the editor ignores it. Letters and
 * digits are read from the character the key produces, so they follow the
 * keyboard layout; `[` and `]` also accept AltGr, which many layouts need.
 */
export function commandForKey(event: KeyLike): EditorCommand | null {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === 'Escape') return { type: 'exit' };
  if (key === 'F1' || key === '?') return { type: 'help' };
  const command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey) {
    if (key === 's' && !event.shiftKey) return { type: 'save' };
    if (key === 'z') return { type: event.shiftKey ? 'redo' : 'undo' };
    return key === 'y' ? { type: 'redo' } : null;
  }
  // AltGr reports Ctrl and Alt together; a lone Ctrl or Meta is a browser key.
  const altGr = event.ctrlKey && event.altKey;
  if (key === '[' || key === ']') {
    if (event.metaKey || (event.ctrlKey && !altGr)) return null;
    return { type: 'brush', brush: key === '[' ? 1 : 2 };
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const terrain = TERRAIN_KEYS[key];
  if (terrain !== undefined) return { type: 'tool', tool: terrain };
  return LETTER_TOOLS[key] ?? null;
}
