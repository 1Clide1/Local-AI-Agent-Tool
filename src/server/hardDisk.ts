import { ramToLeave } from '../shared/load.js';

/**
 * The rule for models on a hard disk: only the graphics card, the RAM and the processor work with them. The whole model is loaded at the start,
 * and nothing is read from the drive afterwards, because a hard disk is far too slow for the small pieces that a model needs. If it does not
 * fit into the memory, it does not start. On an SSD, what does not fit on the card or into the RAM may stay on the drive.
 */

/** What the engine takes next to the model, with a long conversation, and without a graphics card. */
const ENGINE_GB = 2.5;
const SMALL_ENGINE_GB = 1;
/** Left free on the graphics card for the conversation and for the system. */
const CARD_RESERVE_GB = 2.5;
/** The system itself always needs about this much. */
const SYSTEM_GB = 3;

export interface OnHardDisk {
  name: string;
  /** Such as "D:". */
  drive: string;
  sizeGb: number;
  /** The whole model fits on the graphics card. */
  fitsGpu?: boolean;
  gpuGb: number;
  /** Only some experts are on the card at a time, so all of them have to be in the RAM. */
  hasExperts?: boolean;
  freeGb: number;
  totalGb: number;
  limitsPower: boolean;
}

/** How much RAM has to be free, so that a model on a hard disk can be loaded completely. */
export function ramNeeded({ sizeGb, fitsGpu = false, gpuGb, hasExperts = false, totalGb, limitsPower }: Omit<OnHardDisk, 'name' | 'drive' | 'freeGb'>): number {
  if (fitsGpu) return 0;
  const onCard = hasExperts ? 0 : Math.max(0, gpuGb - CARD_RESERVE_GB);
  return Math.max(0, sizeGb - onCard) + (gpuGb > 0 ? ENGINE_GB : SMALL_ENGINE_GB) + ramToLeave(totalGb, limitsPower);
}

/** Why a model on a hard disk cannot start now. Undefined if there is room for all of it. */
export function whyNotFromHardDisk(model: OnHardDisk): string | undefined {
  const needed = ramNeeded(model);
  if (model.freeGb >= needed) return undefined;
  const { name, drive, freeGb, totalGb } = model;
  const way = needed > totalGb - SYSTEM_GB ? 'This computer does not have enough RAM for that. Move the model to an SSD in Settings, under Models.' : 'Close other programs, or move the model to an SSD in Settings, under Models.';
  return `${name} is on ${drive}, which is a hard disk. Models there have to fit completely into the memory, because a hard disk is too slow to read parts of them while they work. That needs about ${Math.ceil(needed)} GB of free RAM, and ${Math.floor(freeGb)} GB are free. ${way}`;
}
