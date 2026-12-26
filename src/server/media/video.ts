import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { ffmpegPath } from '../config.js';

const run = promisify(execFile);

/** The engine uses the full color range, which Chrome's video decoder can fail on. This is the usual range for video. */
const COLOR = [
  '-vf', 'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
];
const LOSSLESS = ['-c:v', 'libvpx-vp9', '-lossless', '1', '-cpu-used', '5', '-row-mt', '1'];

/** The engine makes quiet sound. This is about as loud as videos on the web, in decibels. */
const LOUD = -20;
const HIGHEST_PEAK = -2;
const MOST_GAIN = 14;
/** How much louder the sound of a video can get as a whole. A filter that changes it all the time would also pull up the noise between two steps. */
export function gainFor(measured: string): number {
  const mean = Number(/mean_volume: (-?[\d.]+) dB/.exec(measured)?.[1] ?? NaN);
  const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(measured)?.[1] ?? NaN);
  if (Number.isNaN(mean) || Number.isNaN(peak)) return 0; // no sound
  return Math.max(0, Math.round(10 * Math.min(LOUD - mean, HIGHEST_PEAK - peak, MOST_GAIN)) / 10);
}

async function ffmpeg(args: string[], signal?: AbortSignal): Promise<void> {
  await run(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { signal, windowsHide: true });
}

/**
 * Turns the engine's AVI file, which browsers cannot play, into a WebM file without compressing the pictures further.
 * The engine can write WebM itself, but it compresses the pictures and leaves out the length.
 */
export async function writeWebm(avi: Buffer, file: string, signal?: AbortSignal, cutSeconds = 0): Promise<void> {
  const source = `${file}.avi`;
  try {
    await writeFile(source, avi);
    const { stderr } = await run(ffmpegPath(), ['-hide_banner', '-i', source, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { signal, windowsHide: true }).catch(() => ({ stderr: '' }));
    signal?.throwIfAborted();
    await ffmpeg(['-i', source, ...(cutSeconds > 0 ? ['-ss', String(cutSeconds)] : []), ...COLOR, ...LOSSLESS, '-af', `volume=${gainFor(stderr)}dB`, '-c:a', 'libopus', '-b:a', '192k', file], signal);
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  } finally {
    await rm(source, { force: true });
  }
}

/** One picture out of a video: a typical one, or the last. */
export async function frameOf(file: string, which: 'typical' | 'last', signal?: AbortSignal): Promise<Buffer> {
  if (!existsSync(ffmpegPath())) throw new Error('Videos as help need FFmpeg. It comes with the video features in Settings.');
  return pictureFrom(file, which === 'last' ? ['-sseof', '-1', '-i', file, '-update', '1'] : ['-i', file, '-vf', 'thumbnail=100', '-frames:v', '1'], signal);
}

/** Whether a PNG file can have see-through parts. */
export const isSeeThrough = (picture: Buffer): boolean => picture.subarray(1, 4).toString('latin1') === 'PNG' && ([4, 6].includes(picture[25] ?? 0) || picture.subarray(0, 4_096).includes('tRNS'));

/** Puts a see-through picture on white. The engine would show leftovers and black there. */
export async function onWhite(file: string, picture: Buffer, signal?: AbortSignal): Promise<Buffer> {
  if (!isSeeThrough(picture) || !existsSync(ffmpegPath())) return picture;
  return pictureFrom(file, ['-i', file, '-filter_complex', '[0]format=rgba,split[a][b];[a]drawbox=c=white:t=fill:replace=1[white];[white][b]overlay=format=auto,format=rgb24', '-frames:v', '1'], signal);
}

/** Puts a whole picture into another shape. What is left at the sides is filled with the same picture, large and blurred, so that nothing is cut off. */
export async function fitInto(picture: Buffer, width: number, height: number, signal?: AbortSignal): Promise<Buffer> {
  if (!existsSync(ffmpegPath())) return picture;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'fit-'));
  try {
    const file = path.join(dir, 'picture');
    await writeFile(file, picture);
    const size = `${width}:${height}`;
    return await pictureFrom(file, ['-i', file, '-filter_complex', `[0]split[a][b];[a]scale=${size}:force_original_aspect_ratio=increase,crop=${size},gblur=sigma=40[back];[b]scale=${size}:force_original_aspect_ratio=decrease[front];[back][front]overlay=(W-w)/2:(H-h)/2,format=rgb24`, '-frames:v', '1'], signal);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function pictureFrom(file: string, args: string[], signal?: AbortSignal): Promise<Buffer> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'frame-'));
  try {
    const picture = path.join(dir, 'frame.png');
    await ffmpeg([...args, picture], signal);
    return await readFile(picture);
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(`Could not read ${path.basename(file)}.`, { cause: error });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Copies a video without its sound. The pictures stay exactly the same. */
export async function copyWithoutSound(file: string, copy: string): Promise<void> {
  await ffmpeg(['-i', file, '-an', '-c:v', 'copy', copy]);
}
