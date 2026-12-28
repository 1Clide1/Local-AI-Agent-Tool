import { existsSync } from 'node:fs';
import path from 'node:path';
import type { PackId, SetupPack } from '../../shared/types.js';
import { SYSTEM, programName, type System } from '../platform.js';
import { MODELS_DIR, ROOT, ffmpegPath, llamaServerPath, mediaServerPath, whisperPath } from '../config.js';
import { MEDIA_FOLDER } from '../llama/models.js';
import { isModelInstalled } from '../media/mediaModels.js';
import { modelDirs } from '../modelFolders.js';
import { VOICE_SOURCES, findSpeaker } from '../speech/speaker.js';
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
  /**
   * Ready-made builds from the makers for this system, or where to look up a build that changes often.
   * Missing if the maker has none. Then `help` leads to the official instructions.
   */
  archives?: Archive[] | { repo: string; tag: string; file: string };
  help: string;
  /** Copy only the program and not what is next to it. */
  onlyProgram?: boolean;
}

const release = (repo: string, tag: string, file: string, bytes: number, sha256: string): Archive => ({
  url: `https://github.com/${repo}/releases/download/${tag}/${file}`, bytes, sha256,
});
const vendor = (name: string) => path.join(ROOT, 'vendor', name, 'bin');

const LLAMA = 'ggml-org/llama.cpp';
const WHISPER = 'ggml-org/whisper.cpp';
const llama = (file: string, bytes: number, sha256: string) => release(LLAMA, 'b13708', file, bytes, sha256);
const whisper = (file: string, bytes: number, sha256: string) => release(WHISPER, 'b5907', file, bytes, sha256);
/** System and processor, such as "linux-x64". */
const TARGET = `${SYSTEM}-${process.arch}`;

