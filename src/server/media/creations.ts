import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CREATIONS_DIR, PREVIEWS_DIR } from '../config.js';
import type { MediaKind } from '../../shared/media.js';
import { copyWithoutSound, writeWebm } from './video.js';

/** A readable file name that other websites cannot guess. */
export function creationName(prompt: string, extension: string, now = new Date()): string {
  // The Swedish format is year-month-day, here in local time.
  const words = prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '');
  return `${now.toLocaleDateString('sv')}-${words || 'creation'}-${randomBytes(6).toString('hex')}.${extension}`;
}

/** Keeps a new picture or video with its chat, without losing quality. */
export async function addPreview(chatId: string, kind: MediaKind, prompt: string, data: Buffer, signal?: AbortSignal, cutSeconds = 0): Promise<string> {
  const name = creationName(prompt, kind === 'image' ? 'png' : 'webm');
  const file = path.join(PREVIEWS_DIR, chatId, name);
  await mkdir(path.dirname(file), { recursive: true });
  await (kind === 'image' ? writeFile(file, data) : writeWebm(data, file, signal, cutSeconds));
  return name;
}

export const silentName = (name: string): string => name.replace(/\.webm$/, '-no-sound.webm');

/** Saves the same video a second time without its sound. */
export async function addSilentCopy(chatId: string, name: string): Promise<string> {
  const copy = silentName(name);
  await copyWithoutSound(path.join(PREVIEWS_DIR, chatId, name), path.join(PREVIEWS_DIR, chatId, copy));
  return copy;
}

/** Copies a preview to the user's folder. Returns false if there is no such preview. */
export async function saveCreation(chatId: string, name: string): Promise<boolean> {
  if (!/^[\w-]+\.(png|webm|jpg)$/.test(name)) return false;
  await mkdir(CREATIONS_DIR, { recursive: true });
  try {
    await copyFile(path.join(PREVIEWS_DIR, chatId, name), path.join(CREATIONS_DIR, name));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}
