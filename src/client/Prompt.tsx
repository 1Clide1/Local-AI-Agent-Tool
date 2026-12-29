import { useEffect, useRef, useState } from 'react';
import type { PromptOption, UserPrompt } from '../shared/types.js';
import { toError } from '../shared/errors.js';
import { commandIn, explainCommand } from '../shared/explainCommand.js';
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

const WHAT = 'What does this do, and why do you need it?';

/** Explains what the question is about: at once with what the app knows itself, and then in the words of the model. The question stays open. */
function Explanation({ prompt, asked }: { prompt: UserPrompt; asked: string }) {
  const [more, setMore] = useState<string>();
  const known = explainCommand(commandIn(prompt.body) ?? '');
  useEffect(() => {
    let isCurrent = true;
    const tell = (text: string) => isCurrent && setMore(text);
    api.explainPrompt(prompt.id, asked).then(({ text }) => tell(text), () => tell(''));
    return () => {
      isCurrent = false;
    };
  }, [prompt.id, asked]);
  return (
    <div className="explanation" role="status">
      {asked !== WHAT && <p className="small muted">You asked: {asked}</p>}
      {known.map((line) => <p key={line}>{line}</p>)}
      {more === undefined ? <p className="small muted">The model is adding more. You can already answer.</p> : more ? <p>{more}</p> : known.length === 0 && <p>I cannot explain this right now. If you are unsure, choose Deny. The agent then looks for another way or asks you.</p>}
    </div>
  );
}

/** A question from the agent, shown at the end of the chat. `asked` is what the user wants to know about it before they decide. */
export function Prompt({ prompt, chatId, asked, onError }: { prompt: UserPrompt; chatId?: string; asked?: string; onError: (e: Error) => void }) {
  const [wantsToKnow, setWantsToKnow] = useState(false);
  const question = asked ?? (wantsToKnow ? WHAT : undefined);
  const [ticked, setTicked] = useState<string[]>(prompt.ticked ?? []);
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
      {question !== undefined && <Explanation key={question} prompt={prompt} asked={question} />}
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
                {prompt.isOrdered && ticked.length > 1 && ticked.includes(o.value) && <b>{ticked.indexOf(o.value) + 1}. </b>}{o.label} <span className="small muted">{o.detail}</span>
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
          {question === undefined && prompt.options.some(({ value }) => value === 'deny') && <Button variant="link" onClick={() => setWantsToKnow(true)}>What does this do?</Button>}
        </div>
      )}
    </div>
    </>
  );
}
