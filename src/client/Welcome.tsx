import { MEDIA_WORDS, type EngineId, type MediaKind } from '../shared/media.js';
import type { Status } from '../shared/types.js';
import { Greeting } from './Greeting.js';
import { InstallOffer } from './InstallApp.js';
import { LOADING_WORDS, Loader } from './Loader.js';
import { ModelPicker } from './ModelPicker.js';
import { Setup } from './Setup.js';

interface Props {
  status?: Status;
  media?: MediaKind;
  onPickModel: (id: string) => void;
  onPickEngine: (id: EngineId) => void;
  onSetFps: (fps: number) => void;
  onError: (e: Error) => void;
}

/** What to do next: set up the app, pick a model, wait for it, or ask something. */
function NextStep({ status, media, onPickModel, onPickEngine, onError }: Omit<Props, 'onSetFps'>) {
  const state = status?.model.state;
  const isOff = state !== 'ready' && state !== 'starting';
  if (status && isOff && (!status.chatInstalled || status.models.length === 0)) return <Setup status={status} onError={onError} />;
  if (status && isOff) {
    return (
      <>
        <p className="muted">Which model do you want to use?</p>
        <ModelPicker status={status} onPick={onPickModel} onPickEngine={onPickEngine} />
      </>
    );
  }
  if (status && state === 'starting') {
    return (
      <>
        <Loader large words={LOADING_WORDS} label={`Loading ${status.model.id}`} detail={status.model.id} />
        <p className="muted small">{media ? 'You can already type your description.' : 'Large models take about 40 seconds. You can already type your question.'}</p>
      </>
    );
  }
  return <p className="muted">{media ? `Describe the ${MEDIA_WORDS[media]} you want.` : 'Ask a question, attach files, or choose a folder to work in.'}</p>;
}

/** The start screen of a new chat. */
export function Welcome({ onSetFps, ...next }: Props) {
  const settings = next.status?.settings;
  return (
    <div className="log">
      <div className="welcome">
        <InstallOffer />
        <Greeting holidays={settings?.holidayAnimations ?? false} fps={settings?.animationFps ?? 60} onSetFps={onSetFps} />
        <NextStep {...next} />
      </div>
    </div>
  );
}
