import { existsSync } from 'node:fs';
import path from 'node:path';
import type { FoundMedia, MediaFamily, MediaKind } from '../../shared/media.js';
import { MODELS_DIR } from '../config.js';
import { MEDIA_FOLDER } from '../llama/models.js';
import { RECIPES, rememberModel, type Recipe } from '../media/addedModels.js';
import { isMatureModel } from '../media/mature.js';
import { isModelInstalled, kindOf, locate } from '../media/mediaModels.js';
import { rememberSource } from '../modelSources.js';
import { SYSTEM } from '../platform.js';
import { PACKS, type ModelFile } from '../setup/packs.js';
import { install } from '../setup/setup.js';
import { correctWords } from './closeWords.js';
import { listMediaFiles, lookUpFile, lookUpModel, pageOf, preferredFirst, searchModels, type HubFile, type HubModel } from './huggingFace.js';
import { modelDownloads } from './modelDownloads.js';
import { modelLinks } from './modelLinks.js';
import type { Machine } from './speed.js';
import { hubModelSchema, onePerOriginal, repoIn, searchWords } from './suggest.js';

const GIB = 1024 ** 3;
const BILLION = 1e9;
const MAX_FOUND = 6;
/** The engine needs this much for pictures and videos at all. */
const LEAST_GPU_GB = 8;
/** The model has to fit on the graphics card together with the picture that it works on. */
const WORK_GB = 2.5;
const GOOD_VERSION = /[-_.]Q(?:[4-6]_K(?:_[MSL])?|8_0)\.gguf$/i;
/** A complete model of this type in half precision. Half of this is something else, and twice as much is the same with no visible gain. */
const WHOLE_SDXL = { least: 6e9, most: 7.5e9 };
/** The same with everything in one quantized file. Smaller ones lack the parts that read the description. */
const WHOLE_SDXL_GGUF = { least: 3.6e9, most: 4.8e9 };
/** Only a part of a model, made for phones, or used in another way. */
const UNWANTED = /text[-_]?encoder|adreno|\bios\b|controlnet|inpaint|refiner|lora|v-?pred/i;
/** These want other numbers of steps, and each a different one. */
const DISTILLED = /turbo|lightning|hyper|lcm|dmd|distill|[1-8][-_ ]?steps?/i;

/** The parts that a type needs next to the model. The app's own models already bring most of them. */
const COMPANIONS: Record<MediaFamily, ModelFile[]> = {
  image: PACKS.image.files.slice(1),
  reference: PACKS.reference.files.slice(1),
  silentVideo: PACKS.silentVideo.files.slice(1),
  soundVideo: PACKS.soundVideo.files.slice(1),
  sdxl: [{ repo: 'madebyollin/sdxl-vae-fp16-fix', path: 'sdxl_vae.safetensors', to: path.join(MODELS_DIR, MEDIA_FOLDER, 'sdxl_vae.safetensors') }],
};

/** Which type a model has and how it wants to be used. Undefined if it does not run here, or if nobody can tell. */
export function recipeOf({ id, original = '', parameters, topics }: Pick<HubModel, 'id' | 'original' | 'parameters' | 'topics'>): Recipe | undefined {
  const names = `${id} ${original}`;
  if (UNWANTED.test(names)) return undefined;
  const has = (least: number, most: number) => parameters >= least * BILLION && parameters <= most * BILLION;
  if (/z[-_]?image/i.test(names) && has(5.5, 7)) return /turbo/i.test(names) ? 'zTurbo' : /\/z-image$/i.test(original) ? 'zBase' : undefined;
  if (/flux[-_.]?2[-_.]klein/i.test(names) && has(3.5, 4.5)) return /base/i.test(names) ? undefined : 'klein';
  if (/ti2v[-_.]?5b/i.test(names) && has(4.5, 5.5)) return /fastwan/i.test(names) ? 'fastWan' : /turbo/i.test(names) ? 'wanTurbo' : undefined;
  if (topics.includes('sdxl')) return DISTILLED.test(names) ? undefined : 'sdxl';
  return undefined;
}

/** The version in a file name, such as 4 in `model_v04` or `ponyV04`. */
const versionOf = (name: string): number => Math.max(0, ...[...name.matchAll(/v(?:ersion)?[-_]?(\d+)/gi)].map((match) => Number(match[1])));
/** A quantized file is smaller to download. Among several whole checkpoints, the one that fits the name of the repository comes first. */
function rankedSdxl(files: HubFile[], about: string): HubFile[] {
  const wantsIllustrious = /illustrious/i.test(about) && !/sdxl/i.test(about);
  const wantsPony = /pony/i.test(about) && !/sdxl|illustrious/i.test(about);
  const family = (name: string) => {
    const pony = /pony/i.test(name);
    const illustrious = /illustrious/i.test(name);
    if (wantsIllustrious) return illustrious ? 2 : 0;
    if (wantsPony) return pony ? 2 : 0;
    return pony || illustrious ? 0 : 2;
  };
  return [...files].sort((a, b) => family(b.path) - family(a.path) || versionOf(b.path) - versionOf(a.path) || b.bytes - a.bytes);
}

