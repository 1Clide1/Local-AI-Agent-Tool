import { useState } from 'react';
import { toError } from '../shared/errors.js';
import { Button, Check } from './ui/index.js';
import { isIos } from './device.js';
import { canNotify, notify, notifyChoice, saveNotifyChoice, turnOffNotifications, turnOnNotifications } from './notifications.js';

/** Notifications of this device, for when the app is in the background. */
export function NotificationField({ onError }: { onError: (e: Error) => void }) {
  const [choice, setChoice] = useState(notifyChoice);
  const change = (isOn: boolean) => {
    (isOn ? turnOnNotifications() : turnOffNotifications()).then(() => setChoice(notifyChoice()), (e: unknown) => {
      setChoice(notifyChoice());
      onError(toError(e));
    });
  };
  return (
    <div className="field stack">
      <label className="heading">
        <span>
          Notifications
          <p className="small muted">
            {canNotify()
              ? 'Tells you on this device when an action needs your approval, or when the agents finish, while you are doing something else. Only an empty wake-up call goes through the maker of your browser.'
              : isIos() ? 'On an iPhone or iPad, first add the app to the home screen: tap Share, then "Add to Home Screen". Then open it from there.' : 'This browser cannot show notifications here.'}
          </p>
        </span>
        <Check type="checkbox" checked={choice.isOn} disabled={!canNotify()} onChange={(e) => change(e.target.checked)} />
      </label>
      {choice.isOn && (
        <div className="choices">
          <label className="tick"><Check type="checkbox" checked={choice.hasSound} onChange={(e) => { const next = { ...choice, hasSound: e.target.checked }; saveNotifyChoice(next); setChoice(next); }} /> Soft sound</label>
          <Button variant="outline" className="small" onClick={() => void notify('Your approval is needed', 'This is only a test.').catch(onError)}>Try it</Button>
        </div>
      )}
    </div>
  );
}
