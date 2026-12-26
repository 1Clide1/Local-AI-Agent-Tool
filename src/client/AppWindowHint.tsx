import { useState } from 'react';
import { Button } from './ui/index.js';
import { api } from './api.js';
import { isInstalled, isOnThisComputer } from './device.js';
import { toError } from '../shared/errors.js';

/** Kept until the tab is closed, so the next tab shows the way again. */
const KEY = 'stays-in-tab';

/** In a browser tab on the app's own computer: one click to the app's own window, which is the better place for it. */
export function AppWindowHint({ onError }: { onError: (e: Error) => void }) {
  const [state, setState] = useState<'offered' | 'opening' | 'opened' | 'hidden'>(() =>
    isOnThisComputer() && !isInstalled() && sessionStorage.getItem(KEY) === null ? 'offered' : 'hidden',
  );
  if (state === 'hidden') return null;
  const open = () => {
    setState('opening');
    api.openAppWindow().then(() => setState('opened'), (error: unknown) => {
      setState('offered');
      onError(toError(error));
    });
  };
  const stay = () => {
    sessionStorage.setItem(KEY, 'yes');
    setState('hidden');
  };
  return (
    <div className="window-hint" role="status">
      {state === 'opened' ? (
        <span>Local AI Agent is open in its own window. You can close this tab.</span>
      ) : (
        <>
          <span><b>Better in its own window:</b> more room, an icon of its own, and closing it turns everything off.</span>
          <Button variant="primary" className="small" disabled={state === 'opening'} onClick={open}>{state === 'opening' ? 'Opening…' : 'Open the app window'}</Button>
        </>
      )}
      <Button variant="outline" className="small" onClick={stay}>{state === 'opened' ? 'OK' : 'Stay in this tab'}</Button>
    </div>
  );
}
