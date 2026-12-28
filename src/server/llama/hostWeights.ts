import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.js';

const FILE = path.join(DATA_DIR, 'host-weights.json');
const LINE = /at most the (\d+) MiB of host weights/;
const MIB_PER_GB = 1024;
/** Measured before, so that even the first start chooses the quick way if there is room for it. */
const MEASURED: Record<string, number> = { 'Qwen4-35B-A3B-UD-IQ4_XS': 17.1 };
/** The engine needs about 2 GB next to the weights, and 1 GB should stay free for new programs. */
const EXTRA_GB = 3;

/** Finds in the engine's log how much of a model it keeps in RAM. */
export function hostWeightsIn(log: string): number | undefined {
  const mib = LINE.exec(log)?.[1];
  return mib ? Number(mib) / MIB_PER_GB : undefined;
}

function readAll(file: string): Record<string, number> {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>;
  } catch {
    return {}; // nothing was learned yet
  }
}

/** Remembers it for the next start, which can then choose the best way to load at once. */
export function rememberHostWeights(id: string, gb: number, file = FILE): void {
  const all = readAll(file);
  if (all[id] === gb) return;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...all, [id]: gb }));
}

export const knownHostWeights = (id: string, file = FILE): number | undefined => readAll(file)[id] ?? MEASURED[id];

/**
 * Whether the model should be locked in RAM. The engine itself only does this if 4 GB stay free. Below that it fetches
 * pieces from the drive while it answers, which was 9 times slower at reading and 3 times slower at writing.
 */
export function shouldPin(hostGb: number | undefined, freeGb: number, limitGb = 0): boolean {
  return hostGb !== undefined && freeGb >= hostGb + Math.max(EXTRA_GB, limitGb);
}

/** Before the engine has said how much of a model it keeps in RAM: about this part. */
const USUAL_PART = 0.67;
/** What the engine needs next to the weights, with a long conversation. Measured with Qwen 4: 19.6 GB in all. */
const ENGINE_GB = 2.5;
/**
 * Whether a model would take RAM that other programs need. It then stays in the file cache of the system, which can take it back at any
 * time, so that the computer stays stable. That is slower.
 */
export const mustStayLight = (hostGb: number | undefined, sizeGb: number, freeGb: number, limitGb: number): boolean => freeGb - (hostGb ?? sizeGb * USUAL_PART) - ENGINE_GB < limitGb;
