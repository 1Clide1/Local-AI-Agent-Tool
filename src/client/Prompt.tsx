import { useEffect, useRef, useState } from 'react';
import type { PromptOption, UserPrompt } from '../shared/types.js';
import { toError } from '../shared/errors.js';
import { api } from './api.js';

/** Keeps the second click of a double-click from answering the question that appears next. */
const SETTLE_MS = 600;

/** Lets the user choose pictures from this device. On a phone that includes the camera. */
function PicturePicker({ option, chatId, onPicked, onError }: { option: PromptOption; chatId: string; onPicked: (files: string[]) => void; onError: (e: Error) => void }) {
  const [isSending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const send = (files: File[]) => {
    if (files.length === 0) return;
    setSending(true);
    Promise.all(files.slice(0, 4).map((file) => api.upload(chatId, file))).then((saved) => onPicked(saved.map((s) => s.path)), (error: unknown) => {
      setSending(false);
      onError(toError(error));
    });
  };
  return (
    <>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden aria-label={option.label} onChange={(e) => send([...(e.target.files ?? [])])} />
      <button className="primary" disabled={isSending} onClick={() => input.current?.click()}>
        {isSending ? 'Adding…' : option.label} {option.detail && <span className="small">{option.detail}</span>}
      </button>
    </>
  );
}

/** A question from the agent, shown at the end of the chat. */
export function Prompt({ prompt, chatId, onError }: { prompt: UserPrompt; chatId?: string; onError: (e: Error) => void }) {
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
          {prompt.options.map((o) => o.picksPictures && chatId ? <PicturePicker key={o.value} option={o} chatId={chatId} onPicked={(files) => answer([o.value, ...files])} onError={onError} /> : (
            <button key={o.value} className="outline" disabled={!settled} onClick={() => answer([o.value])}>
              {o.label} {o.detail && <span className="small muted">{o.detail}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
