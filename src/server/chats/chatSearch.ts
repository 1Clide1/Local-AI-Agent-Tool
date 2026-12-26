import type { Chat, ChatMessage } from '../../shared/types.js';

const PASSAGE_CHARS = 500;
/** Words too common to tell chats apart. */
export const COMMON = new Set('a an and are as at be did do for from had has have how i in is it me my of on or our that the this to was we what when where which who with you your'.split(' '));

export interface ChatPassage {
  title: string;
  date: string;
  role: ChatMessage['role'];
  text: string;
}

export const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** The separate texts of a message. Tool calls are long, so they only count when they are asked for. */
function textsOf(message: ChatMessage, withTools: boolean): string[] {
  const said = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('').trim();
  if (!withTools) return [said];
  return [said, ...message.parts.flatMap((p) => (p.type === 'tool' && !p.call.name.endsWith('chat_search') ? [`${p.call.name} ${JSON.stringify(p.call.input)}\n${p.call.result ?? ''}`] : []))];
}

/** Finds the messages that best match `query`, newest first when equally good. */
export function searchChats(chats: Pick<Chat, 'title' | 'updatedAt' | 'messages'>[], query: string, limit: number, withTools = false): ChatPassage[] {
  const terms = [...new Set(words(query))].filter((w) => !COMMON.has(w));
  const found: (ChatPassage & { score: number; at: number })[] = [];
  for (const chat of chats) {
    for (const message of chat.messages) {
      for (const text of textsOf(message, withTools)) {
        const present = new Set(words(text));
        const score = terms.filter((t) => present.has(t)).length;
        if (score === 0) continue;
        const lower = text.toLowerCase();
        const first = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0));
        const start = Math.max(0, first - PASSAGE_CHARS / 4);
        found.push({
          title: chat.title,
          date: new Date(chat.updatedAt).toISOString().slice(0, 10),
          role: message.role,
          text: text.slice(start, start + PASSAGE_CHARS),
          score,
          at: chat.updatedAt,
        });
      }
    }
  }
  return found
    .sort((a, b) => b.score - a.score || b.at - a.at)
    .slice(0, limit)
    .map(({ title, date, role, text }) => ({ title, date, role, text }));
}
