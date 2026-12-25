import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Chat, ChatMessage, MemoryInfo } from '../../shared/types.js';

const MAX_NOTES = 400;
export const MAX_NOTE_CHARS = 300;
/** Together at most about 4 MB. The oldest go first. */
const MAX_CHATS_BYTES = 3_500_000;
const MAX_CHAT_CHARS = 2_000;
const MAX_MESSAGE_CHARS = 400;

const noteSchema = z.object({ id: z.string(), text: z.string(), from: z.string(), date: z.string() });
const pastChatSchema = z.object({ id: z.string(), title: z.string(), updatedAt: z.number(), isMission: z.boolean(), said: z.array(z.string()) });
const savedSchema = z.object({ notes: z.array(noteSchema), chats: z.array(pastChatSchema) });
type Saved = z.infer<typeof savedSchema>;

/** Passwords and keys do not belong in a file that every chat reads. */
const SECRET = /\b(password|passwd|passcode|pin code|api[ _-]?key|secret key|private key|seed phrase|recovery phrase)\b\s*(is|=|:)|\b(sk|ghp|gho|xox[bp]|AKIA)[-_]?[A-Za-z0-9]{12,}|\b\d(?:[ -]?\d){12,18}\b/i;

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/**
 * What the models know about the user in every chat and mission: short notes, and the user's own words from chats that were
 * deleted for good. Everything stays in one small file on this computer.
 */
export class Memory {
  private saved: Saved;

  constructor(private readonly file: string, private readonly now: () => number = Date.now, private readonly maxChatsBytes = MAX_CHATS_BYTES) {
    try {
      this.saved = savedSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      this.saved = { notes: [], chats: [] }; // nothing yet
    }
  }

  info(): MemoryInfo {
    return { notes: this.saved.notes.toReversed(), pastChats: this.saved.chats.length, bytes: Buffer.byteLength(JSON.stringify(this.saved)) };
  }

  /** Saves a note. Returns false if it is known already. */
  remember(text: string, from: string): boolean {
    const note = text.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE_CHARS);
    if (!note) throw new Error('The note is empty.');
    if (SECRET.test(note)) throw new Error('Passwords, keys and card numbers are never remembered.');
    if (this.saved.notes.some((n) => n.text.toLowerCase() === note.toLowerCase())) return false;
    this.saved.notes = [...this.saved.notes, { id: randomUUID(), text: note, from, date: new Date(this.now()).toISOString() }].slice(-MAX_NOTES);
    this.save();
    return true;
  }

  forget(id: string): void {
    this.saved.notes = this.saved.notes.filter((n) => n.id !== id);
    this.save();
  }

  forgetEverything(): void {
    this.saved = { notes: [], chats: [] };
    rmSync(this.file, { force: true });
  }

  /** Keeps the user's own words of a chat that is deleted for good, much shortened. */
  keepChat({ id, title, updatedAt, mission, messages }: Chat): void {
    let left = MAX_CHAT_CHARS;
    const said: string[] = [];
    for (const message of messages) {
      if (message.role !== 'user') continue;
      const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('').replace(/\s+/g, ' ').trim().slice(0, Math.min(MAX_MESSAGE_CHARS, left));
      if (!text || SECRET.test(text)) continue;
      said.push(text);
      left -= text.length;
      if (left <= 0) break;
    }
    if (said.length === 0) return;
    this.saved.chats = [...this.saved.chats.filter((c) => c.id !== id), { id, title, updatedAt, isMission: mission !== undefined, said }];
    while (Buffer.byteLength(JSON.stringify(this.saved.chats)) > this.maxChatsBytes) this.saved.chats.shift();
    this.save();
  }

  /** The kept chats in the form that the search through chats understands. */
  pastChats(): Pick<Chat, 'title' | 'updatedAt' | 'messages'>[] {
    return this.saved.chats.map(({ title, updatedAt, said }) => ({
      title: `${title} (deleted, only the user's words are left)`,
      updatedAt,
      messages: said.map((text): ChatMessage => ({ role: 'user', parts: [{ type: 'text', text }] })),
    }));
  }

  /** The notes for the start of a conversation: those that fit the message best, then the newest. */
  about(message: string, maxChars: number): string {
    const wanted = words(message);
    const fit = (text: string) => [...words(text)].filter((w) => wanted.has(w)).length;
    const ranked = this.saved.notes.map((note, age) => ({ note, age, fit: fit(note.text) })).sort((a, b) => b.fit - a.fit || b.age - a.age);
    const lines: string[] = [];
    let used = 0;
    for (const { note } of ranked) {
      if (used + note.text.length > maxChars) continue;
      used += note.text.length;
      lines.push(`- ${note.text}`);
    }
    return lines.length ? `\n\n(What you know about the user from earlier chats. Use it only where it helps:\n${lines.join('\n')})` : '';
  }

  private save(): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
  }
}
