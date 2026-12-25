import { existsSync } from 'node:fs';
import path from 'node:path';
import type { PackId, SetupPack } from '../../shared/types.js';
import { MODELS_DIR, ROOT, ffmpegPath, llamaServerPath, mediaServerPath, whisperPath } from '../config.js';
import { MEDIA_FOLDER } from '../llama/models.js';
import { isModelInstalled } from '../media/mediaModels.js';
import { SPEECH_FOLDER, speechAvailable } from '../speech/whisper.js';

export interface Archive {
  url: string;
  bytes: number;
  sha256: string;
}

export interface Engine {
  name: string;
  /** Folder that the programs go in. */
  folder: string;
  /** Only the folder of the archive that holds this program is used. */
  program: string;
  isInstalled: () => boolean;
  /** Ready-made builds from the makers, or where to look up a build that changes often. */
  archives: Archive[] | { repo: string; tag: string; file: string };
  /** Copy only the program and not what is next to it. */
  onlyProgram?: boolean;
}

const release = (repo: string, tag: string, file: string, bytes: number, sha256: string): Archive => ({
  url: `https://github.com/${repo}/releases/download/${tag}/${file}`, bytes, sha256,
});
const vendor = (name: string) => path.join(ROOT, 'vendor', name, 'bin');

/** The versions this app was tested with. */
export const ENGINES = {
  llama: {
    name: 'llama.cpp', folder: vendor('llama.cpp'), program: 'llama-server.exe', isInstalled: () => existsSync(llamaServerPath()),
    archives: [
      release('ggml-org/llama.cpp', 'b13708', 'cudart-llama-bin-win-cuda-13.5-x64.zip', 426_314_199, 'c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba'),
      release('ggml-org/llama.cpp', 'b13708', 'llama-b13708-bin-win-cuda-13.5-x64.zip', 229_816_815, 'c8352a9b85b499369ad5a692971e2b648431ec20338c4eba86a0585c45968d19'),
    ],
  },
  media: {
    name: 'stable-diffusion.cpp', folder: vendor('stable-diffusion.cpp'), program: 'sd-server.exe', isInstalled: () => existsSync(mediaServerPath()),
    archives: [
      release('leejet/stable-diffusion.cpp', 'master-1307-0a45f1e', 'cudart-sd-bin-win-cu12-x64.zip', 563_452_046, 'fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d'),
      release('leejet/stable-diffusion.cpp', 'master-1307-0a45f1e', 'sd-master-0a45f1e-bin-win-cuda12-x64.zip', 450_331_959, 'b5af0f0f6ef5e758646ff217bada1ac2a922890c9ffab1871120efcd1a9f51c7'),
    ],
  },
  ffmpeg: {
    name: 'FFmpeg', folder: vendor('ffmpeg'), program: 'ffmpeg.exe', isInstalled: () => existsSync(ffmpegPath()), onlyProgram: true,
    // Rebuilt every day, so its size and fingerprint are looked up.
    archives: { repo: 'BtbN/FFmpeg-Builds', tag: 'latest', file: 'ffmpeg-n8.1-latest-win64-lgpl-8.1.zip' },
  },
  whisper: {
    name: 'whisper.cpp', folder: vendor('whisper.cpp'), program: 'whisper-cli.exe', isInstalled: () => existsSync(whisperPath()),
    archives: [release('ggml-org/whisper.cpp', 'b5907', 'whisper-bin-x64.zip', 9_168_428, 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b')],
  },
} satisfies Record<string, Engine>;
export type EngineName = keyof typeof ENGINES;

export interface ModelFile {
  repo: string;
  /** Path in the repository. */
  path: string;
  to: string;
  /** Shrinks the download to this file with stable-diffusion.cpp and then deletes the download. */
  convertTo?: string;
}

interface Pack extends Omit<SetupPack, 'isInstalled'> {
  engines: EngineName[];
  files: ModelFile[];
  isInstalled: () => boolean;
}

const file = (folder: string, repo: string, filePath: string): ModelFile => ({ repo, path: filePath, to: path.join(MODELS_DIR, folder, path.posix.basename(filePath)) });
const media = (repo: string, filePath: string) => file(MEDIA_FOLDER, repo, filePath);
const WAN = 'FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers';
const LTX = 'unsloth/LTX-2.3-GGUF';

export const PACKS: Record<PackId, Pack> = {
  chat: {
    id: 'chat', name: 'Chat and code', detail: 'The engine that runs chat models', sizeGb: 0.7, licenses: [],
    engines: ['llama'], files: [], isInstalled: () => ENGINES.llama.isInstalled(),
  },
  voice: {
    id: 'voice', name: 'Voice input', detail: 'Turns English speech into text with Whisper', sizeGb: 0.2, licenses: [],
    engines: ['whisper'], files: [file(SPEECH_FOLDER, 'ggerganov/whisper.cpp', 'ggml-small.en-q5_1.bin')], isInstalled: speechAvailable,
  },
  image: {
    id: 'image', gpuGb: 8, name: 'Pictures', detail: 'Z-Image Turbo, about 15 seconds for a picture', sizeGb: 9, licenses: [{ name: 'Z-Image Turbo', url: 'https://huggingface.co/unsloth/Z-Image-Turbo-GGUF' }],
    engines: ['media'], isInstalled: () => isModelInstalled('image'),
    files: [
      media('unsloth/Z-Image-Turbo-GGUF', 'z-image-turbo-Q6_K.gguf'),
      media('unsloth/Qwen3-4B-Instruct-2507-GGUF', 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf'),
      media('Comfy-Org/z_image_turbo', 'split_files/vae/ae.safetensors'),
    ],
  },
  silentVideo: {
    id: 'silentVideo', gpuGb: 8, name: 'Video without sound', detail: 'FastWan 2.2, about 2 minutes for a video', sizeGb: 16, licenses: [{ name: 'FastWan 2.2', url: `https://huggingface.co/${WAN}` }],
    engines: ['media', 'ffmpeg'], isInstalled: () => isModelInstalled('silentVideo'),
    files: [
      { ...media(WAN, 'transformer/diffusion_pytorch_model.safetensors'), convertTo: path.join(MODELS_DIR, MEDIA_FOLDER, 'fastwan_ti2v_5b_q8_0.gguf') },
      media('city96/umt5-xxl-encoder-gguf', 'umt5-xxl-encoder-Q5_K_M.gguf'),
      media('Comfy-Org/Wan_2.2_ComfyUI_Repackaged', 'split_files/vae/wan2.2_vae.safetensors'),
    ],
  },
  soundVideo: {
    id: 'soundVideo', gpuGb: 8, name: 'Video with sound', detail: 'LTX-2.3, about 3 minutes for a video. Free below $10 million yearly revenue', sizeGb: 25,
    licenses: [{ name: 'LTX-2.3', url: `https://huggingface.co/${LTX}` }, { name: 'Gemma 3', url: 'https://ai.google.dev/gemma/terms' }],
    engines: ['media', 'ffmpeg'], isInstalled: () => isModelInstalled('soundVideo'),
    files: [
      media(LTX, 'distilled-1.1/ltx-2.3-22b-distilled-1.1-Q4_K_S.gguf'),
      media(LTX, 'text_encoders/ltx-2.3-22b-distilled_embeddings_connectors.safetensors'),
      media(LTX, 'vae/ltx-2.3-22b-distilled_video_vae.safetensors'),
      media(LTX, 'vae/ltx-2.3-22b-distilled_audio_vae.safetensors'),
      media('unsloth/gemma-3-12b-it-GGUF', 'gemma-3-12b-it-IQ4_XS.gguf'),
    ],
  },
};
