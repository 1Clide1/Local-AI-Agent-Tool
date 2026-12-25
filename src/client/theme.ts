import type { Settings } from '../shared/types.js';

const KEY = 'theme';
const BAR_COLORS: Record<Settings['theme'], string> = { dark: '#110d18', light: '#f1ecfa' };

/** Colours the page, and remembers it in the browser so that the next start does not flash the other theme. */
export function applyTheme(theme: Settings['theme']): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLORS[theme]);
  localStorage.setItem(KEY, theme);
}

export function applySavedTheme(): void {
  applyTheme(localStorage.getItem(KEY) === 'light' ? 'light' : 'dark');
}
