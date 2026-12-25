import { open } from 'node:fs/promises';

const CHUNK_BYTES = 8 * 1024 * 1024;

/**
 * Reads model files once from start to end, so that the system keeps them in free memory. Without this, a model that
 * does not fit in RAM next to the other programs is fetched in small random pieces during the first answer, which took
 * a minute instead of 5 seconds. Stops at `maxBytes`, because reading more would push out the start again.
 */
export async function readAhead(files: string[], maxBytes: number, signal: AbortSignal): Promise<number> {
  const chunk = Buffer.alloc(CHUNK_BYTES);
  let bytes = 0;
  for (const file of files) {
    const handle = await open(file);
    try {
      for (let size = -1; size !== 0 && bytes < maxBytes; bytes += size) {
        signal.throwIfAborted();
        ({ bytesRead: size } = await handle.read(chunk, 0, CHUNK_BYTES));
      }
    } finally {
      await handle.close();
    }
  }
  return bytes;
}
