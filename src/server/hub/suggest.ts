import { z } from 'zod';
import type { FoundModel, Speed } from '../../shared/types.js';
import { HttpStatusError } from '../web/fetcher.js';
import { PREFERRED_PUBLISHER, checkRepo, listFiles, pageOf, partsOf, preferredFirst, searchModels, type HubFile, type HubModel } from './huggingFace.js';
import { modelLinks } from './modelLinks.js';

export type ChatPurpose = 'coding' | 'finance';

export interface Machine {
  gpuGb: number;
  ramGb: number;
  /** The graphics chip uses the RAM, so the two do not add up. */
  isShared?: boolean;
  /** Only small, quick models. */
  isLowSpec?: boolean;
}

const GIB = 1024 ** 3;
const BILLION = 1e9;
const MAX_SUGGESTIONS = 5;
const MAX_FOUND = 8;
/** Kept free on the graphics card for the conversation. */
const GPU_RESERVE_GB = 2;
/** Kept free in RAM for the system, the browser and the conversation. Small computers can only spare a part. */
const ramReserveGb = (ramGb: number) => Math.min(10, ramGb * 0.6);
/** For weak computers: larger models answer too slowly there, and smaller ones cannot use tools reliably. */
export const SMALL = { min: 1.5 * BILLION, max: 2.5 * BILLION, count: 3 };
/** Words per second on a laptop's processor, measured with 4 cores and DDR4: about 25 tokens for each GB that is read per token. */
const TOKENS_PER_GB = 25;
/** Below these many tokens per second, reading along gets tedious. */
const FAST_TOKENS = 14;
const MEDIUM_TOKENS = 6;

/** Quantized versions that keep nearly all of the quality. Smaller ones make more mistakes, larger ones are only slower. */
const GOOD_VERSION = /[-_.](?:UD-)?(?:I?Q4_K_[MSX]L?|IQ4_\w+|Q5_K_[MS]|Q6_K)(?:-00001-of-\d{5})?\.gguf$/i;
/** Trained for a small format, so it loses little. Of the packings for models with three values, the engine only runs Q2_0. */
const TRAINED_SMALL = /(?:QAD|QAT)-Q4_0\.gguf$|ternary.*-Q2_0\.gguf$/i;
const NOT_A_CHAT_MODEL = /(?:^|\/)(?:mmproj|mtp|dflash|dspark|imatrix)|mmproj|dflash/i;
/** Changed to ignore their safety training, made for role play, or only for reading scans. They are never suggested. */
const UNWANTED = /un[cs]en[cs]ored|heretic|abliterat|obliterat|nsfw|role-?play|\brp\b|ocr/i;
const isTernary = (name: string) => /ternary/i.test(name);

/** The share of a model that works on each word. Models with "experts" use only a part, so they stay quick in RAM. */
function activeShare({ id, architecture = '', parameters }: HubModel): number {
  const active = /-A(\d+(?:\.\d+)?)B\b/i.exec(id)?.[1];
  const total = /-(\d+(?:\.\d+)?)B-A\d/i.exec(id)?.[1];
  if (active) return Number(active) / (Number(total) || parameters / BILLION || Number(active));
  return /moe|flint|inkling|gpt-oss/i.test(`${architecture} ${id}`) ? 0.15 : 1;
}

function speedOf(model: HubModel, bytes: number, machine: Machine): Speed {
  const gb = bytes / GIB;
  if (gb <= machine.gpuGb - GPU_RESERVE_GB) return 'fast';
  const share = activeShare(model);
  if (!machine.isLowSpec && machine.gpuGb > 0) return share < 1 ? 'medium' : 'slow';
  const tokens = TOKENS_PER_GB / (gb * share);
  return tokens >= FAST_TOKENS ? 'fast' : tokens >= MEDIUM_TOKENS ? 'medium' : 'slow';
}

/** The best quantized version of a model for this computer, or nothing if no good version fits. */
export function bestVersion(model: HubModel, files: HubFile[], machine: Machine): FoundModel | undefined {
  const { gpuGb, ramGb, isShared } = machine;
  const versions = files
    .filter((f) => (GOOD_VERSION.test(f.path) || TRAINED_SMALL.test(f.path)) && !NOT_A_CHAT_MODEL.test(f.path))
    .map((f) => ({ file: f.path, bytes: partsOf(files, f.path).reduce((sum, p) => sum + p.bytes, 0) }))
    .filter((v) => v.bytes > 0)
    .sort((a, b) => a.bytes - b.bytes);
  const memory = (isShared ? 0 : gpuGb) + ramGb - ramReserveGb(ramGb);
  // The largest that fits on the graphics card. Elsewhere the size decides the speed, and Q4_K_M reads quickest among the small ones.
  const chosen = machine.isLowSpec || gpuGb === 0
    ? versions.find((v) => TRAINED_SMALL.test(v.file)) ?? versions.find((v) => /[-_.]Q4_K_M\.gguf$/i.test(v.file)) ?? versions[0]
    : versions.findLast((v) => v.bytes / GIB <= gpuGb - GPU_RESERVE_GB) ?? versions[0];
  if (!chosen || chosen.bytes / GIB > Math.max(memory, gpuGb - GPU_RESERVE_GB)) return undefined;
  const { id, original, license, parameters, downloads, createdAt } = model;
  return {
    repo: id,
    ...chosen,
    quantizedBy: id.split('/')[0] ?? id,
    page: pageOf(id),
    speed: speedOf(model, chosen.bytes, machine),
    parameters,
    downloads,
    uploaded: createdAt.slice(0, 7),
    ...(original ? { original } : {}),
    ...(license ? { license } : {}),
  };
}

