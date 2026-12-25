import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { openPublic } from './fetcher.js';

export type MediaKind = 'image' | 'video';

const MB = 1024 * 1024;

export const MEDIA: Record<MediaKind, { name: string; maxMb: number; timeoutMs: number; extensions: Record<string, string> }> = {
  image: {
    name: 'an image',
    maxMb: 20,
    timeoutMs: 60_000,
    extensions: {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/avif': '.avif',
    },
  },
  video: {
    name: 'a video',
    maxMb: 500,
    timeoutMs: 30 * 60_000,
    extensions: { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/ogg': '.ogv', 'video/quicktime': '.mov' },
  },
};

/** Saves an image or video file. Returns its path, with an extension that matches the content. */
export async function downloadMedia(kind: MediaKind, url: string, basePath: string, signal?: AbortSignal): Promise<string> {
  const { name, maxMb, timeoutMs, extensions } = MEDIA[kind];
  const { response } = await openPublic(url, timeoutMs, signal);
  const type = (response.headers.get('content-type') ?? '').replace(/;.*$/s, '').trim().toLowerCase();
  const extension = extensions[type];
  if (!extension || !response.body) {
    await response.body?.cancel();
    throw new Error(`Not ${name} file that can be saved (${type || 'unknown type'})`);
  }
  const file = basePath + extension;
  const partial = `${file}.part`;
  let size = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > maxMb * MB) done(new Error(`The ${kind} is larger than ${maxMb} MB`));
      else done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(partial));
    await rename(partial, file);
    return file;
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}
