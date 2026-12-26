import { z } from 'zod';
import type { FoundModel } from '../../shared/types.js';
import { HttpStatusError } from '../web/fetcher.js';
import { PREFERRED_PUBLISHER, checkRepo, listFiles, pageOf, partsOf, preferredFirst, searchModels, type HubFile, type HubModel } from './huggingFace.js';
import { correctWords } from './closeWords.js';
import { modelLinks } from './modelLinks.js';
import { GPU_RESERVE_GB, bySpeed, estimateTokens, speedFor, type Machine } from './speed.js';

export type ChatPurpose = 'coding' | 'finance';

const GIB = 1024 ** 3;
const BILLION = 1e9;
const MAX_SUGGESTIONS = 5;
const MAX_FOUND = 8;
/** Kept free in RAM for the system, the browser and the conversation. Small computers can only spare a part. */
const ramReserveGb = (ramGb: number) => Math.min(10, ramGb * 0.6);
/** For weak computers: larger models answer too slowly there, and smaller ones cannot use tools reliably. */
export const SMALL = { min: 1.5 * BILLION, max: 2.5 * BILLION, count: 3 };
/** Quantized versions that keep nearly all of the quality. Smaller ones make more mistakes, larger ones are only slower. */
const GOOD_VERSION = /[-_.](?:UD-)?(?:I?Q4_K_[MSX]L?|IQ4_\w+|Q5_K_[MS]|Q6_K)(?:-00001-of-\d{5})?\.gguf$/i;
/** Trained for a small format, so it loses little. Of the packings for models with three values, the engine only runs Q2_0. */
const TRAINED_SMALL = /(?:QAD|QAT)-Q4_0\.gguf$|ternary.*-Q2_0\.gguf$/i;
const NOT_A_CHAT_MODEL = /(?:^|\/)(?:mmproj|mtp|dflash|dspark|imatrix)|mmproj|dflash/i;
/** Changed to ignore their safety training, made for role play, or only for reading scans. They are never suggested. */
const UNWANTED = /\blora\b|un[cs]en[cs]u?o?red|heretic|heresy|unbound|unslop|derestrict|unrestrict|jailbr|jinx|abliterat|obliterat|nsfw|role-?play|\brp\b|ocr/i;
const isTernary = (name: string) => /ternary/i.test(name);

/** Memory for a model and nothing else, in GB. */
const memoryFor = ({ gpuGb, ramGb, isShared }: Machine) => (isShared ? 0 : gpuGb) + ramGb - ramReserveGb(ramGb);

/** The size of the largest model that runs on this computer, in GB. */
export const largestGb = (machine: Machine): number => Math.max(memoryFor(machine), machine.gpuGb - GPU_RESERVE_GB);
/** Why a model cannot be downloaded, because it could never run here. */
export const tooLarge = (bytes: number, machine: Machine): string | undefined =>
  bytes / GIB > largestGb(machine) ? `This model has ${(bytes / GIB).toFixed(0)} GB, and this computer can run models up to about ${Math.floor(largestGb(machine))} GB. Look for a smaller one.` : undefined;

/** The best quantized version of a model for this computer, or nothing if no good version fits. */
export function bestVersion(model: HubModel, files: HubFile[], machine: Machine): FoundModel | undefined {
  const { gpuGb } = machine;
  const versions = files
    .filter((f) => (GOOD_VERSION.test(f.path) || TRAINED_SMALL.test(f.path)) && !NOT_A_CHAT_MODEL.test(f.path))
    .map((f) => ({ file: f.path, bytes: partsOf(files, f.path).reduce((sum, p) => sum + p.bytes, 0) }))
    .filter((v) => v.bytes > 0)
    .sort((a, b) => a.bytes - b.bytes);
  // The largest that fits on the graphics card. Elsewhere the size decides the speed, and Q4_K_M reads quickest among the small ones.
  const chosen = machine.isLowSpec || gpuGb === 0
    ? versions.find((v) => TRAINED_SMALL.test(v.file)) ?? versions.find((v) => /[-_.]Q4_K_M\.gguf$/i.test(v.file)) ?? versions[0]
    : versions.findLast((v) => v.bytes / GIB <= gpuGb - GPU_RESERVE_GB) ?? versions[0];
  if (!chosen || tooLarge(chosen.bytes, machine)) return undefined;
  const { id, original, license, parameters, downloads, createdAt, context, isUntested } = model;
  const tokensPerSecond = estimateTokens(model, chosen.bytes, machine);
  return {
    repo: id,
    ...chosen,
    quantizedBy: id.split('/')[0] ?? id,
    page: pageOf(id),
    tokensPerSecond,
    speed: speedFor(tokensPerSecond),
    ...(context ? { context } : {}),
    ...(isUntested ? { isUntested } : {}),
    parameters,
    downloads,
    uploaded: createdAt.slice(0, 7),
    ...(original ? { original } : {}),
    ...(license ? { license } : {}),
  };
}

