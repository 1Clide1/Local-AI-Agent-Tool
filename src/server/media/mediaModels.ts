import { isMatureModel, judgePrompt } from './mature.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { MediaChoice, MediaFamily, MediaKind, MediaModelId, MediaSettings, Shape } from '../../shared/media.js';
import { isLowSpec } from '../../shared/lowSpec.js';
import { ffmpegPath, loadSettings, mediaServerPath } from '../config.js';
import { MEDIA_FOLDER } from '../llama/models.js';
import { modelDirs } from '../modelFolders.js';
import { must } from '../../shared/must.js';
import type { SkillKind } from '../../shared/skillKind.js';
import { RECIPES, addedModels, type AddedModel } from './addedModels.js';

/** Video has two families: a quick one, and one that makes the sound together with the picture. */
export type MediaModel = MediaModelId;

const addedOf = (model: MediaModel): AddedModel | undefined => (model.startsWith('hub:') ? addedModels().find(({ id }) => id === model) : undefined);
const isFamily = (model: MediaModel): model is MediaFamily => model in FILES;
/** The family decides which files belong to a model, and what it can make. */
export function familyOf(model: MediaModel): MediaFamily {
  if (isFamily(model)) return model;
  return RECIPES[must(addedOf(model), 'picture or video model').recipe].family;
}
export const kindOf = (family: MediaFamily): MediaKind => (family === 'silentVideo' || family === 'soundVideo' ? 'video' : 'image');

/** A file can be on any drive that the user moved models to. */
export function locate(file: string): string {
  const places = modelDirs().map((dir) => path.join(dir, MEDIA_FOLDER, file));
  return must(places.find((place) => existsSync(place)) ?? places[0], 'models folder');
}

/** Command line options and the file each one needs. */
const FILES: Record<MediaFamily, Record<string, string>> = {
  image: {
    '--diffusion-model': 'z-image-turbo-Q6_K.gguf',
    '--llm': 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    '--vae': 'ae.safetensors',
  },
  // Made for changing pictures and for keeping what is on them.
  reference: {
    '--diffusion-model': 'flux-2-klein-4b-Q8_0.gguf',
    '--llm': 'Qwen3-4B-Q4_K_M.gguf',
    '--vae': 'flux2-vae.safetensors',
  },
  // The model file holds everything else. Its own decoder makes black pictures in half precision, this one does not.
  sdxl: { '--vae': 'sdxl_vae.safetensors' },
  silentVideo: {
    '--diffusion-model': 'fastwan_ti2v_5b_q8_0.gguf',
    '--t5xxl': 'umt5-xxl-encoder-Q5_K_M.gguf',
    '--vae': 'wan2.2_vae.safetensors',
  },
  soundVideo: {
    '--diffusion-model': 'ltx-2.3-22b-distilled-1.1-Q4_K_S.gguf',
    '--llm': 'gemma-3-12b-it-IQ4_XS.gguf',
    '--embeddings-connectors': 'ltx-2.3-22b-distilled_embeddings_connectors.safetensors',
    '--vae': 'ltx-2.3-22b-distilled_video_vae.safetensors',
    '--audio-vae': 'ltx-2.3-22b-distilled_audio_vae.safetensors',
  },
};

/** The option for the file that the model is named after. */
const mainOf = (family: MediaFamily): string => (family === 'sdxl' ? '--model' : '--diffusion-model');
/** A model that was added brings its main file and shares the others with the app's own model of the same family. */
function filesOf(model: MediaModel): Record<string, string> {
  const added = addedOf(model);
  return { ...FILES[familyOf(model)], ...(added ? { [mainOf(familyOf(model))]: added.file } : {}) };
}

