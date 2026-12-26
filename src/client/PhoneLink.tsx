import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { Access } from '../shared/types.js';
import { Button, Dialog, Input } from './ui/index.js';
import { QrCode } from './QrCode.js';
import { api } from './api.js';
import { isOnThisComputer } from './device.js';

const MIN_PASSWORD = 12;

const NEW_KEY_MS = 3_000;

/** The address with the key that signs a phone in. The key changes after every scan. */
function ScanCode({ url, onError }: { url: string; onError: (e: Error) => void }) {
  const [key, setKey] = useState<string | null>();
  const [scans, setScans] = useState(0);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!isOnThisComputer()) return;
    let isGone = false;
    const look = () => api.phoneKey().then((answer) => {
      if (isGone) return;
      const next = answer.key ?? null;
      if (last.current !== null && next !== null && last.current !== next) setScans((n) => n + 1);
      last.current = next;
      setKey(next);
    });
    look().catch(onError);
    const timer = setInterval(() => void look().catch(() => undefined), NEW_KEY_MS); // the app may be off for a moment
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [onError]);
  if (key === undefined && isOnThisComputer()) return <p className="muted" role="status">Making the code…</p>;
  return (
    <>
      <QrCode link={key ? `${url}/#key=${key}` : url} label="QR code that opens the app on your phone" />
      <div>
        <p><b>Scan this with the camera of your phone.</b> It opens the app in your browser{key ? ' and signs you in' : '. Then sign in with your password'}.</p>
        <p><a href={url} target="_blank" rel="noreferrer">{url}</a></p>
        {scans > 0 && <p role="status"><b>There is a new code now,</b> because the last one was used or became old.</p>}
        <ul className="small muted">
          {key && <li>Whoever scans this can use the app like you, so do not send a picture of it. Every code works once.</li>}
          <li>Your phone has to be on the same Wi-Fi, and this computer has to be on.</li>
          <li>If nothing loads, check that your phone is not on a guest Wi-Fi, which often keeps devices apart.</li>
          <li>This link is not encrypted, so only use it on a Wi-Fi that you trust. The microphone and notifications need Tailscale.</li>
        </ul>
      </div>
    </>
  );
}

/** The link for phones on the same Wi-Fi, with a QR code. The first time, the user chooses whether there is a password. */
export function PhoneLink({ onError }: { onError: (e: Error) => void }) {
  const [access, setAccess] = useState<Access>();
  const [password, setPassword] = useState('');
  const [wantsPassword, setWantsPassword] = useState(false);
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
    run(api.setPassword('', '', password).then(() => api.setWifi(true)));
    setPassword('');
  };
  if (isOn && asksFor !== undefined) {
    return (
      <div className="phone-start">
        <p className="notice" role="alert"><b>This may be a public network: {asksFor}.</b> It is not marked as private on this computer. Strangers on it could see the link and what you send, and try to guess your password.</p>
        <p className="small muted">At home, you can mark it as private in the network settings of your computer. The app changes neither the network nor the firewall, so phones may still be blocked here.</p>
        {isOnThisComputer() && (
          <div className="choices">
            <Button variant="primary" disabled={isBusy} onClick={() => run(api.setWifi(false))}>Keep it closed</Button>
            <Button variant="outline" disabled={isBusy} onClick={() => run(api.setWifi(true, true))}>Open it here anyway</Button>
          </div>
        )}
      </div>
    );
  }
  if (isOn) {
    return (
      <div className="phone-link">
        {url ? (
          <ScanCode url={url} onError={onError} />
        ) : <p className="notice" role="status">{problem ?? 'Looking for your network…'}</p>}
        {isOnThisComputer() && <Button variant="outline" className="small" disabled={isBusy} onClick={() => run(api.setWifi(false))}>Turn the Wi-Fi link off</Button>}
      </div>
    );
  }
  if (!isOnThisComputer()) return <p className="small muted">The Wi-Fi link can only be turned on at the computer that runs the app.</p>;
  if (access.isOn) {
    return (
      <div className="phone-start">
        <p className="muted">Shows a link and a QR code for phones on your Wi-Fi. Your phone will ask for your password.</p>
        <Button variant="primary" disabled={isBusy} onClick={() => run(api.setWifi(true))}>{isBusy ? 'Opening…' : 'Show the QR code'}</Button>
      </div>
    );
  }
  if (!wantsPassword) {
    return (
      <div className="phone-start">
        <p><b>Do you want to use a password on your phone?</b></p>
        <p className="muted">Without one, scanning the QR code on this screen is enough. Nobody else on your Wi-Fi gets in. After a restart of the app, you scan again.</p>
        <div className="choices">
          <Button variant="primary" disabled={isBusy} onClick={() => run(api.setWifi(true))}>{isBusy ? 'Opening…' : 'No, just scan'}</Button>
          <Button variant="outline" disabled={isBusy} onClick={() => setWantsPassword(true)}>Yes, set a password</Button>
        </div>
      </div>
    );
  }
  return (
    <form className="phone-start" onSubmit={start}>
      <label>
        Choose a password, at least {MIN_PASSWORD} characters
        <Input type="password" autoComplete="new-password" autoFocus required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
        <span className="small muted">You will also need it here, each time the app was restarted.</span>
      </label>
      <div className="choices">
        <Button variant="primary" disabled={isBusy || password.length < MIN_PASSWORD}>{isBusy ? 'Opening…' : 'Show the QR code'}</Button>
        <Button type="button" variant="outline" disabled={isBusy} onClick={() => setWantsPassword(false)}>Back</Button>
      </div>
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
    <Dialog ref={dialog} className="offer phone-dialog" aria-labelledby="phone-title" onClose={onClose}>
      <h2 id="phone-title">Use this on your phone</h2>
      <PhoneLink onError={onError} />
      <Button variant="outline" onClick={() => dialog.current?.close()}>Close</Button>
    </Dialog>
  );
}
