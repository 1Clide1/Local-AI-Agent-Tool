import { SaidOnce, SentenceReader, breathAfter } from '../shared/speech.js';
import { encodeWav } from '../shared/wav.js';
import type { VoiceKind } from '../shared/types.js';
import { api } from './api.js';

let context: AudioContext | undefined;
let playing: AudioBufferSourceNode | undefined;
/** Changes when everything is stopped, so that sentences on their way are dropped. */
let turn = 0;
let queue: Promise<unknown> = Promise.resolve();
/** Sentences are made one at a time. A browser only has six connections, and a click of the user must never wait for the voice. */
let making: Promise<unknown> = Promise.resolve();
let reader: SentenceReader | undefined;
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
}

/** Phones only play sound that starts with a tap, so this runs when the microphone button is pressed. */
export function unlockVoice(): void {
  if (!('AudioContext' in window)) return;
  // Otherwise the silent switch of an iPhone also silences the voice.
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = 'playback';
  context ??= new AudioContext();
  void context.resume();
  // Safari only opens the sound for good when something plays during the tap itself.
  const nothing = context.createBufferSource();
  nothing.buffer = context.createBuffer(1, 1, 22_050);
  nothing.connect(context.destination);
  nothing.start();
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

const said = new SaidOnce();
/** A new request may repeat what was said for the last one. */
export const forgetSaid = (): void => said.forget();

/** `isAgain`: a question has to be heard, even if it was asked before. */
function say(sentence: string, onError: (e: Error) => void, isAgain = false): void {
  if (!said.isNew(sentence) && !isAgain) return;
  const mine = turn;
  count(1);
  // Made while the one before is still playing, so there is no gap between sentences.
  const kind = voice;
  const sound = making.then(() => (mine !== turn ? new ArrayBuffer(0) : kind === 'sam' ? speakLikeSam(sentence) : api.speak(sentence, kind)));
  making = sound.catch(() => undefined);
  queue = queue.then(async () => {
    if (mine !== turn) return;
    await play(await sound, mine);
    await new Promise((resolve) => setTimeout(resolve, breathAfter(sentence)));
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

/** Says something of its own, such as a question, without mixing it into an answer that is being read. */
export function speakAside(text: string, onError: (e: Error) => void): void {
  for (const sentence of new SentenceReader().next(text, true)) say(sentence, onError, true);
}

/** Something is being said or waits for it. */
export const isSpeaking = (): boolean => waiting > 0;
