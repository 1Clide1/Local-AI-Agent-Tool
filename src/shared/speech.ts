/** Longer answers are not read to the end. */
const MAX_CHARS = 1_500;
/** About five minutes, which is enough for what the agents explain. */
export const REPORT_CHARS = 5_000;
const REST = 'The rest is on the screen.';
const MAX_SENTENCE = 400;

/** Cuts sentences that are too long for one go, between words. */
const cut = (sentence: string): string[] => sentence.match(new RegExp(`.{1,${MAX_SENTENCE - 1}}(?:\\s|$)|\\S{${MAX_SENTENCE - 1}}`, 'g'))?.map((part) => part.trim()) ?? [];

/** Signs that people say as words, or leave out. */
const SAID: [sign: RegExp, words: string][] = [
  // A long path is only noise. The last part is what matters.
  [/\b[a-z]:[\\/](?:[^\\/\n"'<>|:*?]+[\\/])*([^\\/\n"'<>|:*?\s,;]+)/gi, '$1'],
  [/\be\.g\.,?/gi, 'for example'], [/\bi\.e\.,?/gi, 'that is'], [/\betc\./gi, 'and so on'], [/\bvs\.?(?=\s)/gi, 'versus'],
  [/([\w-])\.(txt|md|json|js|jsx|ts|tsx|py|css|html?|csv|pdf|docx?|xlsx?|png|jpe?g|log|yml|yaml|toml|sh|bat)\b/gi, '$1 dot $2'],
  [/(\w)[_](?=\w)/g, '$1 '], [/(?<=\s)&(?=\s)/g, 'and'], [/\s(?:->|→|=>)\s/g, ', then '], [/(\d)\s*%/g, '$1 percent'], [/(\d)\s*[×x*]\s*(?=\d)/g, '$1 times '], [/(\d)\s*=\s*(?=\d)/g, '$1 equals '], [/(\d)\s*\+\s*(?=\d)/g, '$1 plus '], [/(\d)\s?GB\b/g, '$1 gigabytes'],
  // A thought in brackets or after a dash is a short pause.
  [/\s+[–—-]\s+/g, ', '], [/\s*\(([^()]*)\)/g, ', $1,'],
];

/** Turns an answer into something that sounds right: no code, tables, links or signs for formatting. */
export function toSpeech(markdown: string): string {
  const plain = markdown
    .replace(/```[\s\S]*?(```|$)/g, ' The code is on the screen. ')
    .replace(/^\s*\|.*\|\s*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+(.*)$/gm, '$1.')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/\*\*|__|~~/g, '');
  return SAID.reduce((text, [sign, words]) => text.replace(sign, words), plain)
    .replace(/[*_~>#|]+/g, '')
    .replace(/,\s*(?=[.,!?;:])/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/([^.!?:;,\s])\s*\n+/g, '$1. ')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

/** How long a person would wait after a sentence: a little longer after a question, and when a new thought begins. */
export const breathAfter = (sentence: string): number => (sentence.endsWith('?') ? 450 : sentence.endsWith(':') ? 260 : sentence.length < 25 ? 220 : 340);

const REMEMBERED = 40;
/** Models and steps repeat themselves. Said once is enough, so this knows what was said lately. */
export class SaidOnce {
  private lately: string[] = [];

  isNew(sentence: string): boolean {
    const words = sentence.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (words === '' || this.lately.includes(words)) return false;
    this.lately = [...this.lately, words].slice(-REMEMBERED);
    return true;
  }

  forget(): void {
    this.lately = [];
  }
}

/** Shorter than this, a sentence is over before the next one is made, and the voice would stumble. */
const SHORT = 28;
const LONGEST_TOGETHER = 180;
/** "Hello! This is how I sound." is said in one go, as people do. */
export function joinShort(sentences: string[]): string[] {
  const joined: string[] = [];
  for (const sentence of sentences) {
    const last = joined.at(-1);
    if (last !== undefined && last.length < SHORT && last.length + sentence.length < LONGEST_TOGETHER) joined[joined.length - 1] = `${last} ${sentence}`;
    else joined.push(sentence);
  }
  return joined;
}

/**
 * Cuts an answer that is still being written into sentences, so that speaking can start before it is finished. Give it the whole
 * text so far every time. It returns only what is new and complete.
 */
export class SentenceReader {
  private spoken = 0;

  /** Answers stop after a while. The report about a long work may take longer, because it is there to be listened to. */
  constructor(private readonly most = MAX_CHARS) {}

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
    const together = joinShort(sentences);
    if (this.spoken <= this.most || together.length === 0) return together;
    this.isFull = true;
    return [...together, REST];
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
