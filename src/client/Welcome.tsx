import type { ReactNode } from 'react';
import type { MediaKind } from '../shared/media.js';
import type { Settings, Status } from '../shared/types.js';
import { Examples } from './Examples.js';
import { Greeting } from './Greeting.js';
import { LOADING_WORDS, Loader } from './Loader.js';
import { ModelPicker } from './ModelPicker.js';
import { Setup } from './Setup.js';

interface Props {
  status?: Status;
  media?: MediaKind;
  onPickModel: (id: string) => void;
  onSettings: (change: Partial<Settings>) => void;
  onExample: (text: string) => void;
  onError: (e: Error) => void;
  /** Offers to go on with what was interrupted. */
  interrupted?: ReactNode;
}

/** What to do next: set up the app, pick a model, wait for it, or ask something. */
function NextStep({ status, media, onPickModel, onExample, onError }: Omit<Props, 'onSettings' | 'interrupted'>) {
  const state = status?.model.state;
  const isOff = state !== 'ready' && state !== 'starting';
  if (status && isOff && (!status.chatInstalled || status.models.length === 0)) return <Setup status={status} onError={onError} />;
  if (status && isOff) {
    return (
      <>
        <p className="muted">Which model do you want to use?</p>
        <ModelPicker status={status} onPick={onPickModel} />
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
  return <Examples status={status} onPick={onExample} />;
}

/** The start screen of a new chat. */
export function Welcome({ onSettings, interrupted, ...next }: Props) {
  const settings = next.status?.settings;
  return (
    <div className="log">
      <div className="welcome">
        {settings && <Greeting settings={settings} onSettings={onSettings} />}
        {interrupted}
        <NextStep {...next} />
      </div>
    </div>
  );
}
