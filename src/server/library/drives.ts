import { statfs } from 'node:fs/promises';
import os from 'node:os';

export interface Drive {
  root: string;
  freeGb: number;
}

const MIN_FREE_GB = 0.1;

/** Reads the free space of a drive. Returns nothing if there is no such drive. */
async function probe(root: string): Promise<Drive | undefined> {
  try {
    const s = await statfs(root);
    return { root, freeGb: (s.bavail * s.bsize) / 1e9 };
  } catch {
    return undefined;
  }
}

/** Mounted drives; on non-Windows systems, the home directory. */
export async function listDrives(): Promise<Drive[]> {
  const roots =
    process.platform === 'win32'
      ? Array.from('CDEFGHIJKLMNOPQRSTUVWXYZ').map((letter) => `${letter}:\\`)
      : [os.homedir()];
  const found = await Promise.all(roots.map(probe));
  return found.filter((d): d is Drive => d !== undefined);
}

export async function writableDrives(): Promise<Drive[]> {
  return (await listDrives()).filter((d) => d.freeGb >= MIN_FREE_GB);
}
