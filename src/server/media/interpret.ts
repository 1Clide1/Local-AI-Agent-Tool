import { z } from 'zod';
import type { LlamaServer } from '../llama/llamaServer.js';
import type { Model } from '../llama/models.js';
import { MODEL_ALIAS } from '../config.js';
import { MEDIA_WORDS, type MediaKind } from '../../shared/media.js';

const MAX_QUESTIONS = 2;
/** The instructions, a long description and the answers. */
const CONTEXT_TOKENS = 8192;

const understoodSchema = z.object({
  /** What the picture should show, said back in one sentence. */
  meaning: z.string(),
  questions: z.array(z.object({ question: z.string(), options: z.array(z.string()).min(2).max(4) })).max(MAX_QUESTIONS),
  prompt: z.string(),
});
export type Understood = z.infer<typeof understoodSchema>;

const instructions = (kind: MediaKind, references: number, mayAsk: boolean) => `You turn a person's wish into a description for a model that makes a ${MEDIA_WORDS[kind]}. The model takes words literally, so work out what the person means first.
- Read idioms, slang, spelling mistakes, names of styles, and words with two meanings from the whole sentence. "Raining cats and dogs" is heavy rain. "A crane at the harbor" is a machine.
- Keep everything the person asked for: numbers of things, colors, places, who does what, what is left or right, and what must not be there. Never replace or drop any of it.
- ${references > 0 ? `The person gave ${references} reference picture${references > 1 ? 's' : ''}. You cannot see ${references > 1 ? 'them' : 'it'}. Say what to keep from ${references > 1 ? 'them, as "image 1", "image 2" and so on' : 'it, as "the reference image"'}, and what changes. Do not guess what is on it, and do not ask about it.` : 'Add what a good picture needs and the person left open: setting, light, view, mood and style. It must fit the wish.'}
- Text that should appear in the picture goes in quotation marks, letter by letter.
- "prompt": one paragraph in plain English, 40 to 110 words, that starts with the main subject. ${kind === 'video' ? 'Describe one simple movement, and what the camera does. ' : ''}Describe what is there, not what is missing.
- "meaning": one short sentence that says back what you understood, in the language of the person.
- "questions": ${mayAsk ? `only if a missing detail would change the whole picture, such as which of two meanings, who or what is shown, or photo or drawing. At most ${MAX_QUESTIONS}, short, in the language of the person, each with 2 to 4 short answers. Leave the list empty if the wish is clear enough. Never ask about small things.` : 'always an empty list.'}`;

const replySchema = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1) });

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

  private async start(signal: AbortSignal): Promise<void> {
    const model = this.model();
    if (!model) throw new Error('The model that reads descriptions is not installed');
    this.engine.start(model, CONTEXT_TOKENS);
    while (this.engine.state === 'starting') {
      signal.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (this.engine.state !== 'ready') throw new Error(this.engine.detail ?? 'It did not start');
  }

  /** What the user means, with questions if something important is open. */
  private async read(kind: MediaKind, wish: string, references: number, mayAsk: boolean, signal: AbortSignal): Promise<Understood> {
    const response = await fetch(`${this.engine.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.engine.apiKey}` },
      body: JSON.stringify({
        model: MODEL_ALIAS,
        temperature: 0.3,
        max_tokens: 700,
        reasoning_effort: 'off',
        messages: [{ role: 'system', content: instructions(kind, references, mayAsk) }, { role: 'user', content: wish }],
        response_format: { type: 'json_schema', json_schema: { name: 'understood', strict: true, schema: z.toJSONSchema(understoodSchema) } },
      }),
      signal,
    });
    if (!response.ok) throw new Error(`It did not answer (${response.status})`);
    const [choice] = replySchema.parse(await response.json()).choices;
    return understoodSchema.parse(JSON.parse(choice?.message.content ?? ''));
  }

  /** Turns a wish into a description. `ask` shows a question and returns the answer, or undefined to let the model decide. */
  async describe(kind: MediaKind, wish: string, references: number, ask: (question: string, options: string[]) => Promise<string | undefined>, signal: AbortSignal): Promise<Understood> {
    try {
      await this.start(signal);
      const first = await this.read(kind, wish, references, true, signal);
      if (first.questions.length === 0) return first;
      const answers: string[] = [];
      for (const { question, options } of first.questions) answers.push(`${question} ${(await ask(question, options)) ?? '(you decide)'}`);
      return await this.read(kind, `${wish}\n\nMore details:\n${answers.join('\n')}`, references, false, signal);
    } finally {
      await this.engine.stop();
    }
  }
}
