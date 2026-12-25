import { useState } from 'react';
import { dismissInstall, install, useInstallState, wasInstallDismissed } from './install.js';

/** Offers to install the app the first time it is opened in a browser. */
export function InstallOffer() {
  const state = useInstallState();
  const [isHidden, setHidden] = useState(wasInstallDismissed);
  if (state !== 'ready' || isHidden) return null;
  return (
    <div className="install" role="region" aria-label="Install the app">
      <img src="icon.svg" alt="" width="40" height="40" />
      <span>
        <b>Install Local AI Agent</b>
        <span className="small muted">Get your own window, taskbar button and Start menu entry.</span>
      </span>
      <button className="primary" onClick={() => void install()}>Install</button>
      <button className="outline" onClick={() => { dismissInstall(); setHidden(true); }}>Not now</button>
    </div>
  );
}

const HINTS = {
  installed: 'The app is installed and has its own window.',
  ready: 'Get your own window, taskbar button and Start menu entry.',
  unavailable: 'Already installed, or this browser has no install button for web pages. In Chrome and Edge, look for the install icon in the address bar.',
};

/** The install button in Settings, for users who said "Not now" before. */
export function InstallField() {
  const state = useInstallState();
  return (
    <div className="field">
      <span>
        Install as an app
        <p className="small muted">{HINTS[state]}</p>
      </span>
      {state === 'ready' && <button className="outline" onClick={() => void install()}>Install</button>}
    </div>
  );
}
