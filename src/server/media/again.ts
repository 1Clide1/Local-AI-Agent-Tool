import type { Attachment, ChatMessage } from '../../shared/types.js';
import type { MediaKind } from '../../shared/media.js';

export interface Again {
  kind: MediaKind;
  name: string;
  /** The wish together with what should be different. */
  wish: string;
  before: string;
  prompt: string;
  attachments: Attachment[];
}

/**
 * If the user said that the last picture or video was not quite right, the next message says what should be different.
 * Then the same wish is made again with it, and with the same photos.
 */
export function madeAgain(messages: ChatMessage[], text: string): Again | undefined {
  const last = messages.at(-1);
  const part = last?.role === 'assistant' ? last.parts.findLast((p) => p.type === 'media') : undefined;
  if (part?.type !== 'media' || part.isGood !== false) return undefined;
  const asked = messages.slice(0, -1).findLast(({ role }) => role === 'user');
  const before = (asked?.parts ?? []).map((p) => (p.type === 'text' ? p.text : '')).join(' ').trim();
  if (!before) return undefined;
  return { kind: part.kind, name: part.name, before, prompt: part.prompt, wish: `${before}. This has to be different than in the last try: ${text}`, attachments: asked?.attachments ?? [] };
}
