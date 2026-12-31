/** A key or password that the user gave in a message. */
export interface GivenKey {
  name: string;
  value: string;
}

const HIDDEN = 'key kept out of this chat';
export const hasHiddenKey = (text: string): boolean => text.includes(`[${HIDDEN}`);
/** What the user reads after they gave a key. */
export const KEY_NOTE = 'I kept your key out of this chat. The app only holds it in memory until it is closed, and every command that needs it asks you first.';

/** Keys of well-known services say themselves what they are. */
const KNOWN = /\bsk-[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\bhf_[A-Za-z0-9]{30,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}|\bxox[baprs]-[A-Za-z0-9-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;
/** Such as WEATHER_API_KEY=... */
const WITH_NAME = /\b([A-Z][A-Z0-9_]*)=(["']?)([A-Za-z0-9+/_=-]{12,})\2/g;
/** Such as "my api key is ..." */
const SAID = /\b((?:api|access|secret|private)[ _-]?key|(?:access |auth )?token|password|secret)((?:\s+is)?\s*[:=]?\s+|\s*[:=]\s*)(["']?)([A-Za-z0-9+_!@#%^&*=-]{12,})\3/gi;
const SECRET_NAME = /(?:^|_)(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PAT)$/;
/** The engine and the agents use these names themselves. */
const TAKEN = /^(?:ANTHROPIC|CLAUDE|PATH|HOME)/;
/** Words and numbers alone are no key. */
const isMixed = (value: string): boolean => /\d/.test(value) && /[A-Za-z]/.test(value);

/** Takes every key out of a message and puts a name in its place. `before` are the keys that this chat has already. */
export function hideKeys(text: string, before: ReadonlyMap<string, string> = new Map()): { text: string; keys: GivenKey[] } {
  const all = new Map(before);
  const keys: GivenKey[] = [];
  const hide = (value: string, wish?: string): string => {
    let name = [...all].find(([, known]) => known === value)?.[0];
    if (!name) {
      name = wish && !TAKEN.test(wish) && !all.has(wish) ? wish : undefined;
      for (let i = 1; !name; i++) if (!all.has(`KEY_${i}`)) name = `KEY_${i}`;
      all.set(name, value);
    }
    if (!keys.some((key) => key.name === name)) keys.push({ name, value });
    return `[${HIDDEN}: $${name}]`;
  };
  const found = text
    .replace(WITH_NAME, (whole, name: string, _quote: string, value: string) => (SECRET_NAME.test(name) && isMixed(value) ? `${name}=${hide(value, name)}` : whole))
    .replace(KNOWN, (value) => (isMixed(value) ? hide(value) : value))
    .replace(SAID, (whole, what: string, between: string, _quote: string, value: string) => (isMixed(value) ? `${what}${between}${hide(value)}` : whole));
  // The same key can stand somewhere else once more, without a word that says what it is.
  const hidden = [...all.values()].reduce((rest, value) => (value !== '' && rest.includes(value) ? rest.replaceAll(value, () => hide(value)) : rest), found);
  return { text: hidden, keys };
}
