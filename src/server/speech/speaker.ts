import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { threadsFor } from '../llama/hardware.js';
import { encodeWav } from '../../shared/wav.js';
import type { VoiceKind, VoiceModel } from '../../shared/types.js';
import { trimSilence } from './trim.js';
import { modelDirs } from '../modelFolders.js';

/** The part of espeak-ng that turns English words into sounds. */
const SOUNDS = ['phondata', 'phonindex', 'phontab', 'intonations', 'en_dict', 'lang/gmw/en', 'lang/gmw/en-US', 'lang/gmw/en-GB-x-rp'].map((name) => `espeak-ng-data/${name}`);

interface VoiceSource {
  folder: string;
  files: string[];
  /** The number of each voice in the model. */
  voices: Record<ModelVoice, number>;
  threads: number;
}
/** Measured on a Ryzen 5 3600. Kokoro speaks 2.1 times as fast as one listens with 2 threads, 2.8 times with 4, and no faster with 6. */
export const VOICE_SOURCES: Record<VoiceModel, VoiceSource> = {
  // Not the smaller int8 version: processors without special commands for it, like this one, need three times as long and leave gaps.
  kokoro: { folder: 'speaker-kokoro', files: ['model.onnx', 'tokens.txt', 'voices.bin', 'lexicon-us-en.txt', ...SOUNDS], voices: { female: 3, male: 16 }, threads: 4 },
  // More than two hardly make it faster, and the chat model needs the others.
  kitten: { folder: 'speaker', files: ['model.int8.onnx', 'tokens.txt', 'voices.bin', ...SOUNDS], voices: { female: 3, male: 2 }, threads: 2 },
};

/** SAM needs no model and speaks in the browser. */
type ModelVoice = Exclude<VoiceKind, 'sam'>;

/** It takes up to 600 MB of RAM, so it goes after a while without use. */
const KEEP_MS = 5 * 60_000;
export const MAX_SPOKEN_CHARS = 600;

interface Sound {
  samples: Float32Array;
  sampleRate: number;
}
interface Engine {
  generateAsync: (request: { text: string; sid: number; speed: number; enableExternalBuffer: boolean }) => Promise<Sound>;
}
type MakeEngine = (config: unknown) => Promise<Engine>;

/** The folder of a voice model, if every file is there. */
export function findSpeaker(model: VoiceModel): string | undefined {
  const { folder, files } = VOICE_SOURCES[model];
  return modelDirs().map((dir) => path.join(dir, folder)).find((dir) => files.every((file) => existsSync(path.join(dir, file))));
}
export const installedVoices = (): VoiceModel[] => (Object.keys(VOICE_SOURCES) as VoiceModel[]).filter((model) => findSpeaker(model) !== undefined);

/** The program is part of the app's packages. A few systems have no ready-made one. */
function loadEngine(): MakeEngine | undefined {
  try {
    const { OfflineTts } = createRequire(import.meta.url)('sherpa-onnx-node') as { OfflineTts: { createAsync: MakeEngine } };
    // Not with `new`: that would hold up the whole app for one or two seconds.
    return (config) => OfflineTts.createAsync(config);
  } catch {
    return undefined;
  }
}

/** Reads text aloud on the processor, one text after another. */
export class Speaker {
  private engine?: { model: VoiceModel; speaks: Engine };
  private timer?: ReturnType<typeof setTimeout>;
  private queue: Promise<unknown> = Promise.resolve();
  private make?: MakeEngine;

  constructor(make?: MakeEngine) {
    if (make) this.make = make;
  }

  get isInstalled(): boolean {
    return installedVoices().length > 0;
  }

  /** The model that would speak now is in memory, so that it starts without loading. */
  isLoaded(wished: VoiceModel): boolean {
    return this.engine?.model === this.modelFor(wished);
  }

  private modelFor(wished: VoiceModel): VoiceModel {
    return findSpeaker(wished) ? wished : installedVoices()[0] ?? wished;
  }

  /** Returns a WAV file. If the wished model is not here yet, the other one speaks. */
  speak(text: string, voice: ModelVoice, wished: VoiceModel): Promise<ArrayBuffer> {
    const result = this.queue.then(() => this.generate(text.slice(0, MAX_SPOKEN_CHARS), voice, wished));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async generate(text: string, voice: ModelVoice, wished: VoiceModel): Promise<ArrayBuffer> {
    clearTimeout(this.timer);
    const model = this.modelFor(wished);
    if (this.engine?.model !== model) this.engine = { model, speaks: await this.start(model) };
    const { speaks } = this.engine;
    try {
      const { samples, sampleRate } = await speaks.generateAsync({ text, sid: VOICE_SOURCES[model].voices[voice], speed: 1, enableExternalBuffer: false });
      return encodeWav(trimSilence(samples, sampleRate), sampleRate);
    } finally {
      this.timer = setTimeout(() => (this.engine = undefined), KEEP_MS).unref();
    }
  }

  private async start(model: VoiceModel): Promise<Engine> {
    const dir = findSpeaker(model);
    if (!dir) throw new Error('The voice is not installed. Settings can download it.');
    this.make ??= loadEngine();
    if (!this.make) throw new Error('Spoken answers do not work on this system.');
    const inFolder = (name: string) => path.join(dir, name);
    const shared = { voices: inFolder('voices.bin'), tokens: inFolder('tokens.txt'), dataDir: inFolder('espeak-ng-data') };
    const config = model === 'kokoro' ? { kokoro: { ...shared, model: inFolder('model.onnx'), lexicon: inFolder('lexicon-us-en.txt'), lang: 'en-us' } } : { kitten: { ...shared, model: inFolder('model.int8.onnx') } };
    return this.make({ model: { ...config, numThreads: threadsFor(VOICE_SOURCES[model].threads), provider: 'cpu', debug: false }, maxNumSentences: 1 });
  }
}
