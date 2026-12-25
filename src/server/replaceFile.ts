import { rename, writeFile } from 'node:fs/promises';

const RETRIES = 10;

/** Replaces a file in one step. Windows refuses while another reader has it open, so this retries briefly. */
export async function replaceFile(file: string, content: string): Promise<void> {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, content);
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(temporary, file);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (attempt === RETRIES || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt));
    }
  }
}
