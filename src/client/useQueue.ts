import { useCallback, useEffect, useRef, useState } from 'react';
import type { Status } from '../shared/types.js';
import { newId } from './newId.js';
import { nextStep, type Waiting } from './queue.js';

/** Kept per window, so that two windows never send the same message. Survives reloading the page. */
const KEY = 'waiting-messages';

function load(): Waiting[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Waiting[];
  } catch {
    return [];
  }
}

interface Options {
  status?: Status;
  isBusy: boolean;
  onSend: (message: Waiting) => void;
}

/** Messages wait here while the model works, and are sent one after another. */
export function useQueue({ status, isBusy, onSend }: Options) {
  const [waiting, setWaiting] = useState(load);
  const [isPaused, setPaused] = useState(() => load().length > 0);
  useEffect(() => sessionStorage.setItem(KEY, JSON.stringify(waiting)), [waiting]);
  const actions = useRef({ onSend });
  useEffect(() => {
    actions.current = { onSend };
  });
  useEffect(() => {
    const first = waiting[0];
    if (!first || nextStep(first, { isBusy, isPaused, status }) === 'wait') return;
    const timer = setTimeout(() => {
      setWaiting((list) => list.filter((m) => m.id !== first.id));
      actions.current.onSend(first);
    });
    return () => clearTimeout(timer);
  }, [waiting, isBusy, isPaused, status]);

  /** A message sent while the queue is paused goes first, because it is usually a correction. */
  const add = (message: Omit<Waiting, 'id'>, isFirst = isPaused) => {
    const next = { ...message, id: newId() };
    setWaiting((list) => (isFirst ? [next, ...list] : [...list, next]));
    setPaused(false);
  };
  const pause = useCallback((unsent?: Waiting) => {
    if (unsent) setWaiting((list) => [unsent, ...list]);
    setPaused(true);
  }, []);
  return {
    waiting,
    isPaused,
    add,
    pause,
    resume: () => setPaused(false),
    remove: (id: string) => setWaiting((list) => list.filter((m) => m.id !== id)),
    removeChat: (chatId: string) => setWaiting((list) => list.filter((m) => m.chatId !== chatId)),
  };
}
