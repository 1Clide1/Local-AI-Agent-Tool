import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

/** Size of the files directly in a folder. A missing folder counts as empty. */
export async function folderBytes(dir: string): Promise<number> {
  const names = await readdir(dir).catch(() => []);
  const sizes = await Promise.all(names.map((n) => stat(path.join(dir, n)).then((s) => s.size, () => 0)));
  return sizes.reduce((a, b) => a + b, 0);
}
