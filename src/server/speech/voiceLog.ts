import { readFile } from 'node:fs/promises';
import { replaceFile } from '../replaceFile.js';

const MAX_ENTRIES = 200;

export interface VoiceEntry {
  time: string;
  /** Empty if no speech was heard. */
  text: string;
  recordingSeconds: number;
  processingSeconds: number;
  error?: string;
}

let queue: Promise<unknown> = Promise.resolve();

/** Adds what was heard to a JSON file, oldest first, so voice input can be checked. The sound itself is not kept. */
export function logVoice(file: string, entry: VoiceEntry): Promise<void> {
  const write = async () => {
    const entries = await readFile(file, 'utf8').then((s) => JSON.parse(s) as VoiceEntry[]).catch(() => []);
    await replaceFile(file, JSON.stringify([...entries, entry].slice(-MAX_ENTRIES), null, 2));
  };
  const next = queue.then(write, write);
  queue = next.catch(() => undefined);
  return next;
}
