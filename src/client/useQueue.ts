import { useCallback, useEffect, useRef, useState } from 'react';
import type { EngineId } from '../shared/media.js';
import type { Status } from '../shared/types.js';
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
  /** Done when the switch has begun or failed, and the status shows it. */
  onSwitch: (engine: EngineId) => Promise<void>;
}

/** Messages wait here while the model works, and are sent one after another. */
export function useQueue({ status, isBusy, onSend, onSwitch }: Options) {
  const [waiting, setWaiting] = useState(load);
  const [isPaused, setPaused] = useState(() => load().length > 0);
  /** Meanwhile the status still names the old engine, which must not look like a failure. */
  const [isSwitching, setSwitching] = useState(false);
  const switchedFor = useRef<string>(undefined);
  useEffect(() => sessionStorage.setItem(KEY, JSON.stringify(waiting)), [waiting]);
  const actions = useRef({ onSend, onSwitch });
  useEffect(() => {
    actions.current = { onSend, onSwitch };
  });
  useEffect(() => {
    const first = waiting[0];
    const step = nextStep(first, { isBusy: isBusy || isSwitching, isPaused, status, switchedFor: switchedFor.current });
    if (!first || step === 'wait') return;
    if (step === 'pause') {
      switchedFor.current = undefined;
      setPaused(true);
    } else if (step === 'switch') {
      switchedFor.current = first.id;
      setSwitching(true);
      void actions.current.onSwitch(first.engine).finally(() => setSwitching(false));
    } else {
      switchedFor.current = undefined;
      setWaiting((list) => list.filter((m) => m.id !== first.id));
      actions.current.onSend(first);
    }
  }, [waiting, isBusy, isSwitching, isPaused, status]);

  /** A message sent while the queue is paused goes first, because it is usually a correction. */
  const add = (message: Omit<Waiting, 'id'>, isFirst = isPaused) => {
    const next = { ...message, id: crypto.randomUUID() };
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
