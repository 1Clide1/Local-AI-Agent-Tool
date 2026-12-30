import { Button } from './ui/index.js';
import { isIos } from './device.js';
import { install, useInstallState } from './install.js';

const HINTS = {
  ready: 'Get your own window, and an icon in the Start menu or on the home screen.',
  unavailable: 'Already installed, or this browser has no install button for web pages. In Chrome and Edge, look for the install icon in the address bar.',
};

/** Installs the app through the browser, which adds it to the Start menu. Gone once the app is open in its own window or was just installed. */
export function InstallField() {
  const state = useInstallState();
  if (state === 'installed') return null;
  return (
    <div className="field">
      <span>
        Install as an app
        <p className="small muted">{state === 'unavailable' && isIos() ? 'In Safari, tap Share, then "Add to Home Screen". The app gets its own icon and opens without the address bar.' : HINTS[state]}</p>
      </span>
      {state === 'ready' && <Button variant="outline" onClick={() => void install()}>Install</Button>}
    </div>
  );
}
