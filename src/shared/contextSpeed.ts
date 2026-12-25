import { compactAtPercent } from './types.js';

/** Tokens per second that Qwen 4 writes at each context size. Measured on an RTX 3070 (8 GB) with 32 GB of RAM. */
const MEASURED: [contextTokens: number, speed: number][] = [
  [32768, 55.9],
  [65536, 54.9],
  [131072, 48.4],
  [163840, 43.8],
  [196608, 37.7],
  [262144, 18.5],
];
const MEASURED_MODEL = /^Qwen4-35B-A3B/i;
/** An average line of code. */
const TOKENS_PER_LINE = 12;

export interface ContextFacts {
  /** Tokens of conversation that stay word for word before older messages are summarised. */
  room: number;
  linesOfCode: number;
  /** Only known for the model that was measured. */
  speed?: number;
  /** Percentage of speed lost compared with the fastest size. */
  slower?: number;
}

function speedAt(contextTokens: number): number {
  const next = MEASURED.findIndex(([size]) => size >= contextTokens);
  if (next === -1) return MEASURED.at(-1)![1];
  const [size, speed] = MEASURED[next]!;
  const [previousSize, previousSpeed] = MEASURED[next - 1] ?? [size - 1, speed];
  return previousSpeed + ((contextTokens - previousSize) / (size - previousSize)) * (speed - previousSpeed);
}

/** What a context size means for speed and memory, for the slider in Settings. */
export function contextFacts(modelId: string, contextTokens: number): ContextFacts {
  const room = Math.round((contextTokens * compactAtPercent(contextTokens)) / 100_000) * 1000;
  const facts = { room, linesOfCode: Math.round(room / TOKENS_PER_LINE / 100) * 100 };
  if (!MEASURED_MODEL.test(modelId)) return facts;
  const speed = speedAt(contextTokens);
  const fastest = Math.max(...MEASURED.map(([, s]) => s));
  return { ...facts, speed: Math.round(speed), slower: Math.round((1 - speed / fastest) * 100) };
}