const hubModelSchema: z.ZodType<HubModel[]> = z.array(z.object({
  id: z.string(), revision: z.string(), downloads: z.number(), createdAt: z.string(), architecture: z.string().optional(),
  parameters: z.number(), topics: z.array(z.string()), original: z.string().optional(), license: z.string().optional(), isUsable: z.boolean(),
}));

/** Searches Hugging Face, or takes the result of the last day. */
const search = (filters: Record<string, string>, signal?: AbortSignal) =>
  modelLinks.search(new URLSearchParams(filters).toString(), hubModelSchema, async () => (await searchModels(filters, signal)).filter((m) => m.isUsable));

/** Several people quantize the same model. This keeps one of each: the preferred publisher's, or else the most downloaded. */
export function onePerOriginal(models: HubModel[]): HubModel[] {
  const best = new Map<string, HubModel>();
  for (const model of preferredFirst([...models].sort((a, b) => b.downloads - a.downloads))) {
    const name = (model.original ?? model.id).replace(/^.*\/|[-_.]gguf$/gi, '');
    const key = `${name}${isTernary(model.id) ? ' ternary' : ''}`.toLowerCase();
    if (!best.has(key)) best.set(key, model);
  }
  return [...best.values()];
}

/** Picks a version of each model and checks its download link. Models without one that fits are left out. */
async function withLinks(models: HubModel[], machine: Machine, count: number, signal?: AbortSignal): Promise<FoundModel[]> {
  let problem: unknown;
  const found = await Promise.all(models.map(async (model) => {
    try {
      const version = bestVersion(model, await listFiles(model.id, signal, model.revision), machine);
      if (version) await modelLinks.resolve(model.id, version.file, { signal, revision: model.revision });
      return version;
    } catch (error) {
      if (error instanceof HttpStatusError && error.status === 429) throw error;
      problem = error;
      return undefined; // gone or unreachable, so it is not offered
    }
  }));
  const usable = found.filter((m) => m !== undefined);
  // Without a connection nothing can be checked, which is not the same as nothing fitting.
  if (usable.length === 0 && problem !== undefined) throw new Error('Could not reach Hugging Face. Check the internet connection and try again.', { cause: problem });
  return usable.slice(0, count);
}

const SPEED_ORDER: Speed[] = ['fast', 'medium', 'slow'];
const bySpeed = (a: FoundModel, b: FoundModel) => SPEED_ORDER.indexOf(a.speed) - SPEED_ORDER.indexOf(b.speed);
/** Uploads that hardly anybody uses are often broken or not what their name says. */
const MIN_DOWNLOADS = 200;
const isSuggestible = (model: HubModel) => model.isUsable && model.parameters >= SMALL.min && model.downloads >= MIN_DOWNLOADS && !UNWANTED.test(model.id);
const isSmall = ({ parameters }: HubModel) => parameters >= SMALL.min && parameters <= SMALL.max;
const SMALL_SEARCH = { num_parameters: 'min:1B,max:3B' };

/** What to look for on Hugging Face. Makers put the purpose in the name. */
const NAMES: Record<ChatPurpose, string[]> = { coding: ['coder', 'code', 'ornith', 'flint', 'devstral'], finance: ['finance', 'financial'] };

/** Quantized chat models by anyone that can use tools and run on this computer, fastest first. */
export async function suggestModels(purpose: ChatPurpose, machine: Machine, signal?: AbortSignal): Promise<FoundModel[]> {
  const searches = NAMES[purpose].flatMap((name) => [search({ search: name }, signal), search({ search: name, author: PREFERRED_PUBLISHER }, signal)]);
  const models = onePerOriginal((await Promise.all(searches)).flat().filter(isSuggestible));
  const popular = models.sort((a, b) => b.downloads - a.downloads).slice(0, 2 * MAX_SUGGESTIONS);
  const found = (await withLinks(popular, machine, popular.length, signal)).sort(bySpeed);
  const quick = found.filter((m) => m.speed !== 'slow');
  return (quick.length > 0 ? quick : found).slice(0, MAX_SUGGESTIONS);
}

/**
 * Small models that did well in the app's own test on 4 processor cores: answer a question, create, read and edit a file, and run
 * a command. The best one comes first. The search still has to find them, and its other results fill the gaps.
 */
