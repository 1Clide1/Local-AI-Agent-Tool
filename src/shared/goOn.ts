import type { Chat, ChatMessage } from './types.js';

/** Shown at the end of an answer that the user stopped. */
export const STOPPED = 'Stopped.';
const CLOSED = 'The app was closed while this was being written. Continue to go on.';

const GO_ON = /^\W*(?:please\s+)?(?:continue|go on|carry on|keep going|resume)(?:\s+please)?\W*$/i;
/** The message means only that the last answer should go on. */
export const wantsToGoOn = (text: string): boolean => GO_ON.test(text);

/** After a stop or an error, the user decides whether the rest goes on. */
export function endedEarly(reply: ChatMessage): boolean {
  const last = reply.parts.at(-1);
  return last?.type === 'notice' && (last.isError === true || last.text === STOPPED || last.text === CLOSED);
}

/** The last answer was stopped, failed, or never began because the app was closed. */
export function isUnfinished(messages: ChatMessage[]): boolean {
  const last = messages.at(-1);
  return last !== undefined && (last.role === 'user' || endedEarly(last));
}

/** A chat that was being answered when the app was closed, or when the computer crashed. */
export function settle(chat: Chat): void {
  chat.isAnswering = undefined;
  const last = chat.messages.at(-1);
  if (last?.role === 'assistant' && !endedEarly(last)) last.parts.push({ type: 'notice', text: CLOSED });
}

const wordsOf = (message: ChatMessage): string => message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');

/** What the user wanted before they said "continue". */
export const unfinishedRequest = (messages: ChatMessage[]): ChatMessage | undefined => messages.findLast((message) => message.role === 'user' && !wantsToGoOn(wordsOf(message)));
export const requestText = wordsOf;

/** So much of a half-written answer is enough to go on with it. */
const LAST_CHARS = 4_000;
/** What was written since the request, also in several tries. A stopped answer is not part of what the engine remembers. */
export function writtenSoFar(messages: ChatMessage[]): string {
  const request = unfinishedRequest(messages);
  const since = request ? messages.slice(messages.lastIndexOf(request) + 1) : [];
  return since.filter(({ role }) => role === 'assistant').map(wordsOf).filter(Boolean).join('').slice(-LAST_CHARS);
}

export const goOnPrompt = (request: string, written: string): string =>
  `Your last answer was interrupted before it was complete. This was my request:\n${request}\n\n${
    written
      ? `I can already read this part of your answer${written.length >= LAST_CHARS ? ', of which this is the end' : ''}:\n"""\n${written}\n"""\nWrite only what comes next, beginning right after its last word. Do not repeat or announce anything, and do not start again.`
      : 'You had not written anything yet, so start now.'
  } If files or commands belong to it, first look at what is done already, and do not do it twice.`;
