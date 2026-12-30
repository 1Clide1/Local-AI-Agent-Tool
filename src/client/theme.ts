import type { Settings } from '../shared/types.js';
import { applyCursors } from './cursors.js';
import { LOOKS, lookNow } from './designs.js';
import { isScheme } from './schemes.js';

const KEY = 'theme';
const SCHEME = 'color-scheme';
const DESIGN = 'design';
const TERMINAL = 'terminal-theme';

let isWaiting = false;
/** The bar of the window gets the colour of the side menu in the present look, once everything has changed. */
function colorBar(): void {
  if (isWaiting) return;
  isWaiting = true;
  requestAnimationFrame(() => {
    isWaiting = false;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--side').trim();
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    applyCursors();
  });
}

/** Colours the page, and remembers it in the browser so that the next start does not flash the other theme. */
export function applyTheme(theme: Settings['theme']): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(KEY, theme);
  colorBar();
}

/** Named colours for the whole app, including the terminal. */
export function applyScheme(scheme: Settings['colorScheme']): void {
  document.documentElement.dataset.scheme = scheme;
  localStorage.setItem(SCHEME, scheme);
  colorBar();
}

/** The look of a classic terminal, for the whole app. Works with both dark and light. */
export function applyTerminal(isOn: boolean): void {
  document.documentElement.classList.toggle('terminal', isOn);
  localStorage.setItem(TERMINAL, isOn ? 'on' : 'off');
  colorBar();
}

/** The look of the app: neobrutalism or Y2K. Terminal is a setting of its own. */
export function applyDesign(design: Settings['design']): void {
  const { classList } = document.documentElement;
  classList.remove(...LOOKS, 'classic', 'glass', 'galaxy');
  classList.add(lookNow(design));
  localStorage.setItem(DESIGN, design);
  colorBar();
}

export function applySavedTheme(): void {
  const design = localStorage.getItem(DESIGN);
  applyDesign(design === 'y2k' ? 'y2k' : 'neo');
  applyTerminal(localStorage.getItem(TERMINAL) === 'on');
  applyTheme(localStorage.getItem(KEY) === 'light' ? 'light' : 'dark');
  const scheme = localStorage.getItem(SCHEME);
  applyScheme(isScheme(scheme) ? scheme : 'squeeze');
}
