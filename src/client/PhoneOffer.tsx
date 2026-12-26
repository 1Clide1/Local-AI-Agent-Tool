import { useEffect, useRef, useState } from 'react';
import { Button, Dialog } from './ui/index.js';
import { deviceName, isInstalled, isIos } from './device.js';
import { install, useInstallState } from './install.js';

/** Kept on the phone, because every device has a home screen of its own. */
const KEY = 'home-screen-asked';

/** The phone's version of the question about the desktop: asks once whether to put the app on the home screen. */
export function PhoneOffer() {
  const [isOpen, setOpen] = useState(() => localStorage.getItem(KEY) === null && !isInstalled());
  const state = useInstallState();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (isOpen && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [isOpen]);
  if (!isOpen) return null;
  const close = () => {
    localStorage.setItem(KEY, 'yes');
    setOpen(false);
  };
  return (
    <Dialog ref={dialog} className="offer" aria-labelledby="phone-offer-title" onClose={close}>
      <img src="icon.svg" alt="" width="72" height="72" />
      <h2 id="phone-offer-title">Put Local AI Agent on your {deviceName() ?? 'phone'}?</h2>
      {isIos() ? (
        <p>In Safari, tap <b>Share</b> (the square with an arrow), then <b>Add to Home Screen</b>. The app then opens full screen{isSecureContext ? ' and can send you notifications' : ''}.</p>
      ) : (
        <p>{state === 'ready' ? 'It gets an icon and opens full screen.' : 'Open the menu of your browser and tap "Install app" or "Add to home screen".'}</p>
      )}
      <div>
        {state === 'ready' && <Button variant="primary" onClick={() => void install().finally(close)}>Install</Button>}
        <Button variant={state === 'ready' ? 'outline' : 'primary'} onClick={close}>{state === 'ready' ? 'Not now' : 'Got it'}</Button>
      </div>
    </Dialog>
  );
}
