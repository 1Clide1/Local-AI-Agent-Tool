import { LevelMeter } from './LevelMeter.js';
import { useRecorder } from './useRecorder.js';

const LABELS = { idle: 'Speak', recording: 'Stop recording', transcribing: 'Writing down what you said' };

/** Records speech and hands over the text that Whisper heard. */
export function MicButton({ onText, onError }: { onText: (text: string, send: boolean) => void; onError: (e: Error) => void }) {
  const { state, stream, toggle } = useRecorder(onText, onError);
  return (
    <button className={`mic ${state}`} aria-label={LABELS[state]} title={LABELS[state]} disabled={state === 'transcribing'} onClick={toggle}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
      {stream && <LevelMeter stream={stream} />}
      {state !== 'idle' && <span className="small">{state === 'recording' ? 'Listening… Enter sends' : 'Writing…'}</span>}
    </button>
  );
}
