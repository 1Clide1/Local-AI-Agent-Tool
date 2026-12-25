import { execFile } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { ffmpegPath } from '../config.js';

const run = promisify(execFile);

/** The engine uses the full color range, which Chrome's video decoder can fail on. This is the usual range for video. */
const COLOR = [
  '-vf', 'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
];
const LOSSLESS = ['-c:v', 'libvpx-vp9', '-lossless', '1', '-cpu-used', '5', '-row-mt', '1'];

async function ffmpeg(args: string[], signal?: AbortSignal): Promise<void> {
  await run(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { signal, windowsHide: true });
}

/**
 * Turns the engine's AVI file, which browsers cannot play, into a WebM file without compressing the pictures further.
 * The engine can write WebM itself, but it compresses the pictures and leaves out the length.
 */
export async function writeWebm(avi: Buffer, file: string, signal?: AbortSignal): Promise<void> {
  const source = `${file}.avi`;
  try {
    await writeFile(source, avi);
    await ffmpeg(['-i', source, ...COLOR, ...LOSSLESS, '-c:a', 'libopus', '-b:a', '192k', file], signal);
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  } finally {
    await rm(source, { force: true });
  }
}

/** Copies a video without its sound. The pictures stay exactly the same. */
export async function copyWithoutSound(file: string, copy: string): Promise<void> {
  await ffmpeg(['-i', file, '-an', '-c:v', 'copy', copy]);
}
