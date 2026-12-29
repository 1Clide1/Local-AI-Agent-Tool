import type { ChatMessage } from '../../shared/types.js';

const MAX_MESSAGE_CHARS = 1500;
const MAX_FILES = 40;
const MAX_COMMANDS = 10;
const MAX_COMMAND_CHARS = 200;

/** A message's text without tool calls, shortened if it is very long. */
function textOf(message: ChatMessage, maxChars: number): string {
  const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('').trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)} [shortened]` : text;
}

/**
 * The user's own messages, word for word, to give back to the model after older messages
 * were summarised. Summaries by small models lose instructions and facts the user gave.
 * The latest request and the first one hold the rules, so they get most of the room and always stay. Then come the newest of the others.
 */
export function userMessages(messages: ChatMessage[], maxChars: number): string {
  const own = messages.filter((m) => m.role === 'user');
  const kept = new Map<number, string>();
  let used = 0;
  const keep = (index: number, most: number): boolean => {
    const message = own[index];
    if (!message || kept.has(index)) return true;
    const line = `- ${textOf(message, most)}`;
    if (used + line.length > maxChars && kept.size > 0) return false;
    used += line.length;
    kept.set(index, line);
    return true;
  };
  const third = Math.max(MAX_MESSAGE_CHARS, Math.floor(maxChars / 3));
  keep(own.length - 1, Math.min(third, maxChars));
  keep(0, Math.min(third, maxChars));
  for (let i = own.length - 2; i > 0; i--) if (!keep(i, MAX_MESSAGE_CHARS)) break;
  return `Earlier messages were summarised. These are the user's own messages so far, word for word, oldest first:\n${[...kept].sort(([a], [b]) => a - b).map(([, line]) => line).join('\n')}`;
}

/** What was done in the chat, taken from its saved tool calls: no model has to work for this, and nothing is made up. */
export function workDone(messages: ChatMessage[]): string {
  const files = new Map<string, string>();
  const commands = new Map<string, string>();
  for (const part of messages.flatMap((m) => m.parts)) {
    if (part.type !== 'tool' || part.call.result === undefined) continue;
    const { name, isError } = part.call;
    const input = part.call.input as { file_path?: unknown; command?: unknown };
    if ((name === 'Write' || name === 'Edit') && typeof input.file_path === 'string' && !isError) {
      const change = name === 'Write' ? 'written' : (files.get(input.file_path) ?? 'edited');
      files.delete(input.file_path); // so that the newest come last
      files.set(input.file_path, change);
    }
    if (name === 'Bash' && typeof input.command === 'string') {
      const command = input.command.replace(/\s+/g, ' ').slice(0, MAX_COMMAND_CHARS);
      commands.delete(command);
      commands.set(command, isError ? 'failed' : 'worked');
    }
  }
  const list = (title: string, items: Map<string, string>, max: number) =>
    items.size ? `\n\n${title}\n${[...items].slice(-max).map(([item, state]) => `- ${item} (${state})`).join('\n')}` : '';
  return list('Files you changed in this chat, newest last:', files, MAX_FILES) + list('Latest commands:', commands, MAX_COMMANDS);
}

/**
 * Everything the model gets back after its older messages were summarised. `known` is what the app told it at the start. Some summaries leave
 * that out, and one was empty.
 */
export function afterSummary(messages: ChatMessage[], maxChars: number, known = ''): string {
  return `${userMessages(messages, maxChars)}${workDone(messages)}${known && `\n\n${known.trim()}`}

The whole chat is saved. If a detail is missing from the summary, look it up with chat_search and this_chat instead of guessing.`;
}
