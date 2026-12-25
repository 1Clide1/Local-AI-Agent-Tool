import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { Access } from '../shared/types.js';
import { QrCode } from './QrCode.js';
import { api } from './api.js';
import { isOnThisComputer } from './device.js';

const MIN_PASSWORD = 12;

/** The link for phones on the same Wi-Fi, with a QR code. Asks for a password first, because the app can run commands. */
export function PhoneLink({ onError }: { onError: (e: Error) => void }) {
  const [access, setAccess] = useState<Access>();
  const [password, setPassword] = useState('');
  const [isBusy, setBusy] = useState(false);
  useEffect(() => {
    api.access().then(setAccess, onError);
  }, [onError]);
  if (!access) return null;
  const { url, problem, asksFor, isOn } = access.wifi;
  const run = (work: Promise<Access>) => {
    setBusy(true);
    work.then(setAccess, onError).finally(() => setBusy(false));
  };
  const start = (e: SyntheticEvent) => {
    e.preventDefault();
    run(access.isOn ? api.setWifi(true) : api.setPassword('', '', password).then(() => api.setWifi(true)));
    setPassword('');
  };
  if (isOn && asksFor !== undefined) {
    return (
      <div className="phone-start">
        <p className="notice" role="alert"><b>This may be a public network: {asksFor}.</b> It is not marked as private on this computer. Strangers on it could see the link and what you send, and try to guess your password.</p>
        <p className="small muted">At home, you can mark it as private in the network settings of your computer. The app changes neither the network nor the firewall, so phones may still be blocked here.</p>
        {isOnThisComputer() && (
          <div className="choices">
            <button className="primary" disabled={isBusy} onClick={() => run(api.setWifi(false))}>Keep it closed</button>
            <button className="outline" disabled={isBusy} onClick={() => run(api.setWifi(true, true))}>Open it here anyway</button>
          </div>
        )}
      </div>
    );
  }
  if (isOn) {
    return (
      <div className="phone-link">
        {url ? (
          <>
            <QrCode link={url} label={`QR code for ${url}`} />
            <div>
              <p><b>Scan this with the camera of your phone.</b> It opens the app in your browser. Then sign in with your password.</p>
              <p><a href={url} target="_blank" rel="noreferrer">{url}</a></p>
              <ul className="small muted">
                <li>Your phone has to be on the same Wi-Fi, and this computer has to be on.</li>
                <li>If nothing loads, check that your phone is not on a guest Wi-Fi, which often keeps devices apart.</li>
                <li>This link is not encrypted, so only use it on a Wi-Fi that you trust. The microphone and notifications need Tailscale.</li>
              </ul>
            </div>
          </>
        ) : <p className="notice" role="status">{problem ?? 'Looking for your network…'}</p>}
        {isOnThisComputer() && <button className="outline small" disabled={isBusy} onClick={() => run(api.setWifi(false))}>Turn the Wi-Fi link off</button>}
      </div>
    );
  }
  if (!isOnThisComputer()) return <p className="small muted">The Wi-Fi link can only be turned on at the computer that runs the app.</p>;
  return (
    <form className="phone-start" onSubmit={start}>
      <p className="muted">Shows a link and a QR code for phones on your Wi-Fi. Nobody gets in without your password.</p>
      {!access.isOn && (
        <label>
          Choose a password, at least {MIN_PASSWORD} characters
          <input type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="small muted">You will also need it here, each time the app was restarted.</span>
        </label>
      )}
      <button className="primary" disabled={isBusy || (!access.isOn && password.length < MIN_PASSWORD)}>{isBusy ? 'Opening…' : 'Show the QR code'}</button>
    </form>
  );
}

/** The same in a window of its own, opened from the sidebar or offered once. */
export function PhoneDialog({ onClose, onError }: { onClose: () => void; onError: (e: Error) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="offer phone-dialog" aria-labelledby="phone-title" onClose={onClose}>
      <h2 id="phone-title">Use this on your phone</h2>
      <PhoneLink onError={onError} />
      <button className="outline" onClick={() => dialog.current?.close()}>Close</button>
    </dialog>
  );
}
