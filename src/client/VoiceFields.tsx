import { VOICE_NAMES, type Settings, type Status, type VoiceKind } from '../shared/types.js';
import { Button, Check, Select } from './ui/index.js';
import { MicrophoneField } from './MicrophoneField.js';
import { api } from './api.js';
import { speakAnswer, stopSpeaking, unlockVoice, chooseVoice } from './voicePlayer.js';

interface Props {
  status: Status;
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
  onError: (e: Error) => void;
}

/** Speaking to the model, and hearing its answers. */
export function VoiceFields({ status, settings, onChange, onError }: Props) {
  const { speaker } = settings;
  const isLoading = status.download?.state === 'running';
  const change = (next: Partial<Settings['speaker']>) => onChange({ speaker: { ...speaker, isAsked: true, ...next } });
  const turnOn = (isOn: boolean) => {
    if (isOn && !status.speaker && speaker.voice !== 'sam') api.install(['speaker']).catch(onError);
    if (!isOn) stopSpeaking();
    change({ isOn });
  };
  const tryIt = () => {
    unlockVoice();
    stopSpeaking();
    chooseVoice(speaker.voice);
    speakAnswer('Hello! This is how I sound. What shall we do today?', true, onError);
  };
  const needsModel = speaker.voice !== 'sam' && !status.speaker;
  return (
    <>
      {status.speech ? (
        <label className="field">
          <span>
            Speak to the model
            <p className="small muted">
              Shows a microphone in every message box. The recording ends when you click again, press Enter, or are quiet for five seconds, and is then sent.
              Uses the processor for a few seconds.
            </p>
          </span>
          <Check type="checkbox" checked={settings.voice} onChange={(e) => onChange({ voice: e.target.checked })} />
        </label>
      ) : (
        <div className="field">
          <span>
            Speak to the model
            <p className="small muted">Turns English speech into text on this computer. It is a download of 0.2 GB.</p>
          </span>
          <Button variant="outline" disabled={isLoading} onClick={() => void api.install(['voice']).catch(onError)}>Download</Button>
        </div>
      )}
      {status.speech && settings.voice && <MicrophoneField onError={onError} />}
      <label className="field">
        <span>
          Spoken answers
          <p className="small muted">Reads the answer aloud when you spoke to the model. A small voice model does this on the processor, also on weak computers.</p>
        </span>
        <Check type="checkbox" checked={speaker.isOn} onChange={(e) => turnOn(e.target.checked)} />
      </label>
      {speaker.isOn && (
        <div className="field">
          <span>
            Voice
            {speaker.voice === 'sam' && <p className="small muted">SAM needs no model at all.</p>}
            {needsModel && <p className="small muted">{isLoading ? 'The voice is being downloaded.' : 'This voice needs a download of 28 MB.'}</p>}
          </span>
          <span className="bar">
            <Select aria-label="Voice" value={speaker.voice} onChange={(e) => change({ voice: e.target.value as VoiceKind })}>
              {Object.entries(VOICE_NAMES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </Select>
            {needsModel
              ? <Button variant="outline" disabled={isLoading} onClick={() => void api.install(['speaker']).catch(onError)}>Download</Button>
              : <Button variant="outline" onClick={tryIt}>Try it</Button>}
          </span>
        </div>
      )}
    </>
  );
}
