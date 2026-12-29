import { useState } from 'react';
import type { AgentSettings } from '../shared/agents.js';
import type { LoggedAction, Status } from '../shared/types.js';
import { Details, Select, Summary, Switch } from './ui/index.js';
import { AgentPermissions } from './AgentPermissions.js';
import { FINANCE_RISK } from '../shared/finance.js';
import { TeamField } from './TeamField.js';
import { HelperModelField } from './HelperModelField.js';
import { api } from './api.js';
import { englishLocale } from '../shared/understanding.js';

interface Props {
  agents: AgentSettings;
  status: Status;
  isLowSpec: boolean;
  onChange: (agents: AgentSettings) => void;
  onError: (e: Error) => void;
}

/** The Agents section in Settings. */
export function AgentsField({ agents, status, isLowSpec, onChange, onError }: Props) {
  const [log, setLog] = useState<LoggedAction[]>();
  return (
    <section className="field stack">
      <p className="small muted">These rules only count in the Agents tab. &quot;Always allow&quot; stays on until you change it here.</p>
      <AgentPermissions value={agents.permissions} isLowSpec={isLowSpec} onChange={(permissions, changed) => onChange({ ...agents, permissions, yeses: { ...agents.yeses, [changed]: 0 } })} />
      <label className="field">
        <span>
          Pause after
          <p className="small muted">A round ends when the main agent stops by itself. The agents then check the goal and go on.</p>
        </span>
        <Select value={agents.maxRounds} onChange={(e) => onChange({ ...agents, maxRounds: Number(e.target.value) })}>
          {[10, 25, 50, 100, 250, 1000].map((n) => <option key={n} value={n}>{n} rounds</option>)}
        </Select>
      </label>
      <label className="field">
        <span>
          Go on after an unexpected end
          <p className="small muted">If the app or the computer closes in the middle of the work, the agents go on at the next start. If it happens again within 10 minutes, they wait for you.</p>
        </span>
        <Switch checked={agents.goesOn} onChange={(e) => onChange({ ...agents, goesOn: e.target.checked })} />
      </label>
      <TeamField agents={agents} status={status} onChange={onChange} />
      <HelperModelField agents={agents} status={status} onChange={onChange} />
      <p className="small notice"><b>Trading and money.</b> {FINANCE_RISK}</p>
      <Details onToggle={(e) => { if (e.currentTarget.open) api.actionLog().then(setLog, onError); }}>
        <Summary><b>What the agents did</b> <span className="muted">the latest 200 actions</span></Summary>
        <ul className="action-log small">
          {log?.length === 0 && <li className="muted">Nothing yet.</li>}
          {log?.map((a, i) => (
            <li key={i}>
              <time className="muted">{new Date(a.time).toLocaleString(englishLocale(navigator.language))}</time> <b>{a.who}</b> {a.tool} <code>{a.target}</code> {a.decision === 'refused' && <span className="error">refused</span>}
            </li>
          ))}
        </ul>
      </Details>
    </section>
  );
}