/** For NVIDIA cards. The first archive holds NVIDIA's libraries. */
const LLAMA_CUDA: Record<string, Archive[]> = {
  'windows-x64': [
    llama('cudart-llama-bin-win-cuda-13.5-x64.zip', 426_314_199, 'c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba'),
    llama('llama-b13708-bin-win-cuda-13.5-x64.zip', 229_816_815, 'c8352a9b85b499369ad5a692971e2b648431ec20338c4eba86a0585c45968d19'),
  ],
  'linux-x64': [
    llama('cudart-llama-b13708-bin-ubuntu-cuda-13.5-x64.tar.gz', 444_078_802, 'c329a658e5e9e12df53783723ed4ef14fa837c3c43ee7f96ebba9a67ff5c1c6a'),
    llama('llama-b13708-bin-ubuntu-cuda-13.5-x64.tar.gz', 227_643_843, 'db6d1890b4a3007eda7aff7f170c291af766d6e2d9942daba8a959eb77ac9cb0'),
  ],
};
/** For everything else. Vulkan uses graphics chips by AMD and Intel, and falls back to the processor without one. */
const LLAMA_OTHER: Record<string, Archive[]> = {
  'windows-x64': [llama('llama-b13708-bin-win-vulkan-x64.zip', 31_191_924, '0a3da03bb171c3e587044b727765617c1822f0198318dd86b9f4476a761bb680')],
  'windows-arm64': [llama('llama-b13708-bin-win-cpu-arm64.zip', 15_610_852, '4900ddf70554c374fc2483d820c349d53cbf18231b5bb425f8dbc4305b139606')],
  'linux-x64': [llama('llama-b13708-bin-ubuntu-vulkan-x64.tar.gz', 29_524_701, '1daf217746266b015a78422c55085fa010030209ec444f237a40af1cd025a2f4')],
  'linux-arm64': [llama('llama-b13708-bin-ubuntu-vulkan-arm64.tar.gz', 24_955_981, 'a650c6733392b540c868074f36ae2738f4f7e2b7e62049101740f76b113bd538')],
  'mac-arm64': [llama('llama-b13708-bin-macos-arm64.tar.gz', 17_924_231, '9ae6c3eceefd71c26280680c7bfe62ec4d7c881e08d54491541f85057709edf6')],
};
const WHISPER_ARCHIVES: Record<string, Archive[]> = {
  'windows-x64': [whisper('whisper-bin-x64.zip', 9_168_428, 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b')],
  'windows-arm64': [whisper('whisper-bin-win-cpu-arm64.zip', 4_379_517, '4e522946827dcbc517d3cd7ee8d6cfe760e8143076924ac8513622694aa3ccfd')],
  'linux-x64': [whisper('whisper-bin-ubuntu-x64.tar.gz', 10_413_708, 'a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd')],
  'linux-arm64': [whisper('whisper-bin-ubuntu-arm64.tar.gz', 4_623_550, 'da2e86ac058e1db0281167355428665b82c0d92e4506d186a3894bec55ceefef')],
};

/** The build of llama.cpp for this computer. */
export function llamaArchives(hasNvidia: boolean, target = TARGET): Archive[] | undefined {
  return (hasNvidia ? LLAMA_CUDA[target] : undefined) ?? LLAMA_OTHER[target];
}

/** The versions this app was tested with. */
export const ENGINES = {
  llama: {
    name: 'llama.cpp', folder: vendor('llama.cpp'), program: programName('llama-server'), isInstalled: () => existsSync(llamaServerPath()),
    // Chosen by `llamaArchives` once the graphics card is known.
    help: 'https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md',
  },
  media: {
    name: 'stable-diffusion.cpp', folder: vendor('stable-diffusion.cpp'), program: programName('sd-server'), isInstalled: () => existsSync(mediaServerPath()),
    help: 'https://github.com/leejet/stable-diffusion.cpp',
    archives: [
      release('leejet/stable-diffusion.cpp', 'master-1307-0a45f1e', 'cudart-sd-bin-win-cu12-x64.zip', 563_452_046, 'fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d'),
      release('leejet/stable-diffusion.cpp', 'master-1307-0a45f1e', 'sd-master-0a45f1e-bin-win-cuda12-x64.zip', 450_331_959, 'b5af0f0f6ef5e758646ff217bada1ac2a922890c9ffab1871120efcd1a9f51c7'),
    ],
  },
  ffmpeg: {
    name: 'FFmpeg', folder: vendor('ffmpeg'), program: programName('ffmpeg'), isInstalled: () => existsSync(ffmpegPath()), onlyProgram: true,
    help: 'https://ffmpeg.org/download.html',
    // Rebuilt every day, so its size and fingerprint are looked up.
    archives: { repo: 'BtbN/FFmpeg-Builds', tag: 'latest', file: 'ffmpeg-n8.1-latest-win64-lgpl-8.1.zip' },
  },
  whisper: {
    name: 'whisper.cpp', folder: vendor('whisper.cpp'), program: programName('whisper-cli'), isInstalled: () => existsSync(whisperPath()),
    help: 'https://github.com/ggml-org/whisper.cpp#quick-start', archives: WHISPER_ARCHIVES[TARGET],
  },
} satisfies Record<string, Engine>;
export type EngineName = keyof typeof ENGINES;

export interface ModelFile {
  repo: string;
  /** Path in the repository. */
  path: string;
  to: string;
  /** For small files, whose fingerprints Hugging Face does not list. */
  known?: { revision: string; bytes: number; sha256: string };
}

export interface Pack extends Omit<SetupPack, 'isInstalled' | 'blocked'> {
  /** Systems it was made for. Missing if it runs everywhere. */
  systems?: System[];
  engines: EngineName[];
  files: ModelFile[];
  isInstalled: () => boolean;
}

/** The files of the voice model, with the fingerprints of the version that was tested. */
const KOKORO: [name: string, bytes: number, sha256: string][] = [
  ['model.onnx', 325_560_556, 'b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11'],
  ['tokens.txt', 687, '6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425'],
  ['voices.bin', 28_200_960, '1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29'],
  ['lexicon-us-en.txt', 5_956_885, '7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14'],
  ['espeak-ng-data/en_dict', 166_944, '71bd330ba8a2e3e8076e631508208ef49449d6147c17b7bd2b4b1e1468292e35'],
  ['espeak-ng-data/intonations', 2_040, '3f8af65fd3eda9759a10f021d61361c120871f463515229c925995c7f90918cc'],
  ['espeak-ng-data/lang/gmw/en', 140, '4605d5330801de3641c6e366d15f129ea1f5ffbce8722642aba01ace07ab9c83'],
  ['espeak-ng-data/lang/gmw/en-GB-x-rp', 249, 'd0625af7f58561b1b8cf96fd7f93eee6553bcb3eadb9020ae0757bf96e5115e5'],
  ['espeak-ng-data/lang/gmw/en-US', 257, '41534c2a22df5dd4f1052ff9e1a33a3ea7bff5a26b5c02bdad5ba8ddb7524704'],
  ['espeak-ng-data/phondata', 550_424, '4e0288957874029a8c3c9f41a8f517ad4bf18127046decbdd4b9d1d6807ce3a3'],
  ['espeak-ng-data/phonindex', 39_074, '3ca7b8fa3b42624e4b0f152707e7a39245fce569aa99ea47c055d9e622fcf0c4'],
  ['espeak-ng-data/phontab', 55_796, '886f3fa402cb0ba73d483aa8ad000af47a6b7cc06293c75a97913fba68a530f6'],
];
const KITTEN: [name: string, bytes: number, sha256: string][] = [
  ['model.int8.onnx', 24_370_878, '0ba1e21eda9c8bcc4a70ada7e0d27fefc9ba775aaa037547248ec71f9a3d9b7d'],
  ['tokens.txt', 1_064, '934a4188addc7665dd3410256bb622169242357fbb99d840d9351209b486dabb'],
  ['voices.bin', 3_276_800, 'd520519c4a3519d44fcfcd943ed0b1e3c5da5cee0eea501d922fac1a93cd24dc'],
  ['espeak-ng-data/phondata', 550_424, '4e0288957874029a8c3c9f41a8f517ad4bf18127046decbdd4b9d1d6807ce3a3'],
  ['espeak-ng-data/phonindex', 39_074, '3ca7b8fa3b42624e4b0f152707e7a39245fce569aa99ea47c055d9e622fcf0c4'],
  ['espeak-ng-data/phontab', 55_796, '886f3fa402cb0ba73d483aa8ad000af47a6b7cc06293c75a97913fba68a530f6'],
  ['espeak-ng-data/intonations', 2_040, '3f8af65fd3eda9759a10f021d61361c120871f463515229c925995c7f90918cc'],
  ['espeak-ng-data/en_dict', 166_944, '71bd330ba8a2e3e8076e631508208ef49449d6147c17b7bd2b4b1e1468292e35'],
  ['espeak-ng-data/lang/gmw/en', 140, '4605d5330801de3641c6e366d15f129ea1f5ffbce8722642aba01ace07ab9c83'],
  ['espeak-ng-data/lang/gmw/en-US', 257, '41534c2a22df5dd4f1052ff9e1a33a3ea7bff5a26b5c02bdad5ba8ddb7524704'],
  ['espeak-ng-data/lang/gmw/en-GB-x-rp', 249, 'd0625af7f58561b1b8cf96fd7f93eee6553bcb3eadb9020ae0757bf96e5115e5'],
];

const file = (folder: string, repo: string, filePath: string): ModelFile => ({ repo, path: filePath, to: path.join(MODELS_DIR, folder, path.posix.basename(filePath)) });
const media = (repo: string, filePath: string) => file(MEDIA_FOLDER, repo, filePath);
const WAN = 'FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers';
/** The same model in the format of the engine, made by a maintainer of it. */
const WAN_GGUF = 'Green-Sky/FastWan2.2-TI2V-5B-FullAttn-GGUF';
const LTX = 'unsloth/LTX-2.3-GGUF';
const EYES = 'unsloth/Qwen3.5-4B-GGUF';
/** The app finds the second file next to the model, and then the model can see. */
const EYES_FILES = [file('Qwen3.5-4B-GGUF', EYES, 'Qwen3.5-4B-Q4_K_M.gguf'), file('Qwen3.5-4B-GGUF', EYES, 'mmproj-F16.gguf')];

export const PACKS: Record<PackId, Pack> = {
  chat: {
    id: 'chat', name: 'Chat and code', detail: 'The engine that runs chat models', sizeGb: 0.7, licenses: [],
    engines: ['llama'], files: [], isInstalled: () => ENGINES.llama.isInstalled(),
  },
  voice: {
    id: 'voice', name: 'Voice input', detail: 'Turns English speech into text with Whisper', sizeGb: 0.2, licenses: [],
    engines: ['whisper'], files: [file(SPEECH_FOLDER, 'ggerganov/whisper.cpp', 'ggml-small.en-q5_1.bin')], isInstalled: speechAvailable,
  },
  speaker: {
    id: 'speaker', name: 'Spoken answers', detail: 'Kokoro reads answers aloud with a human voice, female or male', sizeGb: 0.36, licenses: [{ name: 'Kokoro (Apache 2.0)', url: 'https://huggingface.co/hexgrad/Kokoro-82M' }, { name: 'eSpeak NG (GPL 3.0)', url: 'https://github.com/espeak-ng/espeak-ng' }],
    engines: [], isInstalled: () => findSpeaker('kokoro') !== undefined,
    files: KOKORO.map(([name, bytes, sha256]) => ({ repo: 'csukuangfj/kokoro-multi-lang-v1_0', path: name, to: path.join(MODELS_DIR, VOICE_SOURCES.kokoro.folder, name), known: { revision: '8da34122463e59320677a45b8b86ff182ba07c82', bytes, sha256 } })),
  },
  speakerLight: {
    id: 'speakerLight', name: 'Spoken answers, light', detail: 'Kitten TTS reads answers aloud and needs very little memory', sizeGb: 0.03, licenses: [{ name: 'Kitten TTS (Apache 2.0)', url: 'https://github.com/KittenML/KittenTTS' }, { name: 'eSpeak NG (GPL 3.0)', url: 'https://github.com/espeak-ng/espeak-ng' }],
    engines: [], isInstalled: () => findSpeaker('kitten') !== undefined,
    files: KITTEN.map(([name, bytes, sha256]) => ({ repo: 'csukuangfj2/kitten-nano-en-v0_8-int8', path: name, to: path.join(MODELS_DIR, VOICE_SOURCES.kitten.folder, name), known: { revision: '90dfe12687f7822a90e5afc5931b536ba6caf22a', bytes, sha256 } })),
  },
  eyes: {
    id: 'eyes', gpuGb: 4, name: 'Look at photos', detail: 'Qwen 3.5 4B sees the photos that you add, in the chat and as help for pictures and videos', sizeGb: 0.7, licenses: [{ name: 'Qwen 3.5 4B (Apache 2.0)', url: `https://huggingface.co/${EYES}` }],
    engines: ['llama'], files: EYES_FILES, isInstalled: () => EYES_FILES.every(({ to }) => modelDirs().some((dir) => existsSync(path.join(dir, path.relative(MODELS_DIR, to))))),
  },
  image: {
    id: 'image', gpuGb: 8, systems: ['windows'], name: 'Pictures', detail: 'Z-Image Turbo, about 15 seconds for a picture', sizeGb: 9, licenses: [{ name: 'Z-Image Turbo', url: 'https://huggingface.co/unsloth/Z-Image-Turbo-GGUF' }],
    engines: ['media', 'ffmpeg'], isInstalled: () => isModelInstalled('image'),
    files: [
      media('unsloth/Z-Image-Turbo-GGUF', 'z-image-turbo-Q6_K.gguf'),
      media('unsloth/Qwen3-4B-Instruct-2507-GGUF', 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf'),
      media('Comfy-Org/z_image_turbo', 'split_files/vae/ae.safetensors'),
    ],
  },
  reference: {
    id: 'reference', gpuGb: 8, systems: ['windows'], name: 'Reference pictures', detail: 'FLUX.2 klein changes your pictures, or keeps a person, thing or style from them', sizeGb: 8, licenses: [{ name: 'FLUX.2 klein 4B (Apache 2.0)', url: 'https://huggingface.co/unsloth/FLUX.2-klein-4B-GGUF' }],
    engines: ['media', 'ffmpeg'], isInstalled: () => isModelInstalled('reference'),
    files: [
      media('unsloth/FLUX.2-klein-4B-GGUF', 'flux-2-klein-4b-Q8_0.gguf'),
      media('unsloth/Qwen3-4B-GGUF', 'Qwen3-4B-Q4_K_M.gguf'),
      media('Comfy-Org/flux2-klein-4B', 'split_files/vae/flux2-vae.safetensors'),
    ],
  },
  silentVideo: {
    id: 'silentVideo', gpuGb: 8, systems: ['windows'], name: 'Video without sound', detail: 'FastWan 2.2, about 2 minutes for a video', sizeGb: 12, licenses: [{ name: 'FastWan 2.2', url: `https://huggingface.co/${WAN}` }],
    engines: ['media', 'ffmpeg'], isInstalled: () => isModelInstalled('silentVideo'),
    files: [
      { ...media(WAN_GGUF, 'FastWan2.2-TI2V-5B-q8_0.gguf'), to: path.join(MODELS_DIR, MEDIA_FOLDER, 'fastwan_ti2v_5b_q8_0.gguf') },
      media('city96/umt5-xxl-encoder-gguf', 'umt5-xxl-encoder-Q5_K_M.gguf'),
      media('Comfy-Org/Wan_2.2_ComfyUI_Repackaged', 'split_files/vae/wan2.2_vae.safetensors'),
    ],
  },
  soundVideo: {
    id: 'soundVideo', gpuGb: 8, systems: ['windows'], name: 'Video with sound', detail: 'LTX-2.3, about 3 minutes for a video. Free below $10 million yearly revenue', sizeGb: 25,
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
