import path from 'node:path';
import { MAX_HELPERS } from '../../shared/agents.js';
import { CONTEXT } from '../../shared/types.js';
import { USUAL_RAM_GB, ramToLeave } from '../../shared/load.js';
import { MOST_OF_CARD, threadsFor } from './hardware.js';

/** How a model that is too big for the graphics card is kept in RAM. */
export type MemoryMode = 'fast' | 'light';

export interface LaunchOptions {
  memory: MemoryMode;
  model: string;
  vision?: string;
  /** The whole model fits on the graphics card. */
  fitsGpu: boolean;
  /** It fits, but only just. */
  isTight?: boolean;
  /** There is a graphics card for the engine to use. */
  hasGpu: boolean;
  /** Memory of the graphics card, if it is known. */
  gpuGb?: number;
  /** Physical cores of the processor. */
  cores: number;
  /** What the system counts, which is two for each core of nearly every processor. */
  processors?: number;
  ramGb: number;
  /** RAM that is free right now, if it is known. */
  freeGb?: number;
  /** The model has a built-in module that predicts the next few tokens. */
  predictsAhead: boolean;
  alias: string;
  port: number;
  contextTokens: number;
  /** Folder for processed prompts that no longer fit in RAM. */
  promptCache: string;
  /** Folder where the app saves the open conversation before the model stops. */
  savedState: string;
  /** Locks the model in RAM, also if less than 4 GB stay free. */
  pin?: boolean;
  /** Saves RAM next to the model, and may keep some layers completely on the graphics card. */
  lean?: { layersInRam?: number };
  /** Graphics memory that a second model uses. Windows does not tell the engine about it. */
  reservedGb?: number;
  /** File that replaces the model's own template for messages. */
  template?: string;
  /** Off if the user lets the app use the full power of the computer. */
  limitsPower?: boolean;
}

/** What the desktop itself takes on the card. The engine does not count it as its own, so it would otherwise stay 5% below the limit. */
const DESKTOP_MB = 400;
/** The engine misjudges the card by about this much when layers are fixed on it: 81% instead of 73%. */
const FIXED_LAYERS_MB = 252;

/** The main agent and its sub-agents. */
export const AT_ONCE = MAX_HELPERS + 1;
/**
 * A model that only just fits. Measured with one of 5.4 GB on a card of 8 GB: two answers at once instead of six, and small packages, take
 * 74% instead of 77% and still write 98 tokens per second. With a context of 64K, a part of it moves to the processor: 32 tokens per second.
 */
const TIGHT_AT_ONCE = 2;
const isShared = (fitsGpu: boolean, hasGpu: boolean): boolean => fitsGpu && hasGpu;
/** RAM of the engine itself, without processed prompts. */
const ENGINE_GB = 3;
/**
 * With the model on the graphics card, there is room in the RAM for the conversations of several chats and agents. Not more than an eighth of
 * it, and a third of what is free, because other programs need more later. A fixed 8 GB left only 7 GB free next to two browsers.
 */
const cacheMb = (isRamFree: boolean, ramGb: number, freeGb: number, limitsPower: boolean): string =>
  ramGb < SMALL_RAM_GB || !isRamFree ? '256' : String(Math.max(256, Math.round(Math.min(ramGb / 8, (freeGb - ramToLeave(ramGb, limitsPower) - ENGINE_GB) / 3) * 4) * 256));

/**
 * Qwen 4 keeps its conversation in half the space, which leaves the card to the model: 112K writes as fast as 64K did. In a chat of 61,000
 * tokens it still found all 120 details and copied code without a mistake. Other models were not checked, so they keep the larger format.
 */
const COMPACT = /Qwen4-35B-A3B/i;

const MAX_THREADS = 6;
const SMALL_RAM_GB = 12;

/**
 * Tuned for an RTX 3070 (8 GB), Ryzen 5 3600 (6 cores) and 32 GB of DDR4. Uses less on smaller computers.
 * `--fit` puts as many layers on the GPU as fit and leaves the remaining
 * mixture-of-experts weights in system RAM.
 */
