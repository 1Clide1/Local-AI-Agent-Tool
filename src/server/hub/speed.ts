import type { FoundModel, Speed } from '../../shared/types.js';
import type { HubModel } from './huggingFace.js';

const GIB = 1024 ** 3;
const BILLION = 1e9;
/** Kept free on the graphics card for the conversation. */
export const GPU_RESERVE_GB = 2;

export interface Machine {
  gpu?: string;
  gpuGb: number;
  ramGb: number;
  /** The graphics chip uses the RAM, so the two do not add up. */
  isShared?: boolean;
  /** Only small, quick models. */
  isLowSpec?: boolean;
}

/** From this many tokens per second on, a model counts as fast. */
export const FAST_TOKENS = 80;
/** Below this, reading along gets tedious. */
const SLOW_TOKENS = 14;

/** How many GB per second the memory of common graphics cards delivers, by their makers. The first match counts. */
const CARD_BANDWIDTH: [card: RegExp, gbPerSecond: number][] = [
  [/\b5090\b/, 1792], [/\b5080\b/, 960], [/\b5070 ti\b/i, 896], [/\b5070\b/, 672], [/\b5060\b/, 448],
  [/\b4090\b/, 1008], [/\b4080\b/, 717], [/\b4070 ti super\b/i, 672], [/\b4070\b/, 504], [/\b4060\b/, 272],
  [/\b3090\b/, 936], [/\b3080\b/, 760], [/\b3070 ti\b/i, 608], [/\b3070\b/, 448], [/\b3060 ti\b/i, 448], [/\b3060\b/, 360],
  [/\b2080 ti\b/i, 616], [/\b20[678]0\b/, 448], [/\b1080 ti\b/i, 484],
];
const UNKNOWN_CARD = 300;
/**
 * Writing reads the active part of the model once for every token, and then calculates for a moment. Measured on an RTX 3070: 80 tokens
 * per second with Qwen 2.5 Coder (4.36 GB), 121 with Llama 3.2 (2.46 GB) and 95 with Qwen 3.5 (2.55 GB), which calculates longer.
 */
const ARRIVES = 0.86;
const SECONDS_PER_TOKEN = 0.0014;
const SECONDS_IF_HYBRID = 0.004;
/** The same for models that share the work with RAM. Measured with Qwen 4 on DDR4: 42 tokens per second for 2.56 GB per token. */
const SHARED_GB_PER_SECOND = 107;
/** A model without experts reads everything that is not on the card from RAM. */
const RAM_GB_PER_SECOND = 32;
/** On a laptop's processor, measured with 4 cores and DDR4. */
const PROCESSOR_GB_PER_SECOND = 25;

/** The share of a model that works on each token. Models with "experts" use only a part, so they stay quick in RAM. */
export function activeShare({ id, architecture = '', parameters }: Pick<HubModel, 'id' | 'architecture' | 'parameters'>): number {
  // Reads some of its layers more than once. Measured with Inkling 2 Mini: 21 tokens per second.
  if (/[_-]loop$/.test(architecture)) return 0.35;
  const active = /-A(\d+(?:\.\d+)?)B\b/i.exec(id)?.[1];
  const total = /-(\d+(?:\.\d+)?)B-A\d/i.exec(id)?.[1];
  if (active) return Number(active) / (Number(total) || parameters / BILLION || Number(active));
  return /moe|flint|inkling|gpt-oss/i.test(`${architecture} ${id}`) ? 0.15 : 1;
}

/** About how many tokens per second a model will write on a computer. */
export function estimateTokens(model: Pick<HubModel, 'id' | 'architecture' | 'parameters'>, bytes: number, machine: Machine): number {
  const gb = bytes / GIB;
  const share = activeShare(model);
  const { architecture = '' } = model;
  const room = machine.gpuGb - GPU_RESERVE_GB;
  const card = (CARD_BANDWIDTH.find(([name]) => name.test(machine.gpu ?? ''))?.[1] ?? UNKNOWN_CARD) * ARRIVES;
  if (machine.gpuGb === 0 || machine.isLowSpec) return Math.round(PROCESSOR_GB_PER_SECOND / (gb * share));
  const pause = architecture.startsWith("qwen35") || /qwen3\.5/i.test(model.id) ? SECONDS_IF_HYBRID : SECONDS_PER_TOKEN;
  if (gb <= room) return Math.round(1 / ((gb * share) / card + pause));
  if (share < 1) return Math.round(SHARED_GB_PER_SECOND / (gb * share));
  return Math.round(1 / (Math.max(room, 0) / card + (gb - Math.max(room, 0)) / RAM_GB_PER_SECOND));
}

export const speedFor = (tokens: number): Speed => (tokens >= FAST_TOKENS ? 'fast' : tokens >= SLOW_TOKENS ? 'medium' : 'slow');

const SPEED_ORDER: Speed[] = ['fast', 'medium', 'slow'];
/** Quicker kinds first. Within one kind the order stays, which is by popularity. */
export const bySpeed = (a: FoundModel, b: FoundModel): number => SPEED_ORDER.indexOf(a.speed) - SPEED_ORDER.indexOf(b.speed);
