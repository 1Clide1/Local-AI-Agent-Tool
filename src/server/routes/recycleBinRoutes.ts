import type { Express } from 'express';
import type { Chat, RecycleBin } from '../../shared/types.js';
import { chatFilesBytes, removeChatFiles } from '../chats/chatFiles.js';
import type { ChatStore } from '../chats/chatStore.js';
import { HttpError } from '../httpError.js';

/** Deleted chats: list, restore, and delete for good together with their files. */
export function addRecycleBinRoutes(app: Express, chats: ChatStore, onRemove: (chat: Chat) => void): void {
  const removeForGood = async (id: string) => {
    const chat = await chats.recycledChat(id);
    if (chat) onRemove(chat);
    await chats.removeRecycled(id);
    await removeChatFiles(id);
  };
  app.get('/api/recycle-bin', async (_req, res) => {
    const recycled = await chats.recycled();
    const uploads = await Promise.all(recycled.map((c) => chatFilesBytes(c.id)));
    const bin: RecycleBin = { chats: recycled, bytes: uploads.reduce((a, b) => a + b, await chats.recycledBytes()) };
    res.json(bin);
  });
  app.delete('/api/recycle-bin', async (_req, res) => {
    await Promise.all((await chats.recycled()).map((c) => removeForGood(c.id)));
    res.status(204).end();
  });
  app.post('/api/recycle-bin/:id/restore', async (req, res) => {
    if (!(await chats.restore(req.params.id))) throw new HttpError(404, 'That chat is no longer in the recycle bin');
    res.status(204).end();
  });
  app.delete('/api/recycle-bin/:id', async (req, res) => {
    const { id } = req.params;
    if (!(await chats.recycled()).some((c) => c.id === id)) throw new HttpError(404, 'That chat is no longer in the recycle bin');
    await removeForGood(id);
    res.status(204).end();
  });
}
