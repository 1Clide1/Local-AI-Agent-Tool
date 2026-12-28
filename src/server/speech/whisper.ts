import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { threadsFor } from '../llama/hardware.js';
import { whisperPath } from '../config.js';
import { modelDirs } from '../modelFolders.js';

const run = promisify(execFile);
const TIMEOUT_MS = 5 * 60_000;

export const SPEECH_FOLDER = 'whisper';

/** The first Whisper model in the models folders. */
export function findSpeechModel(): string | undefined {
  for (const models of modelDirs()) {
    const dir = path.join(models, SPEECH_FOLDER);
    const file = existsSync(dir) ? readdirSync(dir).find((name) => name.endsWith('.bin')) : undefined;
    if (file) return path.join(dir, file);
  }
  return undefined;
}

export function speechAvailable(): boolean {
  return existsSync(whisperPath()) && findSpeechModel() !== undefined;
}

/** Whisper describes sounds in brackets, such as [BLANK_AUDIO] or (wind blowing). */
export function cleanTranscript(output: string): string {
  return output.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Turns speech into text on this computer. The program is started for each recording, so
 * it takes no memory in between, and it runs on the processor because the language model
 * fills the graphics card.
 */
export async function transcribe(wav: Buffer): Promise<string> {
  const model = findSpeechModel();
  if (!model || !speechAvailable()) throw new Error('Voice input is not set up. See the README.');
  const file = path.join(os.tmpdir(), `speech-${randomUUID()}.wav`);
  try {
    await writeFile(file, wav);
    const args = ['--model', model, '--file', file, '--threads', String(threadsFor(6)), '--no-timestamps', '--no-prints'];
    const { stdout } = await run(whisperPath(), args, { windowsHide: true, timeout: TIMEOUT_MS });
    return cleanTranscript(stdout);
  } finally {
    await rm(file, { force: true });
  }
}
