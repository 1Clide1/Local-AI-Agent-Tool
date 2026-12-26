import type { Status } from '../shared/types.js';
import { Button } from './ui/index.js';

export type Section = 'chat' | 'agents';

/** The two sections of the app. Both use the chat model, so going between them changes nothing on the graphics card. */
export function SectionSwitch({ status, section, onPick }: { status: Status; section?: Section; onPick: (section: Section) => void }) {
  const note = status.mission ? `${status.missionAsks ? ' · asks you' : ' · working'}${status.waitingGoals > 0 ? `, ${status.waitingGoals} waiting` : ''}` : '';
  return (
    <div className="switch sections" role="group" aria-label="Section">
      <Button className="small" aria-pressed={section === 'chat'} title="Ask questions, work with files, make pictures and videos" onClick={() => onPick('chat')}>Chat</Button>
      <Button className="small" aria-pressed={section === 'agents'} title="An agent works on a goal by itself" onClick={() => onPick('agents')}>Agents{note}</Button>
    </div>
  );
}