const CHOICES: MediaChoice[] = [
  { id: 'image', kind: 'image', name: 'Z-Image Turbo', detail: 'Pictures in about 15 seconds. With a reference picture, FLUX.2 klein takes over if it is installed.' },
  { id: 'reference', kind: 'image', name: 'FLUX.2 klein', detail: 'Stays close to a reference picture, and also paints without one.' },
  { id: 'silentVideo', kind: 'video', name: 'FastWan 2.2', detail: 'Videos of a few seconds without sound, in about 2 minutes.' },
  { id: 'soundVideo', kind: 'video', name: 'LTX-2.3', detail: 'Videos of a few seconds with sound, in about 3 minutes.' },
];
/** What the user can choose in the chat. Nothing on a weak computer, so everything that needs these models is blocked there. */
export const mediaChoices = (): MediaChoice[] => (isLowSpec(loadSettings()) ? [] : [
  ...CHOICES,
  ...addedModels().map(({ id, name, recipe, repo }): MediaChoice => ({ id, name, kind: kindOf(RECIPES[recipe].family), detail: `${RECIPES[recipe].detail} From ${repo}.`, ...(isMature(id) ? { isMature: true } : {}) })),
]).filter(({ id }) => isModelInstalled(id));
/** Whether a model was made for sexual content. */
export const isMature = (model: MediaModel): boolean => {
  const added = addedOf(model);
  return added !== undefined && (added.isMature === true || isMatureModel(added.name, added.repo));
};
/** What makes pictures or videos if the user picked nothing. The app's own models come first, and never one for sexual content. */
export const usualModel = (kind: MediaKind): MediaModel | undefined => mediaChoices().find((choice) => choice.kind === kind && !isMature(choice.id))?.id;

export const MODEL_NAMES: Record<MediaFamily, string> = { image: 'Z-Image Turbo', reference: 'FLUX.2 klein', sdxl: 'Parts for Stable Diffusion XL', silentVideo: 'FastWan 2.2', soundVideo: 'LTX-2.3' };

export const nameOf = (model: MediaModel): string => (isFamily(model) ? MODEL_NAMES[model] : addedOf(model)?.name ?? 'the added model');

/** A picture model that the user can tick before a picture is made. */
export interface PictureModel { id: MediaModel; name: string; detail: string; isMature: boolean }

export const pictureModels = (): PictureModel[] => (isLowSpec(loadSettings()) ? [] : [
  ...mediaChoices().filter(({ kind }) => kind === 'image').map(({ id, name, detail }) => ({ id: id, name, detail: id === 'image' ? 'Follows the words closely, in about 15 seconds.' : detail, isMature: isMature(id) })),
]);

/** Video models that the user added. The two of the app itself are asked for by their sound. */
export const filmModels = (): PictureModel[] => mediaChoices().filter(({ id, kind }) => kind === 'video' && id.startsWith('hub:')).map(({ id, name, detail }) => ({ id, name, detail, isMature: isMature(id) }));

/** The files of a model that are on this computer and go with it when it is moved or deleted. What another model needs too stays. */
export function modelFiles(model: MediaModel): string[] {
  const added = addedOf(model);
  const isNeeded = !added && addedModels().some(({ recipe, file }) => RECIPES[recipe].family === model && existsSync(locate(file)));
  const files = filesOf(model);
  return (added || isNeeded ? [files[mainOf(familyOf(model))] ?? ''] : Object.values(files)).filter(Boolean).map(locate).filter((file) => existsSync(file));
}

/** Every file that a model needs to run, also those that it shares with others. */
export const partsOf = (model: MediaModel): string[] => Object.values(filesOf(model)).filter(Boolean).map(locate);