export const hubModelSchema: z.ZodType<HubModel[]> = z.array(z.object({
  id: z.string(), revision: z.string(), downloads: z.number(), createdAt: z.string(), architecture: z.string().optional(),
  parameters: z.number(), topics: z.array(z.string()), original: z.string().optional(), license: z.string().optional(), isUsable: z.boolean(), isUntested: z.boolean().optional(), isGated: z.boolean().optional(), context: z.number().optional(),
}));

/** Searches Hugging Face, or takes the result of the last day. Also returns models that cannot run here. */
const searchAll = (filters: Record<string, string>, signal?: AbortSignal) =>
  modelLinks.search(new URLSearchParams({ ...filters, v: '2' }).toString(), hubModelSchema, () => searchModels(filters, signal));
const search = async (filters: Record<string, string>, signal?: AbortSignal) => (await searchAll(filters, signal)).filter((m) => m.isUsable);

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

/** Uploads that hardly anybody uses are often broken or not what their name says. */
const MIN_DOWNLOADS = 200;
/** Somebody who writes "Qwen3 0.6B" wants exactly that size, also if the app would not suggest one so small. */
export const sizeIn = (description: string): string | undefined => /\b\d+(?:\.\d+)?b\b/i.exec(description.replace(/(\d)\s+b\b/gi, '$1b'))?.[0].toLowerCase();
const isSuggestible = (model: HubModel, size?: string) => model.isUsable && !model.isUntested && (model.parameters >= SMALL.min || (size !== undefined && model.id.toLowerCase().split(/[-_/]/).includes(size))) && model.downloads >= MIN_DOWNLOADS && !UNWANTED.test(model.id) && !/cyber|hack/i.test(model.id);
const isSmall = ({ parameters }: HubModel) => parameters >= SMALL.min && parameters <= SMALL.max;
const SMALL_SEARCH = { num_parameters: 'min:1B,max:3B' };

/** What to look for on Hugging Face. Makers put the purpose in the name. */
const NAMES: Record<ChatPurpose, string[]> = { coding: ['coder', 'code', 'ornith', 'flint', 'devstral'], finance: ['finance', 'financial'] };

