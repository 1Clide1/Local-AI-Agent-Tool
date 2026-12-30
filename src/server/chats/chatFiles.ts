import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, PREVIEWS_DIR, UPLOADS_DIR } from '../config.js';
import { folderBytes } from '../folderBytes.js';

/** Folders with one subfolder per chat. */
const FOLDERS = [UPLOADS_DIR, PREVIEWS_DIR, path.join(DATA_DIR, 'undo')];

/** Disk space of the files that belong to a chat. */
export async function chatFilesBytes(chatId: string): Promise<number> {
  const sizes = await Promise.all(FOLDERS.map((dir) => folderBytes(path.join(dir, chatId))));
  return sizes.reduce((a, b) => a + b, 0);
}

export async function removeChatFiles(chatId: string): Promise<void> {
  await Promise.all(FOLDERS.map((dir) => rm(path.join(dir, chatId), { recursive: true, force: true })));
  const root = path.join(DATA_DIR, 'saved-state');
  const models = await readdir(root).catch(() => []);
  await Promise.all(models.map(async (model) => {
    const dir = path.join(root, model);
    const names = await readdir(dir).catch(() => []);
    await Promise.all(names.filter((name) => name.startsWith(`chat-${chatId}`)).map((name) => rm(path.join(dir, name), { force: true })));
  }));
}
