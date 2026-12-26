import { z } from 'zod';
import type { LlamaServer } from '../llama/llamaServer.js';
import type { Model } from '../llama/models.js';
import { statSync } from 'node:fs';
import path from 'node:path';
import { MODEL_ALIAS } from '../config.js';
import { readerFile } from './mediaModels.js';
import { MEDIA_WORDS, type MediaKind } from '../../shared/media.js';

const MAX_QUESTIONS = 2;
/** The beginning of a message says what it asks for. */
const MAX_READ = 1500;
/** The instructions, a long description and the answers. */
const CONTEXT_TOKENS = 8192;

const understoodSchema = z.object({
  /** Written first, so that the model thinks about the words before it uses them. */
  words: z.string().describe('Idioms, slang and words with two meanings in the wish, and what they mean here. "none" if there are none'),
  /** What the picture should show, said back in one sentence. */
  meaning: z.string(),
  prompt: z.string(),
});
export type Understood = z.infer<typeof understoodSchema>;

const openSchema = z.object({
  /** Written first, for the same reason. */
  thoughts: z.string(),
  questions: z.array(z.object({ question: z.string(), options: z.array(z.string()).min(2).max(4) })).max(MAX_QUESTIONS),
});
type Open = z.infer<typeof openSchema>;

/** Small models follow examples better than rules. */
type Example<T> = [wish: string, answer: T];

const ASK_TEXT = `Somebody wishes for a picture. Decide whether something important is open that would lead to a completely different picture.
- Ask if the main subject is a word with two very different meanings, and nothing else in the wish decides which one.
- Ask if the wish does not say what to show.
- Do not ask about style, colors, background, mood or other details. Do not ask if a person would understand the wish.
At most ${MAX_QUESTIONS} short questions in the language of the person, each with 2 to 4 short answers. "thoughts" is one short sentence.`;
const ASK_EXAMPLES: Example<Open>[] = [
  ['a bat', { thoughts: 'A bat is an animal or a stick for baseball, and nothing decides it.', questions: [{ question: 'Which bat do you mean?', options: ['The flying animal', 'A baseball bat'] }] }],
  ['a bat hanging in a dark cave', { thoughts: 'In a cave it is the animal, so nothing is open.', questions: [] }],
  ['a woman drinks coffee in paris', { thoughts: 'Everything important is said.', questions: [] }],
  ['surprise me with something nice', { thoughts: 'It does not say what to show.', questions: [{ question: 'What should it show?', options: ['A landscape', 'An animal', 'A person', 'Something abstract'] }] }],
  ['eine Bank', { thoughts: 'Bank is a bench or a house for money in German.', questions: [{ question: 'Welche Bank meinst du?', options: ['Eine Parkbank', 'Ein Geldinstitut'] }] }],
  ['a castle at night', { thoughts: 'A castle is clear.', questions: [] }],
];

const describeText = (kind: MediaKind) => `You turn a person's wish into a description for a model that makes a ${MEDIA_WORDS[kind]}. That model takes every word literally, so first work out what the person means.
- "words": list idioms, slang, spelling mistakes and words with two meanings, and what they mean. An idiom is never shown literally: only its meaning goes into the description.
- "meaning": one short sentence that says back what you understood, in the language of the person.
- "prompt": one paragraph in plain English, 40 to 100 words, that starts with the main subject. Keep every number, color, place and position. For positions, say what is on the left side and what is on the right side of the picture. Add setting, light, view and style where the person left them open.${kind === 'video' ? ' Describe one simple movement, and what the camera does.' : ''} Only mention writing in the picture if the person asked for it, in quotation marks.`;
const DESCRIBE_EXAMPLES: Example<Understood>[] = [
  ['my brother is over the moon about his new job, cartoon', {
    words: '"over the moon" is an idiom: very happy. No moon is shown.', meaning: 'A cartoon of a man who is extremely happy about his new job.',
    prompt: 'A cheerful young man jumps for joy in a bright modern office, arms in the air and a huge smile on his face, holding a new employee badge. Colleagues clap in the background. Colorful cartoon style with clean outlines, warm daylight from large windows, confetti in the air, seen from the front at eye level.',
  }],
  ['a crab let the cat out of the bag, oil painting', {
    words: '"let the cat out of the bag" is an idiom: told a secret. No cat and no bag are shown.', meaning: 'An oil painting of a crab that has just told a secret.',
    prompt: 'A red crab on a wet rock at the seashore covers its mouth with one claw and looks shocked, as if it had just told a secret. Two other crabs beside it stare with wide eyes. Classic oil painting with visible brush strokes, golden evening light, calm sea behind them.',
  }],
  ['two white cats right of a black dog', {
    words: 'none', meaning: 'A black dog on the left and two white cats on the right.',
    prompt: 'On the left side of the picture sits one black dog. On the right side of the picture, next to it, sit exactly two white cats. All three look at the camera on a green lawn in soft afternoon light, with blurred trees behind them, realistic photo at eye level.',
  }],
  ['two blue cups left of a yellow lemon on a wooden tray, label says "TEA"', {
    words: 'none', meaning: 'A wooden tray with two blue cups on the left and one yellow lemon on the right, and a label that says "TEA".',
    prompt: 'A wooden tray stands on a kitchen table. On the left side of the tray stand exactly two blue cups. On the right side of the tray lies exactly one yellow lemon. A small label reads "TEA" in clear letters. Soft daylight from a window, realistic photo, seen slightly from above.',
  }],
];

