import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { RECYCLE_HOURS } from '../../shared/types.js';
import type { Chat, ChatSummary, RecycledChat } from '../../shared/types.js';
import { replaceFile } from '../replaceFile.js';

const ID = /^[0-9a-f-]{36}$/;
const KEEP_MS = RECYCLE_HOURS * 60 * 60_000;

interface StoredChat extends Chat {
  deletedAt?: number;
}

/** Each chat is one JSON file. Deleted chats wait in a recycle bin folder before they are really removed. */
export class ChatStore {
  private readonly bin: string;
  /** The latest save of every chat. Two at once would use the same temporary file. */
  private readonly saving = new Map<string, Promise<void>>();

  constructor(
    private readonly dir: string,
    private readonly now: () => number = Date.now,
  ) {
    this.bin = path.join(dir, 'recycle-bin');
  }

  /** `id` is only given for agents that got files before they started. */
  async create(folder: string, id: string = randomUUID()): Promise<Chat> {
    if (await this.get(id)) throw new Error('This has started already');
    const chat: Chat = { id, title: 'New chat', folder, updatedAt: this.now(), messages: [] };
    await this.save(chat);
    return chat;
  }

  get(id: string): Promise<Chat | undefined> {
    return this.read(this.dir, id);
  }

  async save(chat: Chat): Promise<void> {
    const write = () => replaceFile(this.file(this.dir, chat.id), JSON.stringify(chat));
    const saved = (this.saving.get(chat.id) ?? Promise.resolve()).then(write, write);
    this.saving.set(chat.id, saved);
    try {
      await saved;
    } finally {
      if (this.saving.get(chat.id) === saved) this.saving.delete(chat.id);
    }
  }

  async list(): Promise<ChatSummary[]> {
    const chats = await this.readAll(this.dir);
    return chats
      .map(({ id, title, folder, updatedAt, isPinned, mission, isAnswering }) => ({ id, title, folder, updatedAt, ...(isPinned ? { isPinned } : {}), ...(mission ? { missionState: mission.state } : {}), ...(isAnswering ? { isInterrupted: true as const } : {}) }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Moves a chat to the recycle bin. */
  async recycle(chat: Chat): Promise<void> {
    await mkdir(this.bin, { recursive: true });
    const recycled: StoredChat = { ...chat, deletedAt: this.now() };
    await replaceFile(this.file(this.bin, chat.id), JSON.stringify(recycled));
    await rm(this.file(this.dir, chat.id), { force: true });
  }

  async recycled(): Promise<RecycledChat[]> {
    return (await this.inBin())
      .map(({ id, title, deletedAt, mission }) => ({ id, title, isMission: mission !== undefined, deletedAt, removedAt: deletedAt + KEEP_MS }))
      .sort((a, b) => b.deletedAt - a.deletedAt);
  }

  /** Disk space the recycled chats take, without their uploads. */
  async recycledBytes(): Promise<number> {
    const sizes = (await this.inBin()).map((c) => stat(this.file(this.bin, c.id)).then((s) => s.size, () => 0));
    return (await Promise.all(sizes)).reduce((a, b) => a + b, 0);
  }

  /** Returns false if the chat is no longer in the recycle bin. */
  async restore(id: string): Promise<boolean> {
    const chat = (await this.inBin()).find((c) => c.id === id);
    if (!chat) return false;
    await this.save({ ...chat, deletedAt: undefined } as Chat);
    await rm(this.file(this.bin, id), { force: true });
    return true;
  }

  /** A chat in the recycle bin, with all its messages. */
  async recycledChat(id: string): Promise<Chat | undefined> {
    return (await this.inBin()).find((c) => c.id === id);
  }

  /** Removes a chat from the recycle bin for good. */
  async removeRecycled(id: string): Promise<void> {
    if (ID.test(id)) await rm(this.file(this.bin, id), { force: true });
  }

  /** Removes chats whose time in the recycle bin is over, and returns them one last time. */
  async removeExpired(): Promise<Chat[]> {
    const expired = (await this.readAll(this.bin)).filter((c) => !this.isKept(c));
    await Promise.all(expired.map((c) => this.removeRecycled(c.id)));
    return expired;
  }

  /** Every chat that still exists, including those in the recycle bin. */
  async all(): Promise<Chat[]> {
    return [...(await this.readAll(this.dir)), ...(await this.inBin())];
  }

  /** Whether a chat in the recycle bin is still inside its 48 hours. */
  private isKept(chat: StoredChat): boolean {
    return (chat.deletedAt ?? 0) + KEEP_MS > this.now();
  }

  private async inBin() {
    const chats = await this.readAll(this.bin);
    return chats.filter((c): c is StoredChat & { deletedAt: number } => this.isKept(c));
  }

  /** Reads every chat in a folder and skips damaged files. */
  private async readAll(dir: string): Promise<StoredChat[]> {
    const names = (await readdir(dir).catch(() => [])).filter((n) => n.endsWith('.json'));
    const chats = await Promise.all(names.map((n) => this.read(dir, n.slice(0, -5))));
    return chats.filter((c) => c !== undefined);
  }

  /** Reads one chat. Returns nothing if it does not exist or is damaged. */
  private async read(dir: string, id: string): Promise<StoredChat | undefined> {
    if (!ID.test(id)) return undefined;
    try {
      return JSON.parse(await readFile(this.file(dir, id), 'utf8')) as StoredChat;
    } catch {
      return undefined;
    }
  }

  private file(dir: string, id: string): string {
    return path.join(dir, `${id}.json`);
  }
}
