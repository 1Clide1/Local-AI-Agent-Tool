import type { Settings } from '../shared/types.js';

/** Six colour schemes. Main Squeeze is the purple the app already had. */
export const SCHEMES = [
  { id: 'squeeze', name: 'Main Squeeze', words: 'The purple dark and light the app already uses.' },
  { id: 'blush', name: 'Blush Letter', words: 'Warm paper and pink, from Color Hunt.' },
  { id: 'tide', name: 'Harbor Tide', words: 'Deep blue water and pale foam.' },
  { id: 'grove', name: 'Moss Grove', words: 'Forest green with cream and clay.' },
  { id: 'ember', name: 'Copper Ember', words: 'Warm copper, gold and cream.' },
  { id: 'dusk', name: 'Velvet Dusk', words: 'Night blue with dusty rose.' },
] as const;

export type ColorScheme = Settings['colorScheme'];

export const SCHEME_IDS = SCHEMES.map(({ id }) => id);

export const isScheme = (value: string | null): value is ColorScheme => SCHEME_IDS.includes(value as ColorScheme);
