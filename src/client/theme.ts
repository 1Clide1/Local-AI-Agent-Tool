import type { Settings } from '../shared/types.js';
import { deviceName } from './device.js';
import { LOOKS, lookNow } from './designs.js';

const KEY = 'theme';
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
  });
}

/** Colours the page, and remembers it in the browser so that the next start does not flash the other theme. */
export function applyTheme(theme: Settings['theme']): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(KEY, theme);
  colorBar();
}

/** The look of a classic terminal, for the whole app. Works with both dark and light. */
export function applyTerminal(isOn: boolean): void {
  document.documentElement.classList.toggle('terminal', isOn);
  localStorage.setItem(TERMINAL, isOn ? 'on' : 'off');
  colorBar();
}

/** The look for computers. On phones and tablets, the one of their system stays. */
export function applyDesign(design: Settings['design']): void {
  const { classList } = document.documentElement;
  classList.remove(...LOOKS);
  classList.add(lookNow(design, deviceName()));
  localStorage.setItem(DESIGN, design);
  colorBar();
}

export function applySavedTheme(): void {
  const design = localStorage.getItem(DESIGN);
  applyDesign(design === 'y2k' || design === 'classic' ? design : 'neo');
  applyTerminal(localStorage.getItem(TERMINAL) === 'on');
  applyTheme(localStorage.getItem(KEY) === 'light' ? 'light' : 'dark');
}
