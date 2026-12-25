import type { ChatMessage } from '../../shared/types.js';

const MAX_MESSAGE_CHARS = 1500;

function textOf(message: ChatMessage): string {
  const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('').trim();
  return text.length > MAX_MESSAGE_CHARS ? `${text.slice(0, MAX_MESSAGE_CHARS)} [shortened]` : text;
}

/**
 * The user's own messages, word for word, to give back to the model after older messages
 * were summarised. Summaries by small models lose instructions and facts the user gave.
 * When there is not enough room, the newest messages are kept.
 */
export function userMessages(messages: ChatMessage[], maxChars: number): string {
  const kept: string[] = [];
  let used = 0;
  for (const message of messages.filter((m) => m.role === 'user').reverse()) {
    const line = `- ${textOf(message)}`;
    if (used + line.length > maxChars) break;
    used += line.length;
    kept.unshift(line);
  }
  return `Earlier messages were summarised. These are the user's own messages so far, word for word, oldest first:\n${kept.join('\n')}`;
}
