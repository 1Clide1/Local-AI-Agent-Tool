import { useEffect, useRef } from 'react';
import { VOICE_MODELS, type Settings, type Status } from '../shared/types.js';
import { Button, Dialog } from './ui/index.js';
import { api } from './api.js';
import { packOf } from './voicePack.js';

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
    if (isOn && !status.speaker) api.install([packOf(status.settings.speaker.model)]).catch(onError);
    onAnswered({ speaker: { ...status.settings.speaker, isOn, voice, isAsked: true } });
  };
  return (
    <Dialog ref={dialog} className="offer" aria-labelledby="voice-offer-title" onClose={() => answer(false)}>
      <h2 id="voice-offer-title">Should the answers be spoken too?</h2>
      <p>
        When you speak, a small voice model reads the answer aloud. It runs on this computer&apos;s processor.
        {!status.speaker && ` It is downloaded once, ${VOICE_MODELS[status.settings.speaker.model].download} from Hugging Face.`}
      </p>
      <div>
        <Button variant="primary" autoFocus onClick={() => answer(true, 'female')}>Yes, a female voice</Button>
        <Button variant="outline" onClick={() => answer(true, 'male')}>Yes, a male voice</Button>
        <Button variant="outline" onClick={() => answer(false)}>No</Button>
      </div>
    </Dialog>
  );
}
