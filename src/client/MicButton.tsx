import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';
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
    <Button type="button" className={`mic ${state}`} aria-label={LABELS[state]} title={state === 'recording' ? 'Click, press Enter, or be quiet for five seconds to send' : LABELS[state]} disabled={state === 'transcribing' || state === 'asking'} onClick={toggle}>
      {state === 'recording' ? (
        <Icon name="stop" />
      ) : (
        <Icon name="mic" />
      )}
      {stream && <LevelMeter stream={stream} />}
      {state !== 'idle' && <span className="small">{NOTES[state]}</span>}
    </Button>
  );
}
