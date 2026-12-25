import { evenRate } from './frameRate.js';

/** How much the page may move. Weak computers draw less, and nothing in the background while the model needs the processor. */
export const effects = { isLight: false, isPaused: false };

/** Part of the dots, signs and pictures that weak computers draw. */
const LIGHT_SHARE = 0.5;
const LIGHT_FPS = 30;

export const pieces = (count: number): number => (effects.isLight ? Math.ceil(count * LIGHT_SHARE) : count);

/** Pictures per second for a background animation. `chosen` is the user's setting, where 0 follows the monitor. */
export function sceneFps(chosen: number, monitor: number): number {
  const wished = chosen === 0 ? monitor : chosen;
  return evenRate(effects.isLight ? Math.min(wished, LIGHT_FPS) : wished, monitor);
}

/** Phones save their battery, whatever the computer behind the app can do. */
const isPhone = () => matchMedia('(pointer: coarse) and (max-width: 900px)').matches;

export function setEffects(isWeak: boolean, isModelWorking: boolean): void {
  const isLight = isWeak || isPhone();
  effects.isLight = isLight;
  effects.isPaused = isLight && isModelWorking;
  document.documentElement.classList.toggle('light-effects', isLight);
}
