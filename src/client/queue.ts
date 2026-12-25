import type { EngineId } from '../shared/media.js';
import type { Attachment, ChatMessage, Status } from '../shared/types.js';

/** A message that is sent as soon as the model is free. */
export interface Waiting {
  id: string;
  chatId: string;
  text: string;
  files: Attachment[];
  /** The engine it was written for. A question must not become a picture because the engine changed meanwhile. */
  engine: EngineId;
  /** It was spoken, so the answer may be spoken too. */
  isSpoken?: boolean;
}

export interface Situation {
  isBusy: boolean;
  isPaused: boolean;
  status?: Pick<Status, 'engine'> & { model: Pick<Status['model'], 'state'> };
  /** Id of the message for which the engine was already switched. */
  switchedFor?: string;
}

/** What to do with the first waiting message now. */
export function nextStep(first: Waiting | undefined, { isBusy, isPaused, status, switchedFor }: Situation): 'wait' | 'send' | 'switch' | 'pause' {
  if (!first || isBusy || isPaused || !status || status.model.state === 'starting') return 'wait';
  if (status.engine !== first.engine) return switchedFor === first.id ? 'pause' : 'switch';
  return status.model.state === 'ready' ? 'send' : 'wait';
}

/** After a stop or an error, the user should decide whether the rest goes on. */
export function endedEarly(reply: ChatMessage): boolean {
  const last = reply.parts.at(-1);
  return last?.type === 'notice' && (last.isError === true || last.text === 'Stopped.');
}
