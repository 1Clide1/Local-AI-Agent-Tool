import { createSystem, defineConfig } from '@chakra-ui/react';
import { defaultBaseConfig } from '@chakra-ui/react/preset-base';

const COLORS = ['raised', 'line', 'text', 'muted', 'accent', 'on-accent', 'warm', 'ink', 'pane', 'edge'];

/**
 * Chakra UI with the colours of the app. They are variables in styles.css, so dark, light and every look change in one place. The styles
 * of Chakra are in a layer of their own, so styles.css can always place and adjust the building blocks.
 */
export const system = createSystem(defaultBaseConfig, defineConfig({
  preflight: false,
  theme: {
    tokens: {
      colors: Object.fromEntries(COLORS.map((name) => [name, { value: `var(--${name})` }])),
      radii: { control: { value: 'var(--control)' }, card: { value: 'var(--radius)' } },
      borders: { strong: { value: '2px solid var(--ink)' }, soft: { value: '1px solid var(--line)' } },
      shadows: { drop: { value: '3px 3px 0 var(--drop)' } },
    },
  },
}));

/** On computers the user chooses the look. Apple has glass, and Android One UI. The terminal theme wins over all of them. */
export const COMPUTER = ':is(.neo, .y2k, .classic):not(.terminal) &';
export const NEO = '.neo:not(.terminal) &';
export const GLASS = '.glass:not(.terminal) &';
export const Y2K = '.y2k:not(.terminal) &';
export const GALAXY = '.galaxy:not(.terminal) &';
