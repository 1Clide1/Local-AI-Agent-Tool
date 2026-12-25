import { useEffect, useState } from 'react';
import type { UserPrompt } from '../shared/types.js';
import { api } from './api.js';

/** Keeps the second click of a double-click from answering the question that appears next. */
const SETTLE_MS = 600;

/** A question from the agent, shown at the end of the chat. */
export function Prompt({ prompt, onError }: { prompt: UserPrompt; onError: (e: Error) => void }) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const answer = (values: string[]) => {
    api.answerPrompt(prompt.id, values).catch(onError);
  };
  return (
    <div className={prompt.warning ? 'prompt risky' : 'prompt'} role="alertdialog" aria-label={prompt.title}>
      <h3>{prompt.title}</h3>
      {prompt.warning && <p className="error">{prompt.warning}</p>}
      <pre>{prompt.body}</pre>
      {prompt.multiple ? (
        <>
          {prompt.options.map((o) => (
            <label className="tick" key={o.value}>
              <input
                type="checkbox"
                checked={ticked.includes(o.value)}
                onChange={(e) => setTicked(e.target.checked ? [...ticked, o.value] : ticked.filter((v) => v !== o.value))}
              />
              <span>
                {o.label} <span className="small muted">{o.detail}</span>
              </span>
            </label>
          ))}
          <div className="choices">
            <button className="primary" disabled={!settled || ticked.length === 0} onClick={() => answer(ticked)}>Continue</button>
            <button className="outline" disabled={!settled} onClick={() => answer([])}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="choices">
          {prompt.options.map((o) => (
            <button key={o.value} className="outline" disabled={!settled} onClick={() => answer([o.value])}>
              {o.label} {o.detail && <span className="small muted">{o.detail}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
