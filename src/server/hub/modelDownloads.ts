import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform, addAbortSignal } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as pauseFor } from 'node:timers/promises';
import type { DownloadStatus } from '../../shared/types.js';
import { HttpStatusError, openPublic } from '../web/fetcher.js';
import type { FileMove } from '../modelList.js';
import type { HubFile } from './huggingFace.js';

const COPY_CHUNK = 4 * 1024 * 1024;
const TIMEOUT_MS = 24 * 60 * 60_000;

/** How often to try again when nothing arrived in between, and how long to wait before each try. */
const RETRY_PAUSES_MS = [1_000, 5_000, 15_000, 30_000, 60_000];

/** Opens a file at a position, which is not 0 when an interrupted download goes on. */
type Open = (url: string, signal: AbortSignal, from: number) => Promise<Readable>;

const openUrl: Open = async (url, signal, from) => {
  const { response } = await openPublic(url, TIMEOUT_MS, signal, from ? { range: `bytes=${from}-` } : {});
  if (!response.body) throw new Error('The site sent nothing');
  if (from && response.status !== 206) {
    await response.body.cancel();
    throw new Error('The site cannot continue an interrupted download');
  }
  return Readable.fromWeb(response.body);
};

const SECOND_MS = 1_000;

/** What the model list calls a file: without its ending and the number of its part. */
export const modelIdOf = (file: string): string => path.posix.basename(file).replace(/(-\d{5}-of-\d{5})?\.gguf$/i, '');

/** Trying again would not help. */
class DamagedError extends Error {}

/** Reads a file, optionally copying it, and returns its fingerprint. */
async function readThrough(file: string, status: DownloadStatus, signal: AbortSignal, copyTo?: string): Promise<string> {
  const hash = createHash('sha256');
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      status.receivedBytes += chunk.length;
      hash.update(chunk);
      done(null, copyTo ? chunk : undefined);
    },
  });
  const source = createReadStream(file, { highWaterMark: COPY_CHUNK });
  // `flush` makes sure that the copy is on the drive and not only in Windows' memory.
  if (copyTo) await pipeline(source, count, createWriteStream(copyTo, { highWaterMark: COPY_CHUNK, flush: true }), { signal });
  else await pipeline(source, count.resume(), { signal });
  return hash.digest('hex');
}

/** Downloads or moves one model at a time in the background, and checks that it arrived undamaged. */
export class ModelDownloads {
  status?: DownloadStatus;
  private abort?: AbortController;

  constructor(private readonly open: Open = openUrl, private readonly pauses = RETRY_PAUSES_MS) {}

  get isBusy(): boolean {
    return this.status?.state === 'running';
  }

  /** Settles when the download has ended. Problems are reported in `status`. */
  async start(name: string, files: HubFile[], folder: string, repo?: string): Promise<void> {
    await this.run('download', name, files.reduce((sum, f) => sum + f.bytes, 0), async (status, signal) => {
      if (repo) Object.assign(status, { repo, modelId: modelIdOf(name) });
      await mkdir(folder, { recursive: true });
      for (const file of files) await this.fetchFile(file, path.join(folder, path.basename(file.path)), status, signal);
    });
  }

  /**
   * Copies a model to another drive. `finish` deletes the originals, and only runs once every copy was read back
   * and found identical. If anything fails before that, the copies go and the originals stay.
   */
  async move(name: string, files: FileMove[], finish: () => Promise<void>): Promise<void> {
    await this.run('move', name, 2 * files.reduce((sum, f) => sum + f.bytes, 0), async (status, signal) => {
      const existing = files.find((f) => existsSync(f.to));
      if (existing) throw new Error(`${existing.to} already exists`);
      const count = new Set<string>();
      try {
        for (const { from, to } of files) {
          count.add(`${to}.part`);
          const original = await readThrough(from, status, signal, `${to}.part`);
          if ((await readThrough(`${to}.part`, status, signal)) !== original) throw new Error('The copy is damaged. The model stays where it was.');
        }
        for (const { to } of files) {
          await rename(`${to}.part`, to);
          count.add(to);
        }
        signal.throwIfAborted();
      } catch (error) {
        await Promise.all([...count].map((file) => rm(file, { force: true })));
        throw error;
      }
      await finish();
    });
  }

  /** Runs one piece of work that reports to the status. */
  async run(action: DownloadStatus['action'], name: string, totalBytes: number, task: (status: DownloadStatus, signal: AbortSignal) => Promise<void>): Promise<void> {
    if (this.isBusy) throw new Error('Another model is still being downloaded or moved');
    const status: DownloadStatus = { id: (this.status?.id ?? 0) + 1, action, name, state: 'running', receivedBytes: 0, totalBytes };
    const abort = new AbortController();
    this.status = status;
    this.abort = abort;
    let before = 0;
    const watch = setInterval(() => {
      const now = status.receivedBytes - before;
      before = status.receivedBytes;
      // Smoothed, so that the time left does not jump around.
      status.bytesPerSecond = status.bytesPerSecond ? Math.round(status.bytesPerSecond * 0.8 + now * 0.2) : now;
    }, SECOND_MS);
    try {
      await task(status, abort.signal);
      status.state = 'done';
    } catch (error) {
      status.state = abort.signal.aborted ? 'cancelled' : 'error';
      status.error = error instanceof Error ? error.message : String(error);
    } finally {
      clearInterval(watch);
      status.bytesPerSecond = undefined;
    }
  }

  cancel(): void {
    this.abort?.abort();
  }

  /**
   * Downloads one file under a temporary name and only keeps it if its fingerprint is right.
   * If the connection breaks, it goes on where it stopped.
   */
  async fetchFile(file: HubFile, target: string, status: Pick<DownloadStatus, 'receivedBytes'>, signal: AbortSignal): Promise<void> {
    if (existsSync(target)) throw new Error(`${path.basename(target)} is already in the models folder`);
    // The model list ignores this name, so an unfinished file is never offered.
    const partial = `${target}.part`;
    const hash = createHash('sha256');
    let size = 0;
    /** Writes what arrives, and returns once the file is complete or the connection ended. */
    const receive = async () => {
      const source = addAbortSignal(signal, await this.open(file.url, signal, size));
      const output = await open(partial, size ? 'a' : 'w');
      try {
        for await (const chunk of source as AsyncIterable<Buffer>) {
          signal.throwIfAborted();
          if (size + chunk.length > file.bytes) throw new DamagedError('The file is larger than announced');
          await output.writeFile(chunk);
          // Only counted once it is written, so that a new try starts exactly here.
          hash.update(chunk);
          size += chunk.length;
          status.receivedBytes += chunk.length;
        }
      } finally {
        source.destroy();
        await output.close();
      }
      if (size < file.bytes) throw new Error('The connection ended early');
    };
    try {
      for (let failures = 0; ;) {
        const before = size;
        try {
          await receive();
          break;
        } catch (error) {
          if (size > before) failures = 0;
          const pause = this.pauses[failures++];
          const isHopeless = error instanceof DamagedError || (error instanceof HttpStatusError && error.status < 500);
          if (signal.aborted || isHopeless || pause === undefined) throw error;
          console.warn(`${path.basename(target)} was interrupted at ${size} bytes, going on: ${error instanceof Error ? error.message : String(error)}`);
          await pauseFor(pause, undefined, { signal });
        }
      }
      if (hash.digest('hex') !== file.sha256) throw new Error('The file arrived damaged and was removed. Try again.');
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }
}

export const modelDownloads = new ModelDownloads();