/** Command line for a model. Keeps the graphics card free for the part that is working. */
export function modelArgs(model: MediaModel, isOnHardDisk = false): string[] {
  const files = Object.entries(filesOf(model)).flatMap(([option, file]) => [option, locate(file)]);
  // Keeps the parts that are not in use in RAM. All parts together do not fit on an 8 GB card.
  const memory = ['--offload-to-cpu'];
  // Its files are not quantized, so the engine does that while it loads them.
  if (familyOf(model) === 'sdxl' && !filesOf(model)['--model']?.endsWith('.gguf')) memory.push('--type', 'q8_0');
  // This model is so large that its text reader stays on the SSD until it is needed. A hard disk is too slow for that.
  if (familyOf(model) === 'soundVideo' && !isOnHardDisk) memory.push('--params-backend', 'te=disk');
  return [...files, ...memory];
}

/** Whether the engine and every file of a model are on this computer. */
export function isModelInstalled(model: MediaModel): boolean {
  // FFmpeg turns the engine's videos into files that browsers can play.
  if (kindOf(familyOf(model)) === 'video' && !existsSync(ffmpegPath())) return false;
  return existsSync(mediaServerPath()) && Object.values(filesOf(model)).every((file) => existsSync(locate(file)));
}

export function isInstalled(kind: MediaKind): boolean {
  return mediaChoices().some((choice) => choice.kind === kind);
}

const IMAGE_SIZES: Record<Shape, [number, number]> = { square: [1024, 1024], wide: [1216, 832], tall: [832, 1216] };
const VIDEO_SIZES: Record<'silentVideo' | 'soundVideo', [number, number]> = { silentVideo: [832, 480], soundVideo: [768, 512] };

const FPS = { silentVideo: 16, soundVideo: 24 };
/** A video from a photo needs a second to change from the photo and to get going, as measured. This many frames are made in addition and cut off. The models want multiples of 4 and 8. */
const START_FRAMES = { silentVideo: 16, soundVideo: 24 };
/** How much to cut off at the beginning of a video from a photo, in seconds, so that it begins in motion. */
export function startSeconds(model: MediaModel): number {
  const family = familyOf(model) === 'soundVideo' ? 'soundVideo' : 'silentVideo';
  return START_FRAMES[family] / FPS[family];
}

/** A picture with exactly the shape of a video, only larger. The engine wants multiples of 16. */
export function firstPictureSize(model: MediaModel, shape: Exclude<Shape, 'square'>): [width: number, height: number] {
  const [long, short] = VIDEO_SIZES[familyOf(model) === 'soundVideo' ? 'soundVideo' : 'silentVideo'].map((side) => side * 1.5) as [number, number];
  return shape === 'wide' ? [long, short] : [short, long];
}

/** Models of this family learned from pictures that were marked with how good they are, and need the marks to do their best. */
const PONY_WORDS = 'score_9, score_8_up, score_7_up';
/** Models of this type show skin without being asked. Whoever did not ask for it does not get it. */
const KEEPS_CLEAN = { words: 'rating_safe', without: 'rating_explicit, rating_questionable, nsfw, nude, underwear, cleavage, bare skin, suggestive pose' };
const POOR = 'score_4, score_5, score_6, lowres, blurry, watermark, signature, deformed';
/** Words that ask for a man or for male anatomy. Without them, a sexual picture of a woman often grows a penis that nobody asked for. */
const ASKED_MALE = /\b(penis(?:es)?|cocks?|dicks?|phallus|men|man|males?|boys?|1boy|hetero|couple|boyfriend|husband)\b/i;
const NO_MALE = 'penis, penis in foreground, extra penis, 1boy, male, man';
const ASKED_NUDE = /\b(nude|naked|fully nude|no clothes|undressed)\b/i;
const NO_CLOTHES = 'clothes, clothing, shirt, dress, pants, underwear, panties, thong, bikini, bra';
/** The words that keep a picture free of what the wish did not ask for. */
export function sdxlNegative(prompt: string, isPlain: boolean): string {
  return [isPlain ? KEEPS_CLEAN.without : '', POOR, ASKED_MALE.test(prompt) ? '' : NO_MALE, ASKED_NUDE.test(prompt) ? NO_CLOTHES : ''].filter(Boolean).join(', ');
}
/** How much a picture may change from the one it starts with, from 0 to 1. */
const KEEPS_COMPOSITION = 0.65;