/** The best version for this graphics card, or nothing if none fits. */
export function bestFile(recipe: Recipe, files: HubFile[], gpuGb: number, about = ''): HubFile | undefined {
  const safe = files.filter(({ path: name }) => !UNWANTED.test(name));
  if (recipe === 'sdxl') {
    const whole = (name: string, bytes: number, least: number, most: number) => !name.includes('/') && !DISTILLED.test(name) && bytes >= least && bytes <= most;
    // A ready-made quantized file is preferred, because it is the smaller download of the same model.
    return rankedSdxl(safe.filter(({ path: name, bytes }) => name.endsWith('.gguf') && /[-_.]Q8_0\.gguf$/i.test(name) && whole(name, bytes, WHOLE_SDXL_GGUF.least, WHOLE_SDXL_GGUF.most)), about)[0]
      ?? rankedSdxl(safe.filter(({ path: name, bytes }) => name.endsWith('.safetensors') && whole(name, bytes, WHOLE_SDXL.least, WHOLE_SDXL.most)), about)[0];
  }
  return safe.filter(({ path: name, bytes }) => GOOD_VERSION.test(name) && bytes / GIB <= gpuGb - WORK_GB).sort((a, b) => b.bytes - a.bytes)[0];
}

/** Two people may give their files the same name. */
const fileName = (repo: string, file: string): string => `${repo.split('/')[0] ?? ''}_${path.posix.basename(file)}`;
const idOf = (repo: string, file: string) => `hub:${fileName(repo, file)}` as const;
const isHere = (file: ModelFile): boolean => existsSync(locate(path.basename(file.to)));

const search = async (filters: Record<string, string>, signal?: AbortSignal): Promise<HubModel[]> => {
  const found = await modelLinks.search(`media ${new URLSearchParams(filters).toString()}`, hubModelSchema, () => searchModels(filters, signal));
  // The site marks this type with a word that has a colon, which is no topic.
  return filters.filter ? found.map((m) => ({ ...m, topics: [...m.topics, 'sdxl'] })) : found;
};
const TYPE_NAMES: Partial<Record<Recipe, string>> = { sdxl: ' sdxl stable diffusion xl checkpoint pony illustrious ' };
const SDXL = { filter: 'diffusers:StableDiffusionXLPipeline' };
/** Whole checkpoints are often tagged only with this word, without the Diffusers pipeline. */
const SDXL_CHECKPOINT = { filter: 'sdxl' };
const SEARCHES: Record<MediaKind, Record<string, string>[]> = {
  image: [{ search: 'z-image' }, { search: 'flux.2-klein' }, SDXL, SDXL_CHECKPOINT],
  video: [{ search: 'fastwan' }, { search: 'wan2.2 ti2v 5b turbo' }],
};

const isForAdults = ({ id, original = '', topics }: HubModel): boolean => isMatureModel(id, original, ...topics);
interface Offer { found: FoundMedia; recipe: Recipe }

async function offerOf(model: HubModel, machine: Machine, signal?: AbortSignal): Promise<Offer | undefined> {
  if (model.isGated) return undefined;
  const files = await listMediaFiles(model.id, signal, model.revision);
  const about = `${model.id} ${model.original ?? ''}`;
  // A named checkpoint may have no Diffusers tag. A whole file of the right size is enough to know the type.
  const recipe = recipeOf(model) ?? (bestFile('sdxl', files, machine.gpuGb, about) ? 'sdxl' : undefined);
  if (!recipe) return undefined;
  const file = bestFile(recipe, files, machine.gpuGb, about);
  const { family, detail } = RECIPES[recipe];
  if (!file || isAdded(idOf(model.id, file.path))) return undefined;
  // The app's own model of this type is the same one.
  if (family !== 'sdxl' && PACKS[family].files[0]?.repo === model.id && isModelInstalled(family)) return undefined;
  const missing = COMPANIONS[family].filter((f) => !isHere(f));
  const others = await Promise.all(missing.map((f) => lookUpFile(f.repo, f.path, signal)));
  const isMature = isForAdults(model) || isMatureModel(file.path);
  return {
    recipe,
    found: {
      repo: model.id, file: file.path, kind: kindOf(family), bytes: [file, ...others].reduce((sum, f) => sum + f.bytes, 0), quantizedBy: model.id.split('/')[0] ?? model.id, page: pageOf(model.id), detail,
      ...(model.license ? { license: model.license } : {}), ...(isMature ? { isMature } : {}),
    },
  };
}
function isAdded(id: `hub:${string}`): boolean {
  try {
    return isModelInstalled(id);
  } catch {
    return false; // never added
  }
}

