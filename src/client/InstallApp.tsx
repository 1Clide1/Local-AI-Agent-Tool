import { install, useInstallState } from './install.js';

const HINTS = {
  installed: 'The app is installed and has its own window.',
  ready: 'Get your own window, taskbar button and Start menu entry.',
  unavailable: 'Already installed, or this browser has no install button for web pages. In Chrome and Edge, look for the install icon in the address bar.',
};

/** Installs the app through the browser, which adds it to the Start menu. */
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
