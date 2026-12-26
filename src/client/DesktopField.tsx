import { useEffect, useState } from 'react';
import { Button } from './ui/index.js';
import { api } from './api.js';
import { toError } from '../shared/errors.js';

/** Saves the app to the desktop, and turns it off. */
export function DesktopField({ onError }: { onError: (e: Error) => void }) {
  const [isSaved, setSaved] = useState<boolean>();
  useEffect(() => {
    api.desktop().then((d) => setSaved(d.isSaved), onError);
  }, [onError]);
  const change = (save: boolean) => {
    setSaved(undefined);
    (save ? api.saveToDesktop() : api.removeFromDesktop()).then(() => setSaved(save), (error: unknown) => {
      setSaved(!save);
      onError(toError(error));
    });
  };
  const turnOff = () => {
    if (confirm('Turn off the app and its models? Chats are kept, and one click starts it again.')) api.shutDown().catch(onError);
  };
  return (
    <>
      <div className="field">
        <span>
          Save to desktop
          <p className="small muted">
            {isSaved
              ? 'On your desktop. The shortcut starts the app without a terminal, and so does the "Start the harness" button that you see when the app is off.'
              : 'Adds a shortcut that starts the app without a terminal, and lets the "Start the harness" button do the same when the app is off.'}
          </p>
        </span>
        <Button variant="outline" disabled={isSaved === undefined} onClick={() => change(!isSaved)}>{isSaved ? 'Remove' : 'Save to desktop'}</Button>
      </div>
      <div className="field">
        <span>
          Turn off
          <p className="small muted">Stops the app and frees the memory that the model uses.</p>
        </span>
        <Button variant="outline" onClick={turnOff}>Turn off</Button>
      </div>
    </>
  );
}