/** Why no picture or video model runs on this computer, if that is so. */
export function whyNoMedia(machine: Machine): string | undefined {
  if (SYSTEM !== 'windows') return 'The engine for pictures and videos only comes ready-made for Windows.';
  if (machine.isLowSpec) return `Pictures and videos are off in low-spec mode. They need an NVIDIA graphics card with ${LEAST_GPU_GB} GB.`;
  return machine.gpuGb < LEAST_GPU_GB ? `Pictures and videos need an NVIDIA graphics card with ${LEAST_GPU_GB} GB, and this computer has ${machine.gpuGb} GB.` : undefined;
}

async function offers(kind: MediaKind, description: string, machine: Machine, signal?: AbortSignal, isNamed = false): Promise<Offer[]> {
  if (whyNoMedia(machine)) return [];
  const repo = repoIn(description);
  if (repo) {
    // The name is looked up directly. A search only finds quantized chat models, or Diffusers pipelines.
    const itself = await lookUpModel(repo, signal);
    const offer = itself ? await offerOf(itself, machine, signal) : undefined;
    return offer?.found.kind === kind ? [offer] : [];
  }
  const usual = (await Promise.all(SEARCHES[kind].map((filters) => search(filters, signal)))).flat();
  const said = searchWords(description).filter((word) => !/^(?:image|picture|photo|video|generation|generator|maker|make)s?$/.test(word));
  const words = correctWords(said, usual.map((m) => m.id)) ?? said;
  const special = words.length > 0 ? (await Promise.all([search({ search: words.join(' ') }, signal), ...(kind === 'image' ? [search({ ...SDXL, search: words.join(' ') }, signal), search({ ...SDXL_CHECKPOINT, search: words.join(' ') }, signal)] : [])])).flat() : [];
  // Whoever writes "SDXL" means the type, and its best models do not have that word in their names.
  const matches = (m: HubModel) => words.filter((word) => (TYPE_NAMES[recipeOf(m) ?? 'zBase'] ?? '').includes(` ${word} `) || m.id.toLowerCase().replace(/[-_]/g, '').includes(word.replace(/[-_]/g, ''))).length;
  const all = [...new Map([...usual, ...special].map((m) => [m.id, m])).values()].filter((m) => { const recipe = recipeOf(m); return recipe && kindOf(RECIPES[recipe].family) === kind; });
  // Models for sexual content are found like all others, and marked. They are only not suggested to somebody who typed nothing.
  const fitting = all.some((m) => matches(m) > 0) ? all.filter((m) => matches(m) > 0) : isNamed ? [] : all.filter((m) => !isForAdults(m));
  const best = preferredFirst(onePerOriginal(fitting)).sort((a, b) => matches(b) - matches(a)).slice(0, 2 * MAX_FOUND);
  // One that cannot be read right now must not hide the others.
  const found = await Promise.all(best.map((m) => offerOf(m, machine, signal).catch(() => undefined)));
  return found.filter((o) => o !== undefined).slice(0, MAX_FOUND);
}

/** Picture or video models on Hugging Face that run in the app's engine and fit on this computer. With `isNamed`, nothing else is offered if none has that name. */
export const findMedia = async (kind: MediaKind, description: string, machine: Machine, signal?: AbortSignal, isNamed = false): Promise<FoundMedia[]> => (await offers(kind, description, machine, signal, isNamed)).map(({ found }) => found);

/** The model of a repository, whatever it makes. */
export async function mediaAt(repo: string, machine: Machine, signal?: AbortSignal): Promise<FoundMedia | undefined> {
  return (await findMedia('image', repo, machine, signal))[0] ?? (await findMedia('video', repo, machine, signal))[0];
}

/** Downloads a model and everything it still needs, in the background. Every file is compared with the fingerprint from Hugging Face. */
export async function downloadMediaModel(repo: string, machine: Machine, signal?: AbortSignal): Promise<void> {
  if (modelDownloads.isBusy) throw new Error('Another model is still being downloaded.');
  const problem = whyNoMedia(machine);
  if (problem) throw new Error(problem);
  const [offer] = [...(await offers('image', repo, machine, signal)), ...(await offers('video', repo, machine, signal))];
  if (!offer) throw new Error(`${repo} is already here, or it cannot run in this app.`);
  const { recipe, found: { file, isMature } } = offer;
  const { family } = RECIPES[recipe];
  const saved = fileName(repo, file);
  const name = path.parse(saved).name.replace(/^[^_]*_/, '');
  const files = [{ repo, path: file, to: path.join(MODELS_DIR, MEDIA_FOLDER, saved) }, ...COMPANIONS[family].filter((f) => !isHere(f))];
  void install([{ engines: ['media', 'ffmpeg'], files }], undefined, modelDownloads, name).then(() => {
    if (modelDownloads.status?.state !== 'done') return;
    rememberModel({ id: idOf(repo, file), name, recipe, file: saved, repo, ...(isMature ? { isMature } : {}) });
    rememberSource(name, repo);
  });
}
