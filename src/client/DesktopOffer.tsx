import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../shared/types.js';
import { api } from './api.js';
import { toError } from '../shared/errors.js';

interface Props {
  onAnswered: (change: Partial<Settings>) => void;
  onError: (e: Error) => void;
}

/** Asks once, after the first answer, whether to put the app on the desktop. Settings can do it later. */
export function DesktopOffer({ onAnswered, onError }: Props) {
  const [state, setState] = useState<'asking' | 'saving' | 'saved'>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    api.desktop().then(({ isSaved }) => setState(isSaved ? undefined : 'asking'), onError);
  }, [onError]);
  useEffect(() => {
    if (state && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [state]);
  const close = () => onAnswered({ desktopAsked: true });
  const save = () => {
    setState('saving');
    api.saveToDesktop().then(() => setState('saved'), (error: unknown) => {
      onError(toError(error));
      close();
    });
  };
  if (!state) return null;
  return (
    <dialog ref={dialog} className="offer" aria-labelledby="offer-title" onClose={close}>
      <img src="icon.svg" alt="" width="72" height="72" />
      {state === 'saved' ? (
        <>
          <h2 id="offer-title">It is on your desktop</h2>
          <p>Double-click <b>Local AI Agent</b> there to start everything next time. Closing its window turns everything off.</p>
          <button className="primary" autoFocus onClick={close}>Continue</button>
        </>
      ) : (
        <>
          <h2 id="offer-title">Put Local AI Agent on your desktop?</h2>
          <p>One double-click then starts the app in its own window, without a terminal. You can change this in Settings.</p>
          <div>
            <button className="primary" autoFocus disabled={state === 'saving'} onClick={save}>{state === 'saving' ? 'Saving…' : 'Save to desktop'}</button>
            <button className="outline" disabled={state === 'saving'} onClick={close}>Not now</button>
          </div>
        </>
      )}
    </dialog>
  );
}
