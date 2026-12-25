import { useEffect, useRef } from 'react';
import type { Settings, Status } from '../shared/types.js';
import { api } from './api.js';

interface Props {
  status: Status;
  onAnswered: (change: Partial<Settings>) => void;
  onError: (e: Error) => void;
}

/** After the first spoken message: should the answers be spoken as well? Settings can change it later. */
export function VoiceOffer({ status, onAnswered, onError }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  const answer = (isOn: boolean, voice = status.settings.speaker.voice) => {
    if (isOn && !status.speaker) api.install(['speaker']).catch(onError);
    onAnswered({ speaker: { isOn, voice, isAsked: true } });
  };
  return (
    <dialog ref={dialog} className="offer" aria-labelledby="voice-offer-title" onClose={() => answer(false)}>
      <h2 id="voice-offer-title">Should the answers be spoken too?</h2>
      <p>
        When you speak, a small voice model reads the answer aloud. It runs on this computer&apos;s processor.
        {!status.speaker && ' It is downloaded once, 28 MB from Hugging Face.'}
      </p>
      <div>
        <button className="primary" autoFocus onClick={() => answer(true, 'female')}>Yes, a female voice</button>
        <button className="outline" onClick={() => answer(true, 'male')}>Yes, a male voice</button>
        <button className="outline" onClick={() => answer(false)}>No</button>
      </div>
    </dialog>
  );
}
