import { LOW_SPEC_REASONS } from '../shared/agents.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { ENGINE_LABELS, MEDIA_NAMES, type EngineId } from '../shared/media.js';
import type { Status } from '../shared/types.js';
import { Unavailable } from './Unavailable.js';

export type Section = 'chat' | 'agents';

/** The two sections of the app. Both use the chat model, so going between them changes nothing on the graphics card. */
export function SectionSwitch({ status, section, onPick }: { status: Status; section?: Section; onPick: (section: Section) => void }) {
  const note = status.mission ? (status.missionAsks ? ' · asks you' : ' · working') : '';
  return (
    <div className="switch sections" role="group" aria-label="Section">
      <button className="small" aria-pressed={section === 'chat'} title="Ask questions, work with files, make pictures and videos" onClick={() => onPick('chat')}>Chat</button>
      <button className="small" aria-pressed={section === 'agents'} title="An agent works on a goal by itself" onClick={() => onPick('agents')}>Agents{note}</button>
    </div>
  );
}

const ENGINES: EngineId[] = ['chat', 'image', 'video'];
/** The section is already called Chat. */
const labelOf = (id: EngineId): string => (id === 'chat' ? 'Text' : ENGINE_LABELS[id]);

/** Inside Chat: answers, pictures or videos. Only one engine fits on the graphics card, so picking one turns the other off. */
export function EngineSwitch({ status, isBusy, onPick }: { status: Status; isBusy: boolean; onPick: (id: EngineId) => void }) {
  const isLight = isLowSpec(status.settings);
  const nameOf = (id: EngineId) => (id === 'chat' ? (status.settings.lastModel ?? 'a chat model') : MEDIA_NAMES[id].toLowerCase());
  const shown = ENGINES.filter((id) => id === 'chat' || isLight || status.mediaInstalled[id]);
  if (shown.length === 1) return null; // Settings offers the downloads
  return (
    <div className="switch" role="group" aria-label="What the chat makes">
      {shown.map((id) =>
        id !== 'chat' && !status.mediaInstalled[id] ? (
          <Unavailable key={id} reason={LOW_SPEC_REASONS.media}><span className="tab small">{labelOf(id)}</span></Unavailable>
        ) : (
          <button
            key={id}
            className="small"
            aria-pressed={status.engine === id}
            disabled={isBusy && status.engine !== id}
            title={status.engine === id ? `Running: ${nameOf(id)}` : `Turns off the current engine and loads ${nameOf(id)}, set up as you left it`}
            onClick={() => onPick(id)}
          >
            {labelOf(id)}
          </button>
        ))}
    </div>
  );
}
