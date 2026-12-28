import { useEffect, useState } from 'react';
import { Progress } from './ui/index.js';
import { WorkSign, type Worker } from './WorkSign.js';

const WORD_MS = 4000;

export const LOADING_WORDS = ['Loading', 'Waking up', 'Unpacking', 'Warming up', 'Settling in'];
export const WORKING_WORDS = ['Thinking', 'Pondering', 'Working', 'Puzzling', 'Tinkering', 'Brewing', 'Sketching', 'Weaving'];

interface Props {
  words: string[];
  /** Said to screen readers, which should not hear every changing word. */
  label: string;
  detail?: string;
  /** Shows the animation above the text instead of beside it. */
  large?: boolean;
  /** Finished part, from 0 to 1. */
  share?: number;
  /** Decides which sign is shown. */
  worker?: Worker;
}

/** The sign of who works, a changing word with light moving across it, and the time spent so far. */
export function Loader({ words, label, detail, large, share, worker = 'chat' }: Props) {
  const [started] = useState(() => Date.now());
  const [first] = useState(() => Math.floor(Math.random() * words.length));
  const [now, setNow] = useState(started);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const passed = now - started;
  const word = words[(first + Math.floor(passed / WORD_MS)) % words.length];
  return (
    <div className={large ? 'loader large' : 'loader'}>
      <span className="hidden-label" role="status">{label}</span>
      <WorkSign worker={worker} {...(large ? { large } : {})} />
      <span aria-hidden="true">
        <span className="shimmer">{word}…</span>
        <span className="muted small"> ({Math.floor(passed / 1000)}s{detail && ` · ${detail}`})</span>
      </span>
      {share !== undefined && <Progress value={share} max={1} aria-label={label} />}
    </div>
  );
}