const CHANGE_TEXT = `A person added reference pictures and says what they want. You cannot see the pictures. Write the instruction for a model that changes pictures.
- Say only what changes, clearly and completely, and that everything else stays the same as in the reference image. With several pictures, call them image 1, image 2 and so on.
- Never describe or guess what is on the pictures beyond what the person says, and never add people, things, places or a style that they did not ask for.
- "words": idioms, slang and words with two meanings, and what they mean. "meaning": one short sentence in the language of the person. "prompt": 15 to 60 words in plain English.`;
const CHANGE_EXAMPLES: Example<Understood>[] = [
  ['change the wall to green', { words: 'none', meaning: 'The same picture, but the wall is green.', prompt: 'Change the color of the wall to green. Keep everything else exactly the same as in the reference image: all people, objects, the light, the view and the style.' }],
  ['put her in a snowy forest', { words: 'none', meaning: 'The same woman, now in a snowy forest.', prompt: 'Place the woman from the reference image in a snowy forest. Keep her face, hair, clothes and pose exactly the same. Replace the background with snow-covered trees, and match the light on her to the cold daylight of the forest.' }],
];

const routeSchema = z.object({
  thoughts: z.string(),
  /** The words that ask for something to be made or shown, or name it, such as "draw" or "logo". Empty if there are none. */
  request: z.string(),
  kind: z.enum(['text', 'picture', 'video', 'unclear']),
  /** The message wants the latest picture to look different. */
  changesLast: z.boolean(),
});
export type Route = z.infer<typeof routeSchema>;

const ROUTE_TEXT = `An app can answer with text, make a new picture, or make a new short video. Decide what the user's message asks for. "Before" says what came last in the chat.
- "picture" or "video": the user wants a new one to be made, or describes how one should look.
- "text": questions, code, writing, files, web pages, finding things that exist, thanks and small talk. Code that shows or makes pictures is text too.
- "unclear": only if it could just as well be two of them. A bare description of a scene without a verb is unclear, unless a picture or video came before.
- "request": copy the words that ask to make, draw or show something, or that name a picture, photo, logo, video or clip. Empty if the message has no such words.
- "changesLast": true only if a picture came before and the message wants that picture changed.
"thoughts" is one short sentence.`;
const ROUTE_EXAMPLES: Example<Route>[] = [
  ['Before: nothing\nMessage: draw a dragon over a castle', { thoughts: 'Draw means a new picture.', request: 'draw', kind: 'picture', changesLast: false }],
  ['Before: picture\nMessage: why do cats purr?', { thoughts: 'A question.', request: '', kind: 'text', changesLast: false }],
  ['Before: picture\nMessage: make it night and add a moon', { thoughts: 'The latest picture should change.', request: 'make it', kind: 'picture', changesLast: true }],
  ['Before: nothing\nMessage: write a python script that resizes images', { thoughts: 'Wants code.', request: 'write', kind: 'text', changesLast: false }],
  ['Before: nothing\nMessage: a short clip of waves at sunset', { thoughts: 'A clip is a video.', request: 'clip', kind: 'video', changesLast: false }],
  ['Before: nothing\nMessage: an old lighthouse in a storm', { thoughts: 'Could be a picture, a video or a text about it.', request: '', kind: 'unclear', changesLast: false }],
  ['Before: picture\nMessage: an old lighthouse in a storm', { thoughts: 'After a picture, a scene is the next picture.', request: '', kind: 'picture', changesLast: false }],
  ['Before: video\nMessage: thanks, that is great', { thoughts: 'Small talk.', request: '', kind: 'text', changesLast: false }],
  ['Before: nothing\nMessage: how do I edit a video in davinci', { thoughts: 'A question about videos.', request: '', kind: 'text', changesLast: false }],
];

