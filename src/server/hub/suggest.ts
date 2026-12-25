import type { HubFile, HubModel } from './huggingFace.js';
import { listFiles, partsOf, topModels } from './huggingFace.js';

export const PURPOSES = ['coding', 'general', 'images', 'video'] as const;
export type Purpose = (typeof PURPOSES)[number];

export interface Machine {
  gpuGb: number;
  ramGb: number;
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
const PUBLISHERS = ['unsloth', 'ggml-org'];
const SEARCHES: Record<'coding' | 'general', string[]> = { coding: ['coder', 'devstral'], general: ['instruct', 'it-GGUF', 'qwen'] };
const MAX_REPOS = 10;
const MAX_SUGGESTIONS = 5;
const GIB = 1024 ** 3;
/** Kept free on the graphics card for the conversation, and in RAM for Windows and other programs. */
const GPU_RESERVE_GB = 2;
const RAM_RESERVE_GB = 10;
/** Versions that keep nearly all of the quality. Smaller ones make more mistakes, larger ones are only slower. */
const GOOD_VERSION = /[-_.](?:UD-)?(?:I?Q4_K_[MSX]L?|IQ4_\w+|Q5_K_[MS]|Q6_K)(?:-00001-of-\d{5})?\.gguf$/i;
const NOT_A_CHAT_MODEL = /(?:^|\/)(?:mmproj|mtp|dflash|imatrix)/i;

/** Models that use only part of themselves for each word stay usable when they are kept in RAM. */
const isMixture = (model: HubModel) => /moe/i.test(model.architecture ?? '') || /-A\d+(?:\.\d+)?B\b/i.test(model.id);

/** The best version of a model for this computer, or nothing if no good version fits. */
export function bestVersion(model: HubModel, files: HubFile[], { gpuGb, ramGb }: Machine): Suggestion | undefined {
  const versions = files
    .filter((f) => GOOD_VERSION.test(f.path) && !NOT_A_CHAT_MODEL.test(f.path))
    .map((f) => ({ file: f.path, bytes: partsOf(files, f.path).reduce((sum, p) => sum + p.bytes, 0) }))
    .filter((v) => v.bytes > 0)
    .sort((a, b) => a.bytes - b.bytes);
  const found = (version: { file: string; bytes: number }, speed: Speed) => ({ repo: model.id, ...version, speed, uploaded: model.createdAt.slice(0, 7) });
  const onGpu = versions.findLast((v) => v.bytes / GIB <= gpuGb - GPU_RESERVE_GB);
  if (onGpu) return found(onGpu, 'fast');
  const smallest = versions[0];
  if (!smallest || smallest.bytes / GIB > gpuGb + ramGb - RAM_RESERVE_GB) return undefined;
  return found(smallest, isMixture(model) ? 'medium' : 'slow');
}

const SPEED_ORDER: Speed[] = ['fast', 'medium', 'slow'];

/** Chat models that can use tools and run on this computer, fastest first. */
export async function suggestModels(purpose: 'coding' | 'general', machine: Machine, signal?: AbortSignal): Promise<Suggestion[]> {
  const searches = PUBLISHERS.flatMap((author) => SEARCHES[purpose].map((search) => topModels({ author, search }, signal)));
  const found = (await Promise.all(searches)).flat().filter((m) => m.usesTools);
  // Least downloaded first, so that the most downloaded copy of a model is the one that stays.
  const byName = new Map(found.sort((a, b) => a.downloads - b.downloads).map((m) => [m.id.split('/')[1], m]));
  const unique = [...byName.values()].sort((a, b) => b.downloads - a.downloads).slice(0, MAX_REPOS);
  const versions = await Promise.all(unique.map(async (m) => bestVersion(m, await listFiles(m.id, signal).catch(() => []), machine)));
  const rank = (s: Suggestion) => SPEED_ORDER.indexOf(s.speed);
  return versions.filter((v) => v !== undefined).sort((a, b) => rank(a) - rank(b)).slice(0, MAX_SUGGESTIONS);
}

/** Picture and video makers. Only for information: the app's engine runs chat models. */
export async function mediaModels(purpose: 'images' | 'video', signal?: AbortSignal): Promise<string[]> {
  const kind = purpose === 'images' ? 'text-to-image' : 'text-to-video';
  return (await topModels({ pipeline_tag: kind }, signal)).slice(0, MAX_SUGGESTIONS).map((m) => m.id);
}
