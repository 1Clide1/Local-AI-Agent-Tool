import type { HubFile, HubModel } from './huggingFace.js';
import { PREFERRED_PUBLISHER, listFiles, partsOf, preferredFirst, topModels } from './huggingFace.js';

export const PURPOSES = ['coding', 'finance', 'images', 'video'] as const;
export type ChatPurpose = 'coding' | 'finance';
export type Purpose = (typeof PURPOSES)[number];

export interface Machine {
  gpuGb: number;
  ramGb: number;
  /** The graphics chip uses the RAM, so the two do not add up. */
  isShared?: boolean;
}

export type Speed = 'fast' | 'medium' | 'slow';

export interface Suggestion {
  repo: string;
  file: string;
  bytes: number;
  speed: Speed;
  uploaded: string;
}

/** Publishers who convert other makers' models without changing them. */
const PUBLISHERS = [PREFERRED_PUBLISHER, 'ggml-org'];
/** Few publishers make finance models, so those are also taken from a publisher who converts nearly everything. */
const SEARCHES: Record<ChatPurpose, { authors: string[]; names: string[] }> = {
  coding: { authors: PUBLISHERS, names: ['coder', 'ornith', 'flint', 'devstral'] },
  finance: { authors: [...PUBLISHERS, 'mradermacher'], names: ['finance', 'financial'] },
};
const MAX_REPOS = 10;
const MAX_SUGGESTIONS = 5;
const GIB = 1024 ** 3;
/** Kept free on the graphics card for the conversation. */
const GPU_RESERVE_GB = 2;
/** Kept free in RAM for Windows, the browser and the conversation. Small computers can only spare a part. */
const ramReserveGb = (ramGb: number) => Math.min(10, ramGb * 0.6);
/** Versions that keep nearly all of the quality. Smaller ones make more mistakes, larger ones are only slower. */
const GOOD_VERSION = /[-_.](?:UD-)?(?:I?Q4_K_[MSX]L?|IQ4_\w+|Q5_K_[MS]|Q6_K)(?:-00001-of-\d{5})?\.gguf$/i;
const NOT_A_CHAT_MODEL = /(?:^|\/)(?:mmproj|mtp|dflash|dspark|imatrix)/i;

/** Models that use only part of themselves for each word stay usable when they are kept in RAM. Not all say so in their data. */
const isMixture = (model: HubModel) => /moe|flint|inkling/i.test(`${model.architecture} ${model.id}`) || /-A\d+(?:\.\d+)?B\b/i.test(model.id);

/** The best version of a model for this computer, or nothing if no good version fits. */
export function bestVersion(model: HubModel, files: HubFile[], { gpuGb, ramGb, isShared }: Machine): Suggestion | undefined {
  const versions = files
    .filter((f) => GOOD_VERSION.test(f.path) && !NOT_A_CHAT_MODEL.test(f.path))
    .map((f) => ({ file: f.path, bytes: partsOf(files, f.path).reduce((sum, p) => sum + p.bytes, 0) }))
    .filter((v) => v.bytes > 0)
    .sort((a, b) => a.bytes - b.bytes);
  const found = (version: { file: string; bytes: number }, speed: Speed) => ({ repo: model.id, ...version, speed, uploaded: model.createdAt.slice(0, 7) });
  const onGpu = versions.findLast((v) => v.bytes / GIB <= gpuGb - GPU_RESERVE_GB);
  if (onGpu) return found(onGpu, 'fast');
  const smallest = versions[0];
  if (!smallest || smallest.bytes / GIB > (isShared ? 0 : gpuGb) + ramGb - ramReserveGb(ramGb)) return undefined;
  return found(smallest, isMixture(model) ? 'medium' : 'slow');
}

const SPEED_ORDER: Speed[] = ['fast', 'medium', 'slow'];

/** Chat models that can use tools and run on this computer, fastest first. */
export async function suggestModels(purpose: ChatPurpose, machine: Machine, signal?: AbortSignal): Promise<Suggestion[]> {
  const { authors, names } = SEARCHES[purpose];
  const searches = authors.flatMap((author) => names.map((search) => topModels({ author, search }, signal)));
  const found = (await Promise.all(searches)).flat().filter((m) => m.usesTools);
  // The last copy of a model is the one that stays, so the preferred publisher has to come last.
  const byName = new Map(preferredFirst(found).reverse().map((m) => [m.id.split('/')[1]!.toLowerCase(), m]));
  const unique = [...byName.values()].sort((a, b) => b.downloads - a.downloads).slice(0, MAX_REPOS);
  const versions = await Promise.all(unique.map(async (m) => bestVersion(m, await listFiles(m.id, signal).catch(() => []), machine)));
  const rank = (s: Suggestion) => SPEED_ORDER.indexOf(s.speed);
  return versions.filter((v) => v !== undefined).sort((a, b) => rank(a) - rank(b)).slice(0, MAX_SUGGESTIONS);
}