export const TESTED_SMALL: ReadonlyMap<string, string> = new Map([
  ['unsloth/Qwen3.5-2B-GGUF', 'The quickest and most reliable of the small models in our test.'],
  ['unsloth/Qwen3-1.7B-GGUF', 'A bit smaller. Handled most of our test, with a slip now and then.'],
  ['prism-ml/Ternary-Bonsai-2-2B-gguf', 'The smallest. Needs half the memory, but takes twice as long to read.'],
]);

/** The models for weak laptops: about 2 billion parameters, quick on a processor, and able to use tools. Tested ones come first. */
export async function smallModels(machine: Machine, signal?: AbortSignal): Promise<FoundModel[]> {
  const found = await Promise.all([search({ ...SMALL_SEARCH, limit: '100' }, signal), search({ ...SMALL_SEARCH, author: PREFERRED_PUBLISHER }, signal)]);
  const tested = [...TESTED_SMALL.keys()];
  const rank = ({ id }: HubModel) => (TESTED_SMALL.has(id) ? tested.indexOf(id) : tested.length);
  const models = onePerOriginal(found.flat().filter((m) => isSuggestible(m) && isSmall(m)));
  const best = models.sort((a, b) => rank(a) - rank(b) || b.downloads - a.downloads).slice(0, 3 * SMALL.count);
  return withLinks(best, machine, SMALL.count, signal);
}

/** Words that say nothing about what a model is good at. */
const FILLER = new Set(('a an and are at be best better can chat could do download fast find for from get gguf give good great help hugging face huggingface i in is it large llm local machine me ' +
  'model models my need new of on one or quantized quick run runs size small smallest some something that the this tiny to tool tools use using want which with work works would you').split(' '));
/** How people describe a purpose, and the word that makers use in names and topics. */
const SAME: Record<string, string> = {
  coding: 'code', programming: 'code', programmer: 'code', developer: 'code', coder: 'code', scripts: 'code', python: 'code', javascript: 'code', typescript: 'code',
  financial: 'finance', money: 'finance', stocks: 'finance', mathematics: 'math', maths: 'math', calculations: 'math', health: 'medical', medicine: 'medical',
  translate: 'translation', translating: 'translation', stories: 'creative', writing: 'creative', thinking: 'reasoning', logic: 'reasoning',
};
const MAX_WORDS = 4;

/** The words of a description that are worth searching for. */
export function searchWords(description: string): string[] {
  const words = description.toLowerCase().match(/[\p{L}\d][\p{L}\d.]*/gu) ?? [];
  return [...new Set(words.map((w) => w.replace(/\.+$/, '')).filter((w) => w.length > 1 && !FILLER.has(w)).map((w) => SAME[w] ?? w))].slice(0, MAX_WORDS);
}

const matchesOf = ({ id, topics }: HubModel, words: string[]) => words.filter((w) => id.toLowerCase().includes(w) || topics.includes(w));

/**
 * Quantized models by anyone for a description such as "small model that is good at math", a name, or a link.
 * The best matches come first, and among equals the preferred publisher's. If nothing matches, general models for this computer are returned.
 */
export async function findModels(description: string, machine: Machine, signal?: AbortSignal): Promise<FoundModel[]> {
  // Someone may paste the address or the full name of a repository.
  const repo = /(?:^\s*|huggingface\.co\/)([\w-][\w.-]*\/[\w-][\w.-]*)(?=\s*$|[/?#])|huggingface\.co\/([\w-][\w.-]*\/[\w-][\w.-]*)/.exec(description)?.slice(1).find(Boolean);
  const fits = (model: HubModel) => model.isUsable && (!machine.isLowSpec || isSmall(model));
  if (repo) {
    const [author = '', name = ''] = checkRepo(repo).split('/');
    return withLinks((await search({ author, search: name }, signal)).filter((m) => m.id.toLowerCase() === repo.toLowerCase() && fits(m)), machine, 1, signal);
  }
  const words = searchWords(description);
  const size: Record<string, string> = machine.isLowSpec ? SMALL_SEARCH : {};
  // The site finds names that contain all words, so every word is also looked for alone: in names and in topics.
  const filters = [
    ...(words.length > 1 ? [{ search: words.join(' ') }] : []),
    ...words.flatMap((word): Record<string, string>[] => [{ search: word }, { topic: word }]),
  ];
  const searches = filters.map((filter) => search({ ...size, ...filter }, signal));
  const found = [...new Map((await Promise.all(searches)).flat().filter((m) => fits(m) && isSuggestible(m)).map((m) => [m.id, m])).values()];
  const matching = onePerOriginal(found).map((model) => ({ model, matches: matchesOf(model, words) })).filter((m) => m.matches.length > 0);
  if (matching.length === 0) return machine.isLowSpec ? smallModels(machine, signal) : suggestModels('coding', machine, signal);
  const best = matching.sort((a, b) => b.matches.length - a.matches.length).slice(0, 2 * MAX_FOUND);
  const matchesFor = new Map(best.map(({ model, matches }) => [model.id, matches]));
  const models = await withLinks(best.map((m) => m.model), machine, MAX_FOUND, signal);
  return models.map((m) => ({ ...m, matches: matchesFor.get(m.repo) ?? [] }));
}
