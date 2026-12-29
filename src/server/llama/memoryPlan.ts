import type { MemoryMode } from './args.js';
import { mustStayLight, shouldPin } from './hostWeights.js';

/** How a model that is too large for the graphics card is spread over the card, the RAM and the SSD. */
export interface MemoryPlan {
  memory: MemoryMode;
  /** Locked in RAM, so that nothing has to be fetched while it answers. */
  pin: boolean;
  /** Uses less RAM next to the model, with these layers completely on the processor. The rest of them stay on the graphics card. */
  lean?: { layersInRam?: number };
}

/** Next to the weights: with few points of return and no kept prompts, or with both. Measured with Qwen 4: 1.3 to 1.5 GB, and up to 2.5. */
const LEAN_ENGINE_GB = 1.45;
const ENGINE_GB = 2.5;
/**
 * What agents and commands take while they work, such as an installation of packages, and a browser with a few new pages. Without this room,
 * a coding test fell to 4.4 GB of free RAM, and the model had to start again three times.
 */
const HEADROOM_GB = 1;
/** Rather this than the file cache. If it gets short, the model makes room later. */
const LEAST_HEADROOM_GB = 0.4;

/**
 * What a layer on the graphics card saves in RAM. Measured with Chrome open and about 23.3 GB of RAM free, for text and code: one layer 25 to 32
 * tokens per second, two 25 to 31, three 18 to 29, four 16 to 28, and always about 500 when reading. In the file cache of the system 14 to 27,
 * and between 96 and 315. More than four do not fit on the card next to the conversation.
 *
 * Whole layers are not the most important part: every word needs all of them, but only a few of the experts in each. The engine keeps the
 * experts that are used most on the card, and a fixed layer takes that room away: 1.3 GB for them without one, 0.7 GB with two, none with
 * four. With 25 GB of RAM free, code was written with 49, 43 and 33 tokens per second. So layers only move there if the RAM gets short.
 */
const SPLITS: { model: RegExp; layers: number; layerGb: number; most: number }[] = [{ model: /^Qwen4-35B-A3B/i, layers: 41, layerGb: 0.44, most: 4 }];

interface Facts {
  id: string;
  sizeGb: number;
  /** What the model keeps in RAM when no layer is fixed on the card. */
  hostGb?: number;
  freeGb: number;
  limitGb: number;
}

/**
 * The quickest way to hold a model that still leaves the RAM free that other programs need: all of it locked in RAM, or a few layers on the
 * graphics card and the rest locked, or, with even less room, in the file cache of the system and on the SSD.
 */
export function planMemory({ id, sizeGb, hostGb, freeGb, limitGb }: Facts): MemoryPlan {
  const split = SPLITS.find(({ model }) => model.test(id));
  // Nobody has measured how other models can be split.
  if (split === undefined || hostGb === undefined) return mustStayLight(hostGb, sizeGb, freeGb, limitGb) ? { memory: 'light', pin: false } : { memory: 'fast', pin: shouldPin(hostGb, freeGb, limitGb) };
  const room = freeGb - limitGb;
  if (hostGb + ENGINE_GB + HEADROOM_GB <= room) return { memory: 'fast', pin: true };
  const fits = (onCard: number, headroom: number) => hostGb - onCard * split.layerGb + LEAN_ENGINE_GB + headroom <= room;
  const numbers = Array.from({ length: split.most + 1 }, (_, onCard) => onCard);
  const onCard = numbers.find((number) => fits(number, HEADROOM_GB)) ?? (fits(split.most, LEAST_HEADROOM_GB) ? split.most : undefined);
  if (onCard === undefined) return { memory: 'light', pin: false };
  return { memory: 'fast', pin: true, lean: onCard === 0 ? {} : { layersInRam: split.layers - onCard } };
}
