import { LevelMeter } from './LevelMeter.js';
import { useRecorder, type RecorderState } from './useRecorder.js';

const LABELS: Record<RecorderState, string> = {
  idle: 'Speak',
  asking: 'Allow the microphone in the window of your browser',
  recording: 'Stop and send',
  transcribing: 'Writing down what you said',
};
const NOTES: Record<RecorderState, string> = { idle: '', asking: 'Allow the microphone…', recording: 'Stop', transcribing: 'Writing…' };

/** Records speech and sends the text that Whisper heard. While it listens, it is a stop button. */
export function MicButton({ onText, onError }: { onText: (text: string) => void; onError: (e: Error) => void }) {
  const { state, stream, toggle } = useRecorder(onText, onError);
  return (
    <button type="button" className={`mic ${state}`} aria-label={LABELS[state]} title={state === 'recording' ? 'Click, press Enter, or be quiet for five seconds to send' : LABELS[state]} disabled={state === 'transcribing' || state === 'asking'} onClick={toggle}>
      {state === 'recording' ? (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      )}
      {stream && <LevelMeter stream={stream} />}
      {state !== 'idle' && <span className="small">{NOTES[state]}</span>}
    </button>
  );
}
