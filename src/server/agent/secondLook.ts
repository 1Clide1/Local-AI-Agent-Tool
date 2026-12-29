import { textOf } from '../../shared/textOf.js';
import type { ChatMessage } from '../../shared/types.js';
import type { LlamaServer } from '../llama/llamaServer.js';
import { filesNow } from '../agents/filesNow.js';
import { judge, proofOf } from '../agents/judge.js';
import { filesOf } from '../agents/talk.js';

/** Whether an answer in the chat is worth a second look: work was done, and the user neither refused a part nor was asked something. */
export function isWorthALook({ parts }: ChatMessage): boolean {
  const calls = parts.flatMap((part) => (part.type === 'tool' ? [part.call] : []));
  const last = parts.findLast((part) => part.type === 'text');
  if (calls.length === 0 || parts.some(({ type }) => type === 'media')) return false;
  if (calls.some(({ isError, result }) => isError && /did not allow|turned (this|it)? ?off/i.test(textOf(result)))) return false;
  return last?.type === 'text' && !/\?\W*$/.test(last.text.trim().split('\n').at(-1) ?? '');
}

const SMALL_TALK = /^\W*(thanks?|thank you|thx|hi|hello|hey|bye|good (morning|night|evening)|ok(ay)?|great|cool|nice|perfect)\b[^?]{0,30}$/i;
/** The answer should lead on to the next request, unless it does already or nothing was really asked. */
export function shouldLeadOn(request: string, { parts }: ChatMessage): boolean {
  const last = parts.findLast((part) => part.type === 'text');
  if (last?.type !== 'text' || SMALL_TALK.test(request) || parts.some((part) => part.type === 'notice' && part.isError)) return false;
  return !/\?\W*$/.test(last.text.trim());
}

/** The question at the end of the last answer was not written by the model in its conversation, so it has to hear of it. */
export function askedAtTheEnd(messages: ChatMessage[]): string {
  const last = messages.findLast(({ role }) => role === 'assistant')?.parts.at(-1);
  return last?.type === 'text' && last.isAnswer ? `(At the end of your last answer you asked: "${last.text}")\n\n` : '';
}

/** Lets the model compare its own work with the request. Returns what is still missing, so that it can go on by itself. */
export async function whatIsMissing(llama: LlamaServer, request: string, reply: ChatMessage, folder: string, signal: AbortSignal, tested = ''): Promise<string | undefined> {
  if (!isWorthALook(reply)) return undefined;
  const said = reply.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n').slice(-3_000);
  // A look that fails is no reason to bother the user. The answer is there already.
  const verdict = await judge(llama, request, said, proofOf([reply]) + (await filesNow(folder, filesOf([reply], folder))) + tested, `The assistant works in the folder ${folder}.`, signal).catch(() => undefined);
  return verdict && !verdict.reached && verdict.missing ? verdict.missing : undefined;
}
