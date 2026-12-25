/** Longer answers are not read to the end. */
const MAX_CHARS = 1_500;
const REST = 'The rest is on the screen.';
const MAX_SENTENCE = 400;

/** Cuts sentences that are too long for one go, between words. */
const cut = (sentence: string): string[] => sentence.match(new RegExp(`.{1,${MAX_SENTENCE - 1}}(?:\\s|$)|\\S{${MAX_SENTENCE - 1}}`, 'g'))?.map((part) => part.trim()) ?? [];

/** Turns an answer into something that sounds right: no code, tables, links or signs for formatting. */
export function toSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, ' The code is on the screen. ')
    .replace(/^\s*\|.*\|\s*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+(.*)$/gm, '$1.')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_~>#|]+/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/([^.!?:;,\s])\s*\n+/g, '$1. ')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Cuts an answer that is still being written into sentences, so that speaking can start before it is finished. Give it the whole
 * text so far every time. It returns only what is new and complete.
 */
export class SentenceReader {
  private spoken = 0;
  private isFull = false;

  next(markdown: string, isDone: boolean): string[] {
    // A code block that is not closed yet could still turn out to be something else.
    const isInCode = (markdown.match(/```/g)?.length ?? 0) % 2 === 1;
    const text = toSpeech(isInCode && !isDone ? markdown.slice(0, markdown.lastIndexOf('```')) : markdown);
    if (this.isFull) return [];
    const rest = text.slice(this.spoken);
    const end = isDone ? rest.length : Math.max(0, ...[...rest.matchAll(/[.!?](?=\s)/g)].map((m) => m.index + 1));
    const ready = rest.slice(0, end);
    this.spoken += end;
    const sentences = ready.match(/.+?(?:[.!?]+(?=\s|$)|$)/g)?.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s)).flatMap(cut) ?? [];
    if (this.spoken <= MAX_CHARS || sentences.length === 0) return sentences;
    this.isFull = true;
    return [...sentences, REST];
  }
}

/** How long a pause ends a spoken message, and how long the app waits for the first word. */
export const PAUSE_MS = 5_000;
export const NOTHING_MS = 20_000;
const LOUDEST_ROOM = 0.02;

/** Decides from the loudness when someone has finished speaking. Learns how loud the room itself is. */
export class PauseWatch {
  private room = 0.004;
  private hasSpoken = false;
  private quietMs = 0;
  private totalMs = 0;

  /** `loudness` is the average strength of the sound, from 0 to 1, during the last `ms`. */
  hear(loudness: number, ms: number): 'listening' | 'finished' | 'nothing' {
    this.totalMs += ms;
    const isVoice = loudness > Math.max(0.01, this.room * 3);
    if (isVoice) {
      this.hasSpoken = true;
      this.quietMs = 0;
    } else {
      this.room = Math.min(LOUDEST_ROOM, this.room * 0.95 + loudness * 0.05);
      this.quietMs += ms;
    }
    if (this.hasSpoken && this.quietMs >= PAUSE_MS) return 'finished';
    return !this.hasSpoken && this.totalMs >= NOTHING_MS ? 'nothing' : 'listening';
  }
}
