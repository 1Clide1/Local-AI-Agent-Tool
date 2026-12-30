import { createContext, useEffect, useRef } from 'react';
import { VOICE_MODELS, VOICE_NAMES, type Settings, type Status, type VoiceKind } from '../shared/types.js';
import { Button, Dialog, Switch } from './ui/index.js';
import { api } from './api.js';
import { packOf } from './voicePack.js';
import { speakSample, stopSpeaking, unlockVoice } from './voicePlayer.js';
import { VoiceNotice } from './VoiceNotice.js';

/** Takes a message that is only about the voice of the app. Returns true if it did, so that nobody else has to read it. */
export const VoiceWishes = createContext<(text: string) => boolean>(() => false);

interface Props {
  status: Status;
  onChange: (change: Partial<Settings>) => void;
  onClose: () => void;
  onError: (e: Error) => void;
}

/** The voices to choose from, in Chat and Agents. A click on one takes it at once and lets it speak. */
export function VoicePicker({ status, onChange, onClose, onError }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { speaker } = status.settings;
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  const change = (next: Partial<Settings['speaker']>) => {
    const { isOn, voice, model } = { ...speaker, ...next };
    unlockVoice();
    stopSpeaking();
    onChange({ speaker: { isOn, voice, model, isAsked: true } });
    if (!isOn) return;
    if (voice !== 'sam' && !status.speaker) {
      api.install([packOf(model)]).catch(onError);
      return;
    }
    speakSample(voice, onError);
  };
  const isMissing = speaker.isOn && speaker.voice !== 'sam' && !status.speaker;
  return (
    <Dialog ref={dialog} className="offer voices" aria-labelledby="voice-picker-title" onClose={onClose}>
      <h2 id="voice-picker-title">Which voice should I use?</h2>
      <div role="group" aria-label="Voices">
        {(Object.entries(VOICE_NAMES) as [VoiceKind, string][]).map(([id, label]) => (
          <Button key={id} variant={speaker.isOn && speaker.voice === id ? 'primary' : 'outline'} aria-pressed={speaker.isOn && speaker.voice === id} onClick={() => change({ isOn: true, voice: id })}>{label}</Button>
        ))}
      </div>
      <label className="heading"><span>Spoken answers</span><Switch checked={speaker.isOn} onChange={(e) => change({ isOn: e.target.checked })} /></label>
      {isMissing && <p className="small muted" role="status">This voice is being downloaded, {VOICE_MODELS[speaker.model].download}. It speaks as soon as it is there.</p>}
      <VoiceNotice status={status} />
      <div><Button variant="outline" onClick={() => dialog.current?.close()}>Done</Button></div>
    </Dialog>
  );
}
