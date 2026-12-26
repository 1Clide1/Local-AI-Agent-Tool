import type { ModelInfo, Settings } from './types.js';

/** The app should leave a quarter of the graphics card to browsers and other programs. */
const MOST_SHARE = 0.75;
/** What the engine and the shortest conversation take on the graphics card next to a model. Measured on an RTX 3070. */
const GPU_EXTRA_GB = 2.35;
/** About this part of a model that shares the RAM ends up there. Measured with Qwen 4: 20 of 30 GB. */
const RAM_PART = 0.67;
/** What the engine keeps in RAM for a model that is on the graphics card. */
const RAM_WITH_GPU_GB = 5;
/** What the system, this app and a browser use before a model is loaded. */
export const USUAL_RAM_GB = 8.5;
/** The least that keeps a computer with 32 GB stable, also while a browser with many tabs is open. */
const LEAST_FREE_GB = 5;
/** Larger computers keep more free, and small ones can only spare a fifth. */
const FREE_SHARE = 0.155;
const SMALL_SHARE = 0.2;
/** How much RAM the app leaves to everything else on a computer: 5 GB of 32, 10 of 64, and 3 of 16. */
export const freeLimit = (ramGb: number): number => Math.round(Math.max(Math.min(LEAST_FREE_GB, ramGb * SMALL_SHARE), ramGb * FREE_SHARE) * 10) / 10;
/** With this much left, nobody notices the model. */
const PLENTY_GB = 10;

type Size = Pick<ModelInfo, 'sizeGb' | 'fitsGpu'>;
type Computer = NonNullable<Settings['computer']>;

/** The RAM that stays free while a model runs. */
const freeWith = ({ sizeGb, fitsGpu }: Size, { gpuGb, ramGb }: Computer): number => ramGb - USUAL_RAM_GB - (gpuGb === 0 ? sizeGb : fitsGpu ? RAM_WITH_GPU_GB : sizeGb * RAM_PART);
/** Whether the app may choose a model by itself. The user can always choose a larger one. */
export const leavesRam = (model: Size, computer: Settings['computer']): boolean => !computer || freeWith(model, computer) >= freeLimit(computer.ramGb);

/** How much of the computer a model takes, for the menu. Undefined if the computer is not known yet. */
export function loadOf(model: Size, computer: Settings['computer']): { usage: 'light' | 'medium' | 'heavy'; text: string } | undefined {
  if (!computer) return undefined;
  const free = Math.max(0, Math.round(freeWith(model, computer)));
  const usage = freeWith(model, computer) < freeLimit(computer.ramGb) ? 'heavy' : free < PLENTY_GB ? 'medium' : 'light';
  const isCardFull = model.fitsGpu && computer.gpuGb > 0 && model.sizeGb + GPU_EXTRA_GB > computer.gpuGb * MOST_SHARE;
  return { usage, text: `${{ light: 'Light', medium: 'Medium', heavy: 'Heavy' }[usage]} RAM usage, about ${free} GB stay free${isCardFull ? ', fills the graphics card' : ''}` };
}
