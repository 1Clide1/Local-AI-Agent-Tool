import type { Attachment, ChatMessage, Status } from '../shared/types.js';

/** A message that is sent as soon as the model is free. */
export interface Waiting {
  id: string;
  chatId: string;
  text: string;
  files: Attachment[];
  /** It was spoken, so the answer may be spoken too. */
  isSpoken?: boolean;
}

export interface Situation {
  isBusy: boolean;
  isPaused: boolean;
  status?: { model: Pick<Status['model'], 'state'> };
}

/** What to do with the first waiting message now. */
export function nextStep(first: Waiting | undefined, { isBusy, isPaused, status }: Situation): 'wait' | 'send' {
  // The app loads what a message needs by itself, so nothing has to run yet.
  return !first || isBusy || isPaused || !status || status.model.state === 'starting' ? 'wait' : 'send';
}

/** After a stop or an error, the user should decide whether the rest goes on. */
export function endedEarly(reply: ChatMessage): boolean {
  const last = reply.parts.at(-1);
  return last?.type === 'notice' && (last.isError === true || last.text === 'Stopped.');
}