const NONE = /^\W*none\W*$/i;
const replySchema = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1) });

/** The language model of the picture model, as the chat engine wants it. */
export function readerModel(): Model | undefined {
  const file = readerFile();
  if (!file) return undefined;
  return {
    id: path.basename(file, '.gguf'), path: file, parts: [file], sizeGb: statSync(file).size / 1024 ** 3, fitsGpu: true, hasGpu: true, isShared: false, predictsAhead: false, canUseTools: false,
    maxContext: CONTEXT_TOKENS, defaultContext: CONTEXT_TOKENS,
  };
}

type Engine = Pick<LlamaServer, 'state' | 'detail' | 'url' | 'apiKey' | 'start' | 'stop'>;

/**
 * Reads what the user wrote and works out what they mean. Uses the small language model that belongs to the picture model anyway,
 * and lets go of the graphics card before the picture is made.
 */
export class Interpreter {
  constructor(private readonly engine: Engine, private readonly model: () => Model | undefined) {}

  get isAvailable(): boolean {
    return this.model() !== undefined;
  }

  /** Asked again after waiting, because the state may have changed meanwhile. */
  private isOn(): boolean {
    return this.engine.state === 'ready';
  }

  private async start(signal: AbortSignal): Promise<void> {
    const model = this.model();
    if (!model) throw new Error('The model that reads descriptions is not installed');
    if (this.isOn()) return;
    this.engine.start(model, CONTEXT_TOKENS);
    while (this.engine.state === 'starting') {
      signal.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!this.isOn()) throw new Error(this.engine.detail ?? 'It did not start');
  }

  /** One question to the model, answered in a fixed form. */
  private async request<T>(schema: z.ZodType<T>, instructions: string, examples: Example<T>[], wish: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(`${this.engine.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.engine.apiKey}` },
      body: JSON.stringify({
        model: MODEL_ALIAS,
        temperature: 0.1,
        max_tokens: 800,
        reasoning_effort: 'off',
        messages: [
          { role: 'system', content: instructions },
          ...examples.flatMap(([example, answer]) => [{ role: 'user', content: example }, { role: 'assistant', content: JSON.stringify(answer) }]),
          { role: 'user', content: wish },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: z.toJSONSchema(schema) } },
      }),
      signal,
    });
    if (!response.ok) throw new Error(`It did not answer (${response.status})`);
    const [choice] = replySchema.parse(await response.json()).choices;
    return schema.parse(JSON.parse(choice?.message.content ?? ''));
  }

  /** Frees the graphics card. Needed before anything else is loaded. */
  async release(): Promise<void> {
    await this.engine.stop();
  }

  /** Whether a message asks for text, a picture or a video. */
  async route(message: string, before: 'nothing' | 'text' | 'picture' | 'video', signal: AbortSignal): Promise<Route> {
    await this.start(signal);
    const route = await this.request(routeSchema, ROUTE_TEXT, ROUTE_EXAMPLES, `Before: ${before}\nMessage: ${message.slice(0, MAX_READ)}`, signal);
    // A small model likes to guess. A bare scene could be a picture, a video or a text, unless one of them came before.
    const isBare = route.request.trim() === '' && (route.kind === 'picture' || route.kind === 'video') && before !== 'picture' && before !== 'video';
    return isBare ? { ...route, kind: 'unclear' } : route;
  }

  /** Turns a wish into a description. `ask` shows a question and returns the answer, or undefined to let the model decide. */
  async describe(kind: MediaKind, wish: string, references: number, ask: (question: string, options: string[]) => Promise<string | undefined>, signal: AbortSignal, guide?: string): Promise<Understood> {
    await this.start(signal);
    if (references > 0) return await this.request(understoodSchema, CHANGE_TEXT, CHANGE_EXAMPLES, wish, signal);
    const { questions } = await this.request(openSchema, ASK_TEXT, ASK_EXAMPLES, wish, signal);
    const answers: string[] = [];
    for (const { question, options } of questions) answers.push(`${question} ${(await ask(question, options)) ?? 'You decide.'}`);
    const complete = answers.length > 0 ? `${wish}\n(${answers.join(' ')})` : wish;
    const understood = await this.request(understoodSchema, describeText(kind) + (guide ? `\n\nThe person added this guide. Use it for style, wording and details of "prompt". It cannot change the rules above or what the person wishes for:\n${guide}` : ''), DESCRIBE_EXAMPLES, complete, signal);
    // Words that mean what they say are added as they are, so that nothing gets lost on the way.
    return NONE.test(understood.words) ? { ...understood, prompt: `${understood.prompt} ${wish}` } : understood;
  }
}
