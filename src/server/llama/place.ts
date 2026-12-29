import type { ModelLoad } from '../../shared/analytics.js';

const MIB_PER_GB = 1024;
/** What the engine keeps outside of the graphics card, and what it needs there for the parts of the model that never move. */
const HOST = /(\d+) MiB of (?:experts|weights) in the CPU/;
const BASE = /--moe-cache-mib\s*: \d+ \(\d+ free - (\d+) model/;

const round = (gb: number): number => Math.round(Math.max(0, gb) * 10) / 10;

/**
 * Where a model lies after its start. A large one is spread, and the engine says how in its log. The rest of its file is only read from the
 * drive when it is needed. `card` is the graphics memory in use before and after the start, in MB.
 */
export function placeOf(log: string, { sizeGb, fitsGpu, hasGpu }: { sizeGb: number; fitsGpu: boolean; hasGpu: boolean }, card?: { before: number; after: number }, knownHostGb?: number): Pick<ModelLoad, 'cardGb' | 'ramGb' | 'ssdGb'> {
  const taken = card && (card.after - card.before) / MIB_PER_GB;
  const onCard = taken === undefined ? {} : { cardGb: round(taken) };
  if (!hasGpu) return { ramGb: round(sizeGb), ssdGb: 0 };
  if (fitsGpu) return { ...onCard, ramGb: 0, ssdGb: 0 };
  const host = HOST.exec(log)?.[1], base = BASE.exec(log)?.[1];
  if (host && base) return { ...onCard, ramGb: round(Number(host) / MIB_PER_GB), ssdGb: round(sizeGb - (Number(host) + Number(base)) / MIB_PER_GB) };
  const ramGb = knownHostGb ?? sizeGb - (taken ?? 0);
  // Without the log, everything that the engine took on the card counts as a part of the model.
  return { ...onCard, ramGb: round(ramGb), ssdGb: round(sizeGb - ramGb - (taken ?? 0)) };
}
