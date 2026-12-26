import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { encodeWav } from '../../shared/wav.js';
import type { VoiceKind } from '../../shared/types.js';
import { VILLAIN_SPEED, toVillain, trimSilence } from './villain.js';
import { modelDirs } from '../modelFolders.js';

export const SPEAKER_FOLDER = 'speaker';
/** The model, and the part of espeak-ng that turns English words into sounds. */
export const SPEAKER_FILES = [
  'model.int8.onnx', 'tokens.txt', 'voices.bin',
  ...['phondata', 'phonindex', 'phontab', 'intonations', 'en_dict', 'lang/gmw/en', 'lang/gmw/en-US', 'lang/gmw/en-GB-x-rp'].map((name) => `espeak-ng-data/${name}`),
];

/** SAM needs no model and speaks in the browser. */
type ModelVoice = Exclude<VoiceKind, 'sam'>;

/** Two of the eight voices of Kitten TTS. The villain is made from one of them. */
const VOICES: Record<ModelVoice, number> = { female: 3, male: 2, villain: 2 };
/** More than two hardly make it faster, and the chat model needs the others. */
const THREADS = 2;
/** It takes about 250 MB of RAM, so it goes after a while without use. */
const KEEP_MS = 5 * 60_000;
export const MAX_SPOKEN_CHARS = 600;

interface Sound {
  samples: Float32Array;
  sampleRate: number;
}
interface Engine {
  generateAsync: (request: { text: string; sid: number; speed: number; enableExternalBuffer: boolean }) => Promise<Sound>;
}
type MakeEngine = (config: unknown) => Engine;

/** The folder of the voice model, if every file is there. */
export function findSpeaker(): string | undefined {
  return modelDirs().map((dir) => path.join(dir, SPEAKER_FOLDER)).find((dir) => SPEAKER_FILES.every((file) => existsSync(path.join(dir, file))));
}

/** The program is part of the app's packages. A few systems have no ready-made one. */
function loadEngine(): MakeEngine | undefined {
  try {
    const { OfflineTts } = createRequire(import.meta.url)('sherpa-onnx-node') as { OfflineTts: new (config: unknown) => Engine };
    return (config) => new OfflineTts(config);
  } catch {
    return undefined;
  }
}

/** Reads text aloud on the processor, one text after another. */
export class Speaker {
  private engine?: Engine;
  private timer?: ReturnType<typeof setTimeout>;
  private queue: Promise<unknown> = Promise.resolve();
  private make?: MakeEngine;

  get isInstalled(): boolean {
    return findSpeaker() !== undefined;
  }

  /** Returns a WAV file. */
  speak(text: string, voice: ModelVoice): Promise<ArrayBuffer> {
    const result = this.queue.then(() => this.generate(text.slice(0, MAX_SPOKEN_CHARS), voice));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async generate(text: string, voice: ModelVoice): Promise<ArrayBuffer> {
    clearTimeout(this.timer);
    this.engine ??= this.start();
    try {
      const { samples, sampleRate } = await this.engine.generateAsync({ text, sid: VOICES[voice], speed: voice === 'villain' ? VILLAIN_SPEED : 1, enableExternalBuffer: false });
      return encodeWav(trimSilence(voice === 'villain' ? toVillain(samples, sampleRate) : samples, sampleRate), sampleRate);
    } finally {
      this.timer = setTimeout(() => (this.engine = undefined), KEEP_MS).unref();
    }
  }

  private start(): Engine {
    const dir = findSpeaker();
    if (!dir) throw new Error('The voice is not installed. Settings can download it.');
    this.make ??= loadEngine();
    if (!this.make) throw new Error('Spoken answers do not work on this system.');
    const inFolder = (name: string) => path.join(dir, name);
    const kitten = { model: inFolder('model.int8.onnx'), voices: inFolder('voices.bin'), tokens: inFolder('tokens.txt'), dataDir: inFolder('espeak-ng-data') };
    return this.make({ model: { kitten, numThreads: THREADS, provider: 'cpu', debug: false }, maxNumSentences: 1 });
  }
}
