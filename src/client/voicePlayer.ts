import { SentenceReader } from '../shared/speech.js';
import { encodeWav } from '../shared/wav.js';
import type { VoiceKind } from '../shared/types.js';
import { api } from './api.js';

let context: AudioContext | undefined;
let playing: AudioBufferSourceNode | undefined;
/** Changes when everything is stopped, so that sentences on their way are dropped. */
let turn = 0;
let queue: Promise<unknown> = Promise.resolve();
let reader: SentenceReader | undefined;
const listeners = new Set<(isSpeaking: boolean) => void>();
let waiting = 0;
let voice: VoiceKind = 'female';

/** Which voice reads the next sentences. */
export function chooseVoice(next: VoiceKind): void {
  voice = next;
}

const SAM_RATE = 22_050;
/** SAM is small enough to run right here. It only knows letters, and at most 256 of them at once. */
async function speakLikeSam(text: string): Promise<ArrayBuffer> {
  const { default: Sam } = await import('sam-js');
  const sam = new Sam();
  const words = text.replace(/[^\w\s.,!?'-]/g, ' ').split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  for (const word of words) {
    const last = parts.at(-1);
    if (last !== undefined && last.length + word.length < 120) parts[parts.length - 1] = `${last} ${word}`;
    else parts.push(word);
  }
  const sounds = parts.map((part) => sam.buf32(part)).filter((sound) => sound instanceof Float32Array);
  const all = new Float32Array(sounds.reduce((sum, s) => sum + s.length, 0));
  let at = 0;
  for (const sound of sounds) {
    all.set(sound, at);
    at += sound.length;
  }
  return encodeWav(all, SAM_RATE);
}

function count(change: number): void {
  waiting += change;
  for (const listener of listeners) listener(waiting > 0);
}

/** Phones only play sound that starts with a tap, so this runs when the microphone button is pressed. */
export function unlockVoice(): void {
  if (!('AudioContext' in window)) return;
  context ??= new AudioContext();
  void context.resume();
}

export function stopSpeaking(): void {
  turn++;
  reader = undefined;
  playing?.stop();
  playing = undefined;
  queue = Promise.resolve();
  count(-waiting);
}

async function play(wav: ArrayBuffer, mine: number): Promise<void> {
  if (!context || mine !== turn) return;
  const { state } = context;
  if (state !== 'running') await context.resume();
  const buffer = await context.decodeAudioData(wav);
  if (mine !== turn) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  playing = source;
  await new Promise<void>((resolve) => {
    source.onended = () => resolve();
    source.start();
  });
}

function say(sentence: string, onError: (e: Error) => void): void {
  const mine = turn;
  count(1);
  // Made while the one before is still playing, so there is no gap between sentences.
  const sound = voice === 'sam' ? speakLikeSam(sentence) : api.speak(sentence, voice);
  sound.catch(() => undefined);
  queue = queue.then(async () => {
    if (mine === turn) await play(await sound, mine);
  }).catch((error: unknown) => {
    if (mine !== turn) return;
    stopSpeaking();
    onError(error as Error);
  }).finally(() => {
    if (mine === turn) count(-1);
  });
}

/** Reads an answer aloud while it is written. Give it the whole text so far every time. */
export function speakAnswer(text: string, isDone: boolean, onError: (e: Error) => void): void {
  reader ??= new SentenceReader();
  for (const sentence of reader.next(text, isDone)) say(sentence, onError);
  if (isDone) reader = undefined;
}

export function onSpeaking(listener: (isSpeaking: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
