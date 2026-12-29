import type { ModelInfo, Settings, Status } from './types.js';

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
/** Weak computers cannot spare 5 GB. With 2 they still do not run full and crash. Below 8 GB, not even that is there. */
const LEAST_WEAK_GB = 2;
const WEAK_SHARE = 0.25;
/**
 * How much RAM the app leaves to everything else on a computer: 5 GB of 32, 10 of 64, 3 of 16, and 2 of 8. It is a reserve, so that the app
 * can never fill the computer and make it crash.
 */
export const freeLimit = (ramGb: number): number =>
  Math.round(Math.max(Math.min(LEAST_FREE_GB, Math.max(ramGb * SMALL_SHARE, Math.min(LEAST_WEAK_GB, ramGb * WEAK_SHARE))), ramGb * FREE_SHARE) * 10) / 10;
/** What a browser with several tabs needs. It stays free even if the user lets the app use the full power of the computer. */
const FULL_POWER_FREE_GB = 3;
/** How much RAM the app leaves, with the limits on or off. */
export const ramToLeave = (ramGb: number, limitsPower: boolean): number => (limitsPower ? freeLimit(ramGb) : Math.min(FULL_POWER_FREE_GB, freeLimit(ramGb)));
/** With this much left, nobody notices the model. */
const PLENTY_GB = 10;

type Size = Pick<ModelInfo, 'sizeGb' | 'fitsGpu'>;
type Computer = NonNullable<Settings['computer']>;

/** The RAM that stays free while a model runs. */
export const ramLeft = ({ sizeGb, fitsGpu }: Size, { gpuGb, ramGb }: Pick<Computer, 'gpuGb' | 'ramGb'>): number => ramGb - USUAL_RAM_GB - (gpuGb === 0 ? sizeGb : fitsGpu ? RAM_WITH_GPU_GB : sizeGb * RAM_PART);
/** Whether the app may choose a model by itself. The user can always choose a larger one. */
export const leavesRam = (model: Size, computer: Settings['computer']): boolean => !computer || ramLeft(model, computer) >= freeLimit(computer.ramGb);

/** Whether the model that runs or starts right now takes nearly all RAM, such as Qwen 4 on a computer with 32 GB. */
export function isRamFull({ engine, model, models, settings }: Pick<Status, 'engine' | 'settings'> & { model: Pick<Status['model'], 'state' | 'id'>; models: (Size & Pick<ModelInfo, 'id'>)[] }): boolean {
  const running = engine === 'chat' && (model.state === 'ready' || model.state === 'starting') ? models.find(({ id }) => id === model.id) : undefined;
  return running !== undefined && !leavesRam(running, settings.computer);
}

/** The model fits on the graphics card, but only with more than three quarters of it. */
export const fillsCard = ({ sizeGb, fitsGpu }: Size, gpuGb: number): boolean => fitsGpu && gpuGb > 0 && sizeGb + GPU_EXTRA_GB > gpuGb * MOST_SHARE;

/** How much of the computer a model takes, for the menu. Undefined if the computer is not known yet. */
export function loadOf(model: Size, computer: Settings['computer']): { usage: 'light' | 'medium' | 'heavy'; text: string } | undefined {
  if (!computer) return undefined;
  const free = Math.max(0, Math.round(ramLeft(model, computer)));
  const usage = ramLeft(model, computer) < freeLimit(computer.ramGb) ? 'heavy' : free < PLENTY_GB ? 'medium' : 'light';
  return { usage, text: `${{ light: 'Light', medium: 'Medium', heavy: 'Heavy' }[usage]} RAM usage, about ${free} GB stay free${fillsCard(model, computer.gpuGb) ? ', fills the graphics card' : ''}` };
}
