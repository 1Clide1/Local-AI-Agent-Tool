import { compactAtPercent } from './types.js';

type Measurement = [contextTokens: number, speed: number];

/** Tokens per second that models write at each context size. Measured on an RTX 3070 (8 GB) with 32 GB of RAM. Qwen 4 next to an open Chrome, for code, with 5 GB of RAM still free. */
const MEASURED: [model: RegExp, speeds: Measurement[]][] = [
  [/^Qwen4-35B-A3B/i, [[32768, 40.3], [65536, 35.7], [114688, 31.8], [131072, 31.9], [196608, 27], [262144, 22.4]]],
  [/gemma-4-E4B/i, [[32768, 80.2], [65536, 81.3], [98304, 81], [131072, 80.7]]],
  [/^Qwen2\.5-Coder-7B/i, [[32768, 74.2]]],
];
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

/** The speed at any size, estimated from the two measured sizes around it. */
function speedAt(speeds: Measurement[], contextTokens: number): number {
  const next = speeds.findIndex(([size]) => size >= contextTokens);
  const measured = next === -1 ? speeds.at(-1) : speeds[next];
  if (!measured) return 0;
  const [size, speed] = measured;
  if (next === -1) return speed;
  const [previousSize, previousSpeed] = speeds[next - 1] ?? [size - 1, speed];
  return previousSpeed + ((contextTokens - previousSize) / (size - previousSize)) * (speed - previousSpeed);
}

/** What a context size means for speed and memory, for the slider in Settings. */
export function contextFacts(modelId: string, contextTokens: number): ContextFacts {
  const room = Math.round((contextTokens * compactAtPercent(contextTokens)) / 100_000) * 1000;
  const facts = { room, linesOfCode: Math.round(room / TOKENS_PER_LINE / 100) * 100 };
  const speeds = MEASURED.find(([model]) => model.test(modelId))?.[1];
  if (!speeds) return facts;
  const speed = speedAt(speeds, contextTokens);
  const fastest = Math.max(...speeds.map(([, s]) => s));
  return { ...facts, speed: Math.round(speed), slower: Math.round((1 - speed / fastest) * 100) };
}