/** Quantized chat models by anyone that can use tools and run on this computer, fastest first. */
export async function suggestModels(purpose: ChatPurpose, machine: Machine, signal?: AbortSignal): Promise<FoundModel[]> {
  const searches = NAMES[purpose].flatMap((name) => [search({ search: name }, signal), search({ search: name, author: PREFERRED_PUBLISHER }, signal)]);
  const models = onePerOriginal((await Promise.all(searches)).flat().filter((m) => isSuggestible(m)));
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

/** The full name of a repository, if someone typed it or pasted its address. */
export function repoIn(description: string): string | undefined {
  return /(?:^\s*|huggingface\.co\/)([\w-][\w.-]*\/[\w-][\w.-]*)(?=\s*$|[/?#])|huggingface\.co\/([\w-][\w.-]*\/[\w-][\w.-]*)/.exec(description)?.slice(1).find(Boolean);
}

const MAX_VERSIONS = 3;

/** The repository itself if it is quantized, or else the quantized versions that others made of it, whether they run here or not. */
async function versionsOf(repo: string, signal?: AbortSignal): Promise<HubModel[]> {
  const [author = '', name = ''] = checkRepo(repo).split('/');
  const itself = (await searchAll({ author, search: name }, signal)).filter((m) => m.id.toLowerCase() === repo.toLowerCase());
  if (itself.length > 0) return itself;
  const made = await searchAll({ topic: `base_model:quantized:${repo}` }, signal);
  return preferredFirst(made.filter((m) => !UNWANTED.test(m.id)).sort((a, b) => b.downloads - a.downloads));
}

/** Says why a search found nothing to download, so that nobody has to guess. */
export async function whyNothing(description: string, machine: Machine, signal?: AbortSignal): Promise<string> {
  const other = 'Try other words, or the name of another model.';
  const repo = repoIn(description);
  const words = searchWords(description);
  const known = repo ? await versionsOf(repo, signal) : (await searchAll({ search: words.join(' ') }, signal)).filter((m) => !UNWANTED.test(m.id));
  const [first] = preferredFirst(known);
  if (!first) return repo ? `${repo} has no quantized version on Hugging Face, or the name is wrong.` : `Hugging Face has no quantized model with that name. ${other}`;
  const usable = known.filter((m) => m.isUsable);
  if (usable.length === 0) return `${first.id} exists, but it cannot run here: it needs a sign-in, cannot use tools, or the engine of this app does not know its type. ${other}`;
  const best = preferredFirst(usable)[0] ?? first;
  const files = await listFiles(best.id, signal, best.revision);
  const sizes = files.filter((f) => GOOD_VERSION.test(f.path) && !NOT_A_CHAT_MODEL.test(f.path)).map((f) => f.path);
  const smallest = Math.min(...sizes.map((name) => partsOf(files, name).reduce((sum, p) => sum + p.bytes, 0)).filter((bytes) => bytes > 0));
  if (!Number.isFinite(smallest)) return `${best.id} exists, but without a version that keeps enough quality. ${other}`;
  if (best.parameters < SMALL.min && !repo) return `${best.id} exists, but models this small often fail at using tools, so they are not suggested. Paste its whole name to get it anyway.`;
  return `${best.id} exists, but its smallest good version has ${(smallest / GIB).toFixed(0)} GB. ${machine.isLowSpec ? 'This computer is only quick enough for small models.' : `This computer has room for about ${Math.floor(memoryFor(machine))} GB.`} ${other}`;
}

/**
 * Quantized models by anyone for a description such as "small model that is good at math", a name, or a link.
 * The best matches come first, and among equals the preferred publisher's. If nothing matches, general models for this computer are returned,
 * unless only models that are `named` like that are wanted.
 */
export async function findModels(description: string, machine: Machine, signal?: AbortSignal, otherwise: 'similar' | 'named' = 'similar', isCorrected = false): Promise<FoundModel[]> {
  const repo = repoIn(description);
  const fits = (model: HubModel) => model.isUsable && (!machine.isLowSpec || isSmall(model));
  if (repo) {
    const versions = (await versionsOf(repo, signal)).filter(fits);
    return withLinks(versions.slice(0, 2 * MAX_VERSIONS), machine, MAX_VERSIONS, signal);
  }
  const words = searchWords(description);
  const limits: Record<string, string> = machine.isLowSpec ? SMALL_SEARCH : {};
  // The site finds names that contain all words, so every word is also looked for alone: in names and in topics.
  const filters = [
    ...(words.length > 1 ? [{ search: words.join(' ') }] : []),
    ...words.flatMap((word): Record<string, string>[] => [{ search: word }, { topic: word }]),
  ];
  const searches = filters.map((filter) => search({ ...limits, ...filter }, signal));
  const found = [...new Map((await Promise.all(searches)).flat().filter((m) => fits(m) && isSuggestible(m, sizeIn(description))).map((m) => [m.id, m])).values()];
  // Someone who asks for a size, such as 70b, does not want another one.
  const size = words.find((word) => /^\d+(\.\d+)?b$/.test(word));
  const matching = onePerOriginal(found).map((model) => ({ model, matches: matchesOf(model, words) })).filter((m) => m.matches.length > 0 && (!size || m.matches.includes(size)));
  if (matching.length === 0 && !isCorrected) {
    // Nearly right is good enough: the names that exist show what was meant.
    const popular = await Promise.all([search({ author: PREFERRED_PUBLISHER, limit: '100' }, signal), search({ limit: '100' }, signal)]);
    const fixed = correctWords(words, popular.flat().map((m) => m.id));
    if (fixed) return findModels(fixed.join(' '), machine, signal, otherwise, true);
  }
  if (matching.length === 0 && (size || otherwise === 'named')) return [];
  if (matching.length === 0) return machine.isLowSpec ? smallModels(machine, signal) : suggestModels('coding', machine, signal);
  const best = matching.sort((a, b) => b.matches.length - a.matches.length).slice(0, 2 * MAX_FOUND);
  const matchesFor = new Map(best.map(({ model, matches }) => [model.id, matches]));
  const models = await withLinks(best.map((m) => m.model), machine, MAX_FOUND, signal);
  return models.map((m) => ({ ...m, matches: matchesFor.get(m.repo) ?? [] }));
}
