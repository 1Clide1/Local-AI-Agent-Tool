import { LOW_SPEC_REASONS, type AgentAction, type AgentPermission, type AgentSettings } from '../shared/agents.js';
import { Select } from './ui/index.js';
import { Unavailable } from './Unavailable.js';

const ROWS: { id: AgentAction; label: string; detail: string }[] = [
  { id: 'read', label: 'Read files', detail: 'Look through the chosen folder.' },
  { id: 'files', label: 'Create and edit files', detail: 'New files and folders, and small changes.' },
  { id: 'commands', label: 'Run commands', detail: 'Such as running and testing code.' },
  { id: 'web', label: 'Search the web', detail: 'Search and read pages.' },
  { id: 'browser', label: 'Use a browser', detail: 'Click and type in a Chrome window of its own.' },
  { id: 'media', label: 'Make pictures and videos', detail: 'The agents pause for one to two minutes each time.' },
];

export const ALWAYS_ASKS =
  'At "Ask first", a kind of action stays allowed once you said yes three times. Always asks with a warning, whatever you choose: deleting or replacing files, files outside the folder, files with passwords, installing programs, publishing, changing the system, and buttons on websites that send, buy or confirm something.';

interface Props {
  value: AgentSettings['permissions'];
  isLowSpec: boolean;
  onChange: (value: AgentSettings['permissions'], changed: AgentAction) => void;
}

/** What the agents may do, one kind of action at a time. */
export function AgentPermissions({ value, isLowSpec, onChange }: Props) {
  return (
    <div className="agent-permissions">
      {ROWS.map(({ id, label, detail }) => {
        const row = (
          <label className="field">
            <span>
              {label}
              <p className="small muted">{detail}</p>
            </span>
            <Select value={value[id]} onChange={(e) => onChange({ ...value, [id]: e.target.value as AgentPermission }, id)}>
              <option value="ask">Ask first</option>
              <option value="allow">Always allow</option>
              <option value="off">Off</option>
            </Select>
          </label>
        );
        return isLowSpec && (id === 'browser' || id === 'media') ? <Unavailable key={id} reason={LOW_SPEC_REASONS[id]}>{row}</Unavailable> : <div key={id}>{row}</div>;
      })}
      <p className="small muted">{ALWAYS_ASKS}</p>
    </div>
  );
}
