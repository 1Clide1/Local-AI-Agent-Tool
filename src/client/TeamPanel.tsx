import type { Helper } from '../shared/agents.js';
import type { ChatMessage, UserPrompt } from '../shared/types.js';
import { Button } from './ui/index.js';
import { TOOL_LABELS, toolTarget } from './ToolLine.js';

const STATES: Record<Helper['state'], string> = { waiting: 'Waits', working: 'Works', done: 'Finished', failed: 'Not finished' };
const NEWS = 3;

interface Props {
  live: ChatMessage;
  prompt?: UserPrompt;
  /** What happened, in short sentences. The latest is last. */
  news: string[];
  isReadAloud: boolean;
  onReadAloud: (isOn: boolean) => void;
}

/** The whole team at a glance: the main agent, its sub-agents next to each other, and what happens in words. */
export function TeamPanel({ live, prompt, news, isReadAloud, onReadAloud }: Props) {
  const helpers = live.parts.flatMap((part) => (part.type === 'helper' ? [part.helper] : []));
  const busy = helpers.filter(({ state }) => state === 'working').length;
  const last = live.parts.findLast((part) => part.type === 'tool');
  const call = last?.type === 'tool' ? last.call : undefined;
  const isActing = call !== undefined && call.result === undefined;
  const doing = prompt ? 'Waits for you' : isActing ? `${TOOL_LABELS[call.name] ?? call.name} ${toolTarget(call.input)}` : 'Thinks';
  return (
    <section className="team" aria-label="The team">
      <div className="team-row">
        <div className={`member lead ${prompt ? 'asks' : 'working'}`}>
          <b>Main agent</b>
          <span className="small muted">{doing}</span>
        </div>
        {helpers.length > 0 && (
          <ul>
            {helpers.map(({ id, title, state, steps, activity }) => (
              <li key={id} className={`member ${state}`}>
                <b title={title}>{title}</b>
                <span className="small muted" title={activity}>{STATES[state]}{steps > 0 && ` · ${steps} ${steps === 1 ? 'step' : 'steps'}`}{state === 'working' && activity ? ` · ${activity}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="team-news">
        <ol className="small" aria-live="polite">{news.slice(-NEWS).map((text, i) => <li key={`${news.length - i}`}>{text}</li>)}</ol>
        <Button variant="outline" className="small" aria-pressed={isReadAloud} title="Reads aloud what the team does" onClick={() => onReadAloud(!isReadAloud)}>{isReadAloud ? 'Stop reading aloud' : 'Read aloud'}</Button>
      </div>
      {busy > 1 && <p className="small muted">{busy} sub-agents work at the same time.</p>}
    </section>
  );
}
