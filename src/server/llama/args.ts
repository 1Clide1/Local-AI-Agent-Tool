import { MAX_HELPERS } from '../../shared/agents.js';
import { USUAL_RAM_GB, freeLimit } from '../../shared/load.js';

/** How a model that is too big for the graphics card is kept in RAM. */
export type MemoryMode = 'fast' | 'light';

export interface LaunchOptions {
  memory: MemoryMode;
  model: string;
  vision?: string;
  /** The whole model fits on the graphics card. */
  fitsGpu: boolean;
  /** There is a graphics card for the engine to use. */
  hasGpu: boolean;
  /** Memory of the graphics card, if it is known. */
  gpuGb?: number;
  /** Physical cores of the processor. */
  cores: number;
  ramGb: number;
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
  /** Graphics memory that a second model uses. Windows does not tell the engine about it. */
  reservedGb?: number;
  /** File that replaces the model's own template for messages. */
  template?: string;
}

/** The app leaves the rest of the memory of the graphics card to the system and other programs, so that the computer stays usable. */
export const MOST_USED = 0.75;

/** The main agent and its sub-agents. */
export const AT_ONCE = MAX_HELPERS + 1;
const isShared = (fitsGpu: boolean, hasGpu: boolean): boolean => fitsGpu && hasGpu;
/** RAM of the engine itself, without processed prompts. */
const ENGINE_GB = 3;
/** With the model on the graphics card, the RAM is free to keep the conversations of many chats and agents ready. */
const cacheMb = (isRamFree: boolean, ramGb: number): string => (ramGb < SMALL_RAM_GB ? '256' : isRamFree ? String(Math.max(1, Math.min(Math.round(ramGb / 4), Math.floor(ramGb - USUAL_RAM_GB - freeLimit(ramGb) - ENGINE_GB))) * 1024) : '1024');

const MAX_THREADS = 6;
const SMALL_RAM_GB = 12;

/**
 * Tuned for an RTX 3070 (8 GB), Ryzen 5 3600 (6 cores) and 32 GB of DDR4. Uses less on smaller computers.
 * `--fit` puts as many layers on the GPU as fit and leaves the remaining
 * mixture-of-experts weights in system RAM.
 */
export function launchArgs({ model, vision, memory, fitsGpu, hasGpu, gpuGb = 0, cores, ramGb, predictsAhead, alias, port, contextTokens, promptCache, savedState, pin, reservedGb = 0, template }: LaunchOptions): string[] {
  return [
    '--model', model,
    '--alias', alias,
    '--host', '127.0.0.1',
    '--port', String(port),
    '--ctx-size', String(contextTokens),
    // Halves the memory the conversation takes, which leaves more GPU room for the model.
    '--cache-type-k', 'q8_0',
    '--cache-type-v', 'q8_0',
    // Models that share RAM write one answer at a time, because more would only split the same speed. On the graphics card, six
    // agents write 196 tokens per second together, and one alone 75. They share the memory for conversations.
    '--parallel', isShared(fitsGpu, hasGpu) ? String(AT_ONCE) : '1',
    ...(isShared(fitsGpu, hasGpu) ? ['--kv-unified'] : []),
    '--fit', 'on',
    // Graphics memory left free. A model that shares the RAM would otherwise fill the card completely. For one that fits, the size of the
    // context keeps it below the limit, and a larger reserve could push a part of the model off the card.
    '--fit-target', String((fitsGpu ? 768 : Math.max(512, Math.round(gpuGb * (1 - MOST_USED) * 1024))) + Math.ceil(reservedGb * 1024)),
    // Writing is limited by memory speed, so extra threads slow it down.
    '--threads', String(Math.min(cores, MAX_THREADS)),
    ...(fitsGpu ? ['--batch-size', '2048', '--ubatch-size', '2048'] : []),
    // Keeps the most used experts on the graphics card: 46% faster writing, 60% faster reading than leaving a fixed
    // set there. It picks batch sizes itself, and only locks the model in RAM if at least 4 GB stays free.
    // The processor computes part of what is missing on the card, which is faster than waiting for all of it to arrive.
    ...(hasGpu && !fitsGpu ? ['--moe-cache-fit', '--moe-cache-cpu-share', '0.6'] : []),
    // Light mode leaves the model in Windows' file cache instead: about 36 instead of 47 tokens per second, but it
    // needs 18 GB less of the memory that Windows can promise to programs.
    ...(!fitsGpu && memory === 'light' ? ['--load-mode', 'auto'] : []),
    ...(!fitsGpu && memory === 'fast' && pin ? ['--load-mode', 'dio'] : []),
    // The 11.5 GB n-gram table stays on the SSD and is read on demand.
    '--lazy-mode', 'on',
    // Keeps processed prompts in RAM, so switching chats skips most reprocessing.
    '--cache-ram', cacheMb(fitsGpu && hasGpu, ramGb),
    // Prompts pushed out of RAM go to disk, where they survive a restart.
    '--cache-disk', promptCache,
    '--cache-disk-max-size', '2048',
    '--slot-save-path', savedState,
    // Closer reuse points let new chats share the instructions that every chat starts with.
    '--checkpoint-min-step', '1024',
    '--jinja',
    ...(template ? ['--chat-template-file', template] : []),
    '--no-ui',
    // The module guesses 3 tokens and the model checks them in one go: same text, about 40% faster for code.
    // With 1 token, ordinary text is 12% faster, but code is 19% slower.
    ...(predictsAhead ? ['--spec-type', 'draft-mtp', '--spec-draft-n-max', '3'] : []),
    ...(vision ? ['--mmproj', vision, '--no-mmproj-offload'] : []),
  ];
}
