import { randomUUID } from 'node:crypto';
import { readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Chat, ChatSummary } from '../../shared/types.js';

const ID = /^[0-9a-f-]{36}$/;

/** Each chat is one JSON file. */
export class ChatStore {
  constructor(private readonly dir: string) {}

  async create(folder: string): Promise<Chat> {
    const chat: Chat = { id: randomUUID(), title: 'New chat', folder, updatedAt: Date.now(), messages: [] };
    await this.save(chat);
    return chat;
  }

  async get(id: string): Promise<Chat | undefined> {
    if (!ID.test(id)) return undefined;
    try {
      return JSON.parse(await readFile(this.file(id), 'utf8')) as Chat;
    } catch {
      return undefined;
    }
  }

  async save(chat: Chat): Promise<void> {
    const file = this.file(chat.id);
    await writeFile(`${file}.tmp`, JSON.stringify(chat));
    await rename(`${file}.tmp`, file);
  }

  async remove(id: string): Promise<void> {
    if (ID.test(id)) await rm(this.file(id), { force: true });
  }

  async list(): Promise<ChatSummary[]> {
    const names = (await readdir(this.dir)).filter((n) => n.endsWith('.json'));
    const chats = await Promise.all(names.map((n) => this.get(n.slice(0, -5))));
    return chats
      .filter((c): c is Chat => c !== undefined)
      .map(({ id, title, folder, updatedAt }) => ({ id, title, folder, updatedAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private file(id: string): string {
    return path.join(this.dir, `${id}.json`);
  }
}
