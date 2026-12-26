import { useEffect, useRef, useState } from 'react';
import type { PromptOption, UserPrompt } from '../shared/types.js';
import { toError } from '../shared/errors.js';
import { riskOfWarning } from '../shared/warning.js';
import { Icon } from './ui/Icon.js';
import { Pre } from './Pre.js';
import { Button, Check } from './ui/index.js';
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
      <Button variant="primary" disabled={isSending} onClick={() => input.current?.click()}>
        {isSending ? 'Adding…' : option.label} {option.detail && <span className="small">{option.detail}</span>}
      </Button>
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
  const risk = prompt.warning === undefined ? undefined : riskOfWarning(prompt.warning);
  return (
    <>
    {risk && (
      <div className="risk" role="alert">
        <Icon name="warning" className="sign" />
        <div>
          <h3>{risk.title}</h3>
          <p>{prompt.warning}</p>
          <p className="small">{risk.text}</p>
        </div>
      </div>
    )}
    <div className={prompt.warning ? 'prompt risky' : prompt.options.length === 0 ? 'prompt yours' : 'prompt'} role="alertdialog" aria-label={prompt.title}>
      <h3>{prompt.title}</h3>
      <Pre label="What it would do">{prompt.body}</Pre>
      {prompt.multiple ? (
        <>
          {prompt.options.map((o) => (
            <label className="tick" key={o.value}>
              <Check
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
            <Button variant="primary" disabled={!settled || ticked.length === 0} onClick={() => answer(ticked)}>Continue</Button>
            <Button variant="outline" disabled={!settled} onClick={() => answer([])}>Cancel</Button>
          </div>
        </>
      ) : prompt.options.length > 0 && (
        <div className="choices">
          {prompt.options.map((o) => o.picksPictures && chatId ? <PicturePicker key={o.value} option={o} chatId={chatId} onPicked={(files) => answer([o.value, ...files])} onError={onError} /> : (
            <Button key={o.value} variant="outline" disabled={!settled} onClick={() => answer([o.value])}>
              {o.label} {o.detail && <span className="small muted">{o.detail}</span>}
            </Button>
          ))}
        </div>
      )}
    </div>
    </>
  );
}