export function launchArgs({ model, vision, memory, fitsGpu, isTight = false, hasGpu, gpuGb = 0, cores, processors = cores * 2, ramGb, freeGb = ramGb - USUAL_RAM_GB, predictsAhead, alias, port, contextTokens, promptCache, savedState, pin, reservedGb = 0, template, lean, limitsPower = true }: LaunchOptions): string[] {
  const stored = hasGpu && !fitsGpu && COMPACT.test(path.basename(model)) ? 'q4_0' : 'q8_0';
  return [
    '--model', model,
    '--alias', alias,
    '--host', '127.0.0.1',
    '--port', String(port),
    '--ctx-size', String(contextTokens),
    // Halves the memory the conversation takes, which leaves more GPU room for the model.
    '--cache-type-k', stored,
    '--cache-type-v', stored,
    // Models that share RAM write one answer at a time, because more would only split the same speed. On the graphics card, six
    // agents write 196 tokens per second together, and one alone 75. They share the memory for conversations.
    '--parallel', isShared(fitsGpu, hasGpu) ? String(isTight ? TIGHT_AT_ONCE : AT_ONCE) : '1',
    ...(isShared(fitsGpu, hasGpu) ? ['--kv-unified'] : []),
    '--fit', 'on',
    // Graphics memory left free. A model that shares the RAM would otherwise fill the card completely. For one that fits, the size of the
    // context keeps it below the limit, and a larger reserve could push a part of the model off the card.
    '--fit-target', String((fitsGpu ? (isTight ? (contextTokens > CONTEXT.min ? 1200 : 1000) : 768) : Math.max(512, Math.round(gpuGb * (1 - (limitsPower ? MOST_OF_CARD : 1)) * 1024) - DESKTOP_MB + (lean?.layersInRam === undefined ? 0 : FIXED_LAYERS_MB))) + Math.ceil(reservedGb * 1024)),
    // Writing is limited by memory speed, so extra threads slow it down.
    '--threads', String(threadsFor(Math.min(cores, MAX_THREADS), processors, limitsPower)),
    // Reading is limited by the processor instead. Measured with two small models on 4 cores: 6 threads read 17% faster than 4.
    ...(hasGpu ? [] : ['--threads-batch', String(threadsFor(processors, processors, limitsPower))]),
    // Smaller packages take less graphics memory.
    ...(fitsGpu ? ['--batch-size', '2048', '--ubatch-size', isTight ? '512' : '2048'] : []),
    // Keeps the most used experts on the graphics card: 46% faster writing, 60% faster reading than leaving a fixed
    // set there. It picks batch sizes itself, and only locks the model in RAM if at least 4 GB stays free.
    // The processor computes part of what is missing on the card, which is faster than waiting for all of it to arrive.
    ...(hasGpu && !fitsGpu ? ['--moe-cache-fit', '--moe-cache-cpu-share', '0.6'] : []),
    ...(lean?.layersInRam === undefined ? [] : ['--n-cpu-moe', String(lean.layersInRam)]),
    // Light mode leaves the model in Windows' file cache instead: about 36 instead of 47 tokens per second, but it
    // needs 18 GB less of the memory that Windows can promise to programs.
    ...(!fitsGpu && memory === 'light' ? ['--load-mode', 'auto'] : []),
    ...(!fitsGpu && memory === 'fast' && pin ? ['--load-mode', 'dio'] : []),
    // The 11.5 GB n-gram table stays on the SSD and is read on demand.
    '--lazy-mode', 'on',
    // Keeps processed prompts in RAM, so switching chats skips most reprocessing.
    '--cache-ram', lean ? '0' : cacheMb(fitsGpu && hasGpu, ramGb, freeGb, limitsPower),
    // Prompts pushed out of RAM go to disk, where they survive a restart.
    '--cache-disk', promptCache,
    '--cache-disk-max-size', '2048',
    '--slot-save-path', savedState,
    // Closer reuse points let new chats share the instructions that every chat starts with.
    '--checkpoint-min-step', '1024',
    // Each point of return takes about 70 MB of RAM. The usual 32 would slowly take 2 GB that other programs need.
    ...(isShared(fitsGpu, hasGpu) ? [] : ['--ctx-checkpoints', lean ? '2' : '8']),
    '--jinja',
    ...(template ? ['--chat-template-file', template] : []),
    '--no-ui',
    // The module guesses 3 tokens and the model checks them in one go: same text, about 40% faster for code.
    // With 1 token, ordinary text is 12% faster, but code is 19% slower.
    ...(predictsAhead ? ['--spec-type', 'draft-mtp', '--spec-draft-n-max', '3', '--cache-type-k-draft', 'q8_0', '--cache-type-v-draft', 'q8_0'] : []),
    ...(vision ? ['--mmproj', vision, '--no-mmproj-offload'] : []),
  ];
}
