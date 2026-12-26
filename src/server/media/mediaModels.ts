import { existsSync } from 'node:fs';
import path from 'node:path';
import type { MediaChoice, MediaKind, MediaSettings, Shape } from '../../shared/media.js';
import { ffmpegPath, mediaServerPath } from '../config.js';
import { MEDIA_FOLDER } from '../llama/models.js';
import { modelDirs } from '../modelFolders.js';
import { must } from '../../shared/must.js';
import type { SkillKind } from '../../shared/skillKind.js';

/** Video has two models: a quick one, and one that makes the sound together with the picture. */
export type MediaModel = 'image' | 'reference' | 'silentVideo' | 'soundVideo';

/** A file can be on any drive that the user moved models to. */
function locate(file: string): string {
  const places = modelDirs().map((dir) => path.join(dir, MEDIA_FOLDER, file));
  return must(places.find((place) => existsSync(place)) ?? places[0], 'models folder');
}

/** Command line options and the file each one needs. */
const FILES: Record<MediaModel, Record<string, string>> = {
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

const CHOICES: MediaChoice[] = [
  { id: 'image', kind: 'image', name: 'Z-Image Turbo', detail: 'Pictures in about 15 seconds. With a reference picture, FLUX.2 klein takes over if it is installed.' },
  { id: 'silentVideo', kind: 'video', name: 'FastWan 2.2', detail: 'Videos of a few seconds without sound, in about 2 minutes.' },
  { id: 'soundVideo', kind: 'video', name: 'LTX-2.3', detail: 'Videos of a few seconds with sound, in about 3 minutes.' },
];
/** What the user can choose in the chat. */
export const mediaChoices = (): MediaChoice[] => CHOICES.filter(({ id }) => isModelInstalled(id));

export const MODEL_NAMES: Record<MediaModel, string> = { image: 'Z-Image Turbo', reference: 'FLUX.2 klein', silentVideo: 'FastWan 2.2', soundVideo: 'LTX-2.3' };

/** The files of a model that are on this computer. */
export function modelFiles(model: MediaModel): string[] {
  return Object.values(FILES[model]).map(locate).filter((file) => existsSync(file));
}

/** Command line for a model. Keeps the graphics card free for the part that is working. */
export function modelArgs(model: MediaModel): string[] {
  const files = Object.entries(FILES[model]).flatMap(([option, file]) => [option, locate(file)]);
  // Keeps the parts that are not in use in RAM. All parts together do not fit on an 8 GB card.
  const memory = ['--offload-to-cpu'];
  // This model is so large that its text reader has to stay on the disk until it is needed.
  if (model === 'soundVideo') memory.push('--params-backend', 'te=disk');
  return [...files, ...memory];
}

/** Whether the engine and every file of a model are on this computer. */
export function isModelInstalled(model: MediaModel): boolean {
  // FFmpeg turns the engine's videos into files that browsers can play.
  if (model !== 'image' && model !== 'reference' && !existsSync(ffmpegPath())) return false;
  return existsSync(mediaServerPath()) && Object.values(FILES[model]).every((file) => existsSync(locate(file)));
}

export function isInstalled(kind: MediaKind): boolean {
  return kind === 'image' ? isModelInstalled('image') : isModelInstalled('silentVideo') || isModelInstalled('soundVideo');
}

const IMAGE_SIZES: Record<Shape, [number, number]> = { square: [1024, 1024], wide: [1216, 832], tall: [832, 1216] };
const VIDEO_SIZES: Record<'silentVideo' | 'soundVideo', [number, number]> = { silentVideo: [832, 480], soundVideo: [768, 512] };

/** The request for one picture or video. All models are distilled, so their steps and guidance are fixed. */
export function mediaRequest(model: MediaModel, prompt: string, settings: MediaSettings, references: Buffer[] = []): Record<string, unknown> {
  const guidance = { txt_cfg: 1 };
  if (model === 'image') {
    const [width, height] = IMAGE_SIZES[settings.image.shape];
    return { prompt, width, height, seed: -1, sample_params: { sample_steps: 8, guidance }, output_format: 'png' };
  }
  if (model === 'reference') {
    const [width, height] = IMAGE_SIZES[settings.image.shape];
    return { prompt, width, height, seed: -1, ref_images: references.map((image) => image.toString('base64')), sample_params: { sample_method: 'euler', sample_steps: 4, guidance }, output_format: 'png' };
  }
  const { shape, seconds } = settings.video;
  const [long, short] = VIDEO_SIZES[model];
  const [width, height] = shape === 'wide' ? [long, short] : [short, long];
  const fps = model === 'soundVideo' ? 24 : 16;
  const sampling =
    model === 'soundVideo'
      ? { sample_method: 'euler', sample_steps: 8, guidance }
      : // The schedule FastWan was trained with.
        { sample_method: 'lcm', sample_steps: 3, custom_sigmas: [1, 0.757, 0.522, 0], guidance };
  return {
    prompt,
    width,
    height,
    seed: -1,
    video_frames: seconds * fps + 1,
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
  ...(isModelInstalled('image') ? ['image' as const] : []),
  ...(isModelInstalled('silentVideo') || isModelInstalled('soundVideo') ? ['video' as const] : []),
];
