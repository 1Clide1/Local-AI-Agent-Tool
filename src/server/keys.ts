import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { hideKeys } from '../shared/keys.js';
import { DATA_DIR } from './config.js';

/** A command reads its file as the first thing it does. */
const LENT_MS = 15_000;
/** Commands that show everything the system knows, and with it the keys. */
const SHOWS_ALL = /(?:^|[;&|(]\s*)(?:printenv|env|set|export\s+-p|declare\s+-[px]+)\s*(?:$|[;&|)>])/;

/**
 * The keys that the user gave in a chat. They stay in memory until the app is closed. The chat, the model and every file only know their
 * names, and a command gets the value only after the user has said yes to exactly that command.
 */
export class KeyRing {
  private readonly byChat = new Map<string, Map<string, string>>();

  constructor(private readonly folder = path.join(DATA_DIR, 'lent-keys'), private readonly lentMs = LENT_MS) {
    // After a crash, nothing may be left.
    this.clear();
  }

  private clear(): void {
    try {
      for (const name of readdirSync(this.folder)) rmSync(path.join(this.folder, name), { force: true });
    } catch {
      // the folder is made with the first key
    }
  }

  /** The message without its keys, as it is saved and as the model reads it. */
  hide(chatId: string, text: string): string {
    const known = this.byChat.get(chatId) ?? new Map<string, string>();
    const { text: hidden, keys } = hideKeys(text, known);
    if (keys.length === 0) return text;
    for (const { name, value } of keys) known.set(name, value);
    this.byChat.set(chatId, known);
    return hidden;
  }

  /** The names of the keys that a command would get to know. */
  usedBy(chatId: string, command: string): string[] {
    const names = [...(this.byChat.get(chatId)?.keys() ?? [])];
    return SHOWS_ALL.test(command) ? names : names.filter((name) => new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(command));
  }

  /** The command needs a key that the user gave before the app was closed. Nobody has it any more. */
  isGone(chatId: string, command: string): boolean {
    const known = this.byChat.get(chatId);
    return [...command.matchAll(/\$\{?(KEY_\d+)\b/g)].some(([, name = '']) => !known?.has(name));
  }

  /** The command with a private file in front that knows its keys. Only for a command that the user has allowed. */
  lend(chatId: string, command: string): string {
    const names = this.usedBy(chatId, command);
    const known = this.byChat.get(chatId);
    if (names.length === 0 || !known) return command;
    mkdirSync(this.folder, { recursive: true });
    const file = path.join(this.folder, `${randomUUID()}.sh`);
    writeFileSync(file, names.map((name) => `export ${name}='${(known.get(name) ?? '').replaceAll("'", String.raw`'\''`)}'\n`).join(''), { mode: 0o600 });
    setTimeout(() => rmSync(file, { force: true }), this.lentMs).unref();
    return `source '${file.replaceAll('\\', '/').replaceAll("'", String.raw`'\''`)}'; ${command}`;
  }

  /** Some programs print what they were given. The saved chat must not hold it. */
  mask(chatId: string, text: string): string {
    let masked = text;
    for (const value of this.byChat.get(chatId)?.values() ?? []) masked = masked.replaceAll(value, '[key]');
    return masked;
  }
}

export const keyRing = new KeyRing();
