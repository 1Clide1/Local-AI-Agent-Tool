import { VOICE_MODELS, VOICE_NAMES, type Settings, type Status, type VoiceKind, type VoiceModel } from '../shared/types.js';
import { Button, Switch, Select } from './ui/index.js';
import { MicrophoneField } from './MicrophoneField.js';
import { api } from './api.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { isMissing, packOf } from './voicePack.js';
import { speakSample, stopSpeaking, useIsPreparing } from './voicePlayer.js';

interface Props {
  status: Status;
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
  onError: (e: Error) => void;
}

/** Speaking to the model, and hearing its answers. */
export function VoiceFields({ status, settings, onChange, onError }: Props) {
  const { speaker } = settings;
  const isPreparing = useIsPreparing();
  const isLoading = status.download?.state === 'running';
  const change = (next: Partial<Settings['speaker']>) => onChange({ speaker: { ...speaker, isAsked: true, ...next } });
  const turnOn = (isOn: boolean) => {
    if (isOn && isMissing({ ...status, settings })) api.install([packOf(speaker.model)]).catch(onError);
    if (!isOn) stopSpeaking();
    change({ isOn });
  };
  const tryIt = () => speakSample(speaker.voice, onError);
  const needsModel = isMissing({ ...status, settings });
  // Weak computers only see what runs well there.
  const models = (Object.entries(VOICE_MODELS) as [VoiceModel, (typeof VOICE_MODELS)[VoiceModel]][]).filter(([id]) => id === 'kitten' || !isLowSpec(settings));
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
          <Switch checked={settings.voice} onChange={(e) => onChange({ voice: e.target.checked })} />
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
          <p className="small muted">In Chat, reads the answer aloud when you spoke to the model. In Agents, tells you what they do and explains the result. This runs on the processor and needs no graphics memory.</p>
        </span>
        <Switch checked={speaker.isOn} onChange={(e) => turnOn(e.target.checked)} />
      </label>
      {speaker.isOn && (
        <label className="field">
          <span>
            Voice model
            <p className="small muted">{speaker.voice === 'sam' ? 'SAM speaks without a model. Choose a female or male voice below to use one.' : VOICE_MODELS[speaker.model].detail}</p>
          </span>
          <Select value={speaker.model} disabled={speaker.voice === 'sam'} onChange={(e) => change({ model: e.target.value as VoiceModel })}>
            {models.map(([id, { name }]) => <option key={id} value={id}>{name}{id === 'kokoro' ? ' (recommended)' : ''}</option>)}
          </Select>
        </label>
      )}
      {speaker.isOn && (
        <div className="field">
          <span>
            Voice
            {speaker.voice === 'sam' && <p className="small muted">SAM needs no model at all.</p>}
            {needsModel && <p className="small muted">{isLoading ? 'The voice is being downloaded.' : `This voice model needs a download of ${VOICE_MODELS[speaker.model].download}.`}</p>}
          </span>
          <span className="bar">
            <Select aria-label="Voice" value={speaker.voice} onChange={(e) => change({ voice: e.target.value as VoiceKind })}>
              {Object.entries(VOICE_NAMES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </Select>
            {needsModel
              ? <Button variant="outline" disabled={isLoading} onClick={() => void api.install([packOf(speaker.model)]).catch(onError)}>Download</Button>
              : <Button variant="outline" disabled={isPreparing} onClick={tryIt}>{isPreparing ? 'Loading…' : 'Try it'}</Button>}
          </span>
        </div>
      )}
    </>
  );
}
