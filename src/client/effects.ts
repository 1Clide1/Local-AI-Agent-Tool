import { evenRate } from './frameRate.js';

/** How much the page may move. Weak computers draw less, and nothing moves in the background while a model works. */
export const effects = { isLight: false, isPaused: false, isResting: false };

/** Nothing should move: the user prefers it, or the model needs nearly the whole computer. */
export const isStill = (): boolean => effects.isResting || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Moving pictures behind the text stand still while a model works, and while another program or a game is in front. */
export const isBackgroundStill = (): boolean => effects.isPaused || !document.hasFocus();

const DRAW_MS = 80;
const LIGHT_DRAW_MS = 240;
/** Time between two pictures of an answer that is being written. Drawing it for every word would take work away from the model. */
export const drawMs = (): number => (effects.isLight ? LIGHT_DRAW_MS : DRAW_MS);

/** Part of the dots, signs and pictures that weak computers draw. */
const LIGHT_SHARE = 0.35;
const LIGHT_FPS = 20;

export const pieces = (count: number): number => (effects.isLight ? Math.ceil(count * LIGHT_SHARE) : count);

/** Pictures per second for a background animation. `chosen` is the user's setting, where 0 follows the monitor. */
export function sceneFps(chosen: number, monitor: number): number {
  const wished = chosen === 0 ? monitor : chosen;
  return evenRate(effects.isLight ? Math.min(wished, LIGHT_FPS) : wished, monitor);
}

/** Phones save their battery, whatever the computer behind the app can do. */
const isPhone = () => matchMedia('(pointer: coarse) and (max-width: 900px)').matches;

/** `isResting` is set while a model runs that takes nearly all RAM. Then every animation stops until a smaller one runs, or none. */
export function setEffects(isWeak: boolean, isModelWorking: boolean, isResting: boolean): void {
  effects.isResting = isResting;
  document.documentElement.classList.toggle('resting', isResting);
  const isLight = isWeak || isPhone();
  effects.isLight = isLight;
  effects.isPaused = isModelWorking;
  document.documentElement.classList.toggle('light-effects', isLight);
}
