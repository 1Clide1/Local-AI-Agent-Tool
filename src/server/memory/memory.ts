import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { AnalyticsReport } from '../../shared/analytics.js';
import { errorText } from '../../shared/errors.js';
import { isInside } from '../agent/guardrails.js';
import type { Chat, ChatMessage, MemoryInfo } from '../../shared/types.js';
import { ruleIn } from './ruleIn.js';

const MAX_NOTES = 400;
export const MAX_NOTE_CHARS = 300;
/** Together at most about 4 MB. The oldest go first. */
const MAX_CHATS_BYTES = 3_500_000;
/** Rules are never dropped to make room, so there is a limit that the user is told about. */
const MAX_RULES = 60;
/** Characters of rules for a context of so many tokens. They may take about 3 percent of it, because they are read in every chat. */
const rulesRoom = (contextTokens: number): number => Math.min(8_000, Math.max(600, Math.round(contextTokens * 0.03 * 4)));
const REMINDER_CHARS = 700;
const MAX_CHAT_CHARS = 2_000;
const MAX_MESSAGE_CHARS = 400;

const noteSchema = z.object({ id: z.string(), text: z.string(), from: z.string(), date: z.string(), kind: z.literal('rule').optional(), folder: z.string().optional() });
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

  /** How much is remembered, for the analytics. */
  counts(): Omit<AnalyticsReport['memory'], 'isOn'> {
    const { notes, chats } = this.saved;
    const rules = notes.filter(({ kind }) => kind === 'rule').length, agents = chats.filter(({ isMission }) => isMission).length;
    return { rules, notes: notes.length - rules, agents, chats: chats.length - agents, kilobytes: Math.round(Buffer.byteLength(JSON.stringify(this.saved)) / 1024) };
  }

  info(): MemoryInfo {
    return { notes: this.saved.notes.toReversed(), pastChats: this.saved.chats.length, bytes: Buffer.byteLength(JSON.stringify(this.saved)) };
  }

  /** Saves a note, or a rule that always applies, or only in one folder. Returns false if it is known already. */
  remember(text: string, from: string, { kind, folder }: { kind?: 'rule'; folder?: string } = {}): boolean {
    const note = text.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE_CHARS);
    if (!note) throw new Error('The note is empty.');
    if (SECRET.test(note)) throw new Error('Passwords, keys and card numbers are never remembered.');
    if (this.saved.notes.some((n) => n.text.toLowerCase() === note.toLowerCase())) return false;
    const isRule = (n: { kind?: 'rule' | undefined }) => n.kind === 'rule';
    const rules = this.saved.notes.filter(isRule);
    if (kind === 'rule' && rules.length >= MAX_RULES) throw new Error(`There are ${MAX_RULES} rules already. Remove one in Settings first.`);
    const added = { id: randomUUID(), text: note, from, date: new Date(this.now()).toISOString(), ...(kind ? { kind } : {}), ...(kind && folder ? { folder: path.resolve(folder) } : {}) };
    const all = [...this.saved.notes, added];
    const facts = new Set(all.filter((n) => !isRule(n)).slice(-MAX_NOTES));
    this.saved.notes = all.filter((n) => isRule(n) || facts.has(n));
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
    const ranked = this.saved.notes.filter(({ kind }) => kind !== 'rule').map((note, age) => ({ note, age, fit: fit(note.text) })).sort((a, b) => b.fit - a.fit || b.age - a.age);
    const lines: string[] = [];
    let used = 0;
    for (const { note } of ranked) {
      if (used + note.text.length > maxChars) continue;
      used += note.text.length;
      lines.push(`- ${note.text}`);
    }
    return lines.length ? `\n\n(What you know about the user from earlier chats. Use it only where it helps:\n${lines.join('\n')})` : '';
  }

  /** The rules of the user for the instructions of a model. Those of the project come first, because they are the most exact. */
  rules(folder: string, contextTokens: number): string {
    const all = this.saved.notes.filter(({ kind }) => kind === 'rule');
    const here = all.filter((rule) => rule.folder !== undefined && isInside(rule.folder, path.resolve(folder)));
    let left = rulesRoom(contextTokens);
    const fitting = (list: typeof all) => list.toReversed().filter(({ text }) => (left -= text.length + 3) >= 0).toReversed().map(({ text }) => `- ${text}`);
    const [project, general] = [fitting(here), fitting(all.filter((rule) => rule.folder === undefined))];
    if (project.length + general.length === 0) return '';
    return `\n\nRules that the user gave you. They always apply, unless the user says something else now:\n${[...general, ...project].join('\n')}`;
  }

  /** The same for the end of a message, if they are short. Small models forget what stands far away from it. */
  reminder(folder: string): string {
    const texts = this.saved.notes.filter((rule) => rule.kind === 'rule' && (rule.folder === undefined || isInside(rule.folder, path.resolve(folder)))).map(({ text }) => text);
    const joined = texts.join(' ');
    return joined === '' || joined.length > REMINDER_CHARS ? '' : `\n\n(Keep to the rules of the user in this answer, without mentioning them: ${joined})`;
  }

  /** Keeps a rule that the user gives in a message. Returns what to tell the user, or undefined if there is none or it is known. */
  hearRule(message: string, folder: string, from: string): string | undefined {
    const rule = ruleIn(message);
    if (!rule) return undefined;
    try {
      return this.remember(rule.text, from, { kind: 'rule', ...(rule.isHere ? { folder } : {}) }) ? `New rule${rule.isHere ? ' for this project' : ''}: ${rule.text} You can remove it in Settings.` : undefined;
    } catch (error) {
      return `This rule was not kept: ${errorText(error)}`;
    }
  }

  private save(): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
  }
}
