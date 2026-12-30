import type { Status } from '../shared/types.js';
import { useIsPreparing } from './voicePlayer.js';

/** Says why a voice cannot be heard yet: its model is loaded first, or the sentence is being made. */
export function VoiceNotice({ status, isPopup = false }: { status: Status; isPopup?: boolean }) {
  const isPreparing = useIsPreparing();
  const isLoading = !status.isVoiceLoaded && status.settings.speaker.voice !== 'sam';
  return (
    <div className={isPopup ? 'voice-notice popup' : 'voice-notice'} role="status">
      {isPreparing && (
        <p>
          <span className="spinner" aria-hidden="true" />
          <span>
            <b>{isLoading ? 'Loading the voice model…' : 'Preparing the voice…'}</b>
            {isLoading && <span className="small muted">This takes a few seconds the first time, and after five minutes without use.</span>}
          </span>
        </p>
      )}
    </div>
  );
}