/** The request for one picture or video. All models are distilled, so their steps and guidance are fixed. */
export function mediaRequest(model: MediaModel, prompt: string, settings: MediaSettings, references: Buffer[] = [], strength = KEEPS_COMPOSITION): Record<string, unknown> {
  const added = addedOf(model);
  const recipe = added && RECIPES[added.recipe];
  const [first] = references;
  // The first picture is where it starts: a picture keeps its composition and colours, and a video begins with it.
  const start = first ? { init_image: first.toString('base64') } : {};
  const startPicture = first ? { ...start, strength } : {};
  const family = familyOf(model);
  const guidance = { txt_cfg: recipe?.guidance ?? 1 };
  if (family === 'image') {
    const [width, height] = settings.image.size ?? IMAGE_SIZES[settings.image.shape];
    return { prompt, ...startPicture, width, height, seed: -1, sample_params: { sample_steps: recipe?.steps ?? 8, guidance }, output_format: 'png' };
  }
  if (family === 'sdxl') {
    const [width, height] = settings.image.size ?? IMAGE_SIZES[settings.image.shape];
    const isPony = /pony/i.test(added?.name ?? '');
    const isPlain = judgePrompt(prompt).kind !== 'mature';
    const words = [...(isPony ? [PONY_WORDS] : []), ...(isPlain && isPony ? [KEEPS_CLEAN.words] : []), prompt].join(', ');
    return { prompt: words, negative_prompt: sdxlNegative(prompt, isPlain), ...startPicture, width, height, seed: -1, sample_params: { sample_method: 'dpm++2m', scheduler: 'karras', sample_steps: RECIPES.sdxl.steps, guidance }, vae_tiling_params: { enabled: true, tile_size_w: 512, tile_size_h: 512 }, output_format: 'png' };
  }
  if (family === 'reference') {
    const [width, height] = settings.image.size ?? IMAGE_SIZES[settings.image.shape];
    return { prompt, width, height, seed: -1, ref_images: references.map((image) => image.toString('base64')), sample_params: { sample_method: 'euler', sample_steps: 4, guidance }, output_format: 'png' };
  }
  const { shape, seconds } = settings.video;
  const [long, short] = VIDEO_SIZES[family];
  const [width, height] = shape === 'wide' ? [long, short] : [short, long];
  const fps = FPS[family];
  const sampling =
    family === 'soundVideo'
      ? { sample_method: 'euler', sample_steps: 8, guidance }
      : added?.recipe === 'wanTurbo'
        ? { sample_method: 'euler', sample_steps: RECIPES.wanTurbo.steps, flow_shift: 5, guidance }
      : // The schedule FastWan was trained with.
        { sample_method: 'lcm', sample_steps: 3, custom_sigmas: [1, 0.757, 0.522, 0], guidance };
  return {
    prompt,
    ...start,
    width,
    height,
    seed: -1,
    video_frames: seconds * fps + 1 + (first ? START_FRAMES[family] : 0),
    fps,
    sample_params: sampling,
    // Decoding a whole video at once does not fit on an 8 GB card.
    vae_tiling_params: { enabled: true, tile_size_w: 256, tile_size_h: 256 },
    output_format: 'avi',
    output_compression: 100, // the best quality
  };
}

/** The small language model that belongs to the picture model. It can also chat, so it reads descriptions too. */
export function readerFile(): string | undefined {
  const file = locate(must(FILES.image['--llm'], 'text model'));
  return existsSync(file) ? file : undefined;
}

/** What the installed models can make. A skill for pictures only helps where pictures can be made. */
export const usableKinds = (): SkillKind[] => [
  'text',
  ...(isInstalled('image') ? ['image' as const] : []),
  ...(isInstalled('video') ? ['video' as const] : []),
];
