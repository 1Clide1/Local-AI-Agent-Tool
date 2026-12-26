import { DEFAULT_HELPERS, LOW_SPEC_REASONS, agentModel, canWorkTogether, isTooWeak, mostHelpers, type AgentSettings } from '../shared/agents.js';
import { isLowSpec } from '../shared/lowSpec.js';
import type { Status } from '../shared/types.js';
import { Select } from './ui/index.js';
import { Unavailable } from './Unavailable.js';

interface Props {
  agents: AgentSettings;
  status: Status;
  onChange: (agents: AgentSettings) => void;
}

/** The model of the agents, and how many sub-agents work at the same time. */
export function TeamField({ agents, status, onChange }: Props) {
  const { settings, models } = status;
  const automatic = agentModel(models, { ...settings, agents: {} });
  const model = agentModel(models, { ...settings, agents }) ?? models.find((m) => m.id === (status.model.id ?? settings.lastModel));
  const most = model ? mostHelpers(settings, model) : 0;
  const isTeam = canWorkTogether(settings, model);
  const isLight = isLowSpec(settings);
  return (
    <>
      <label className="field">
        <span>
          Model of the agents
          <p className="small muted">Your chat keeps its own model. {isLight ? 'Automatic takes the most accurate one that runs well here.' : 'Automatic takes an accurate one that can lead the most sub-agents, and the quicker one if they are equal.'}</p>
        </span>
        <Select value={models.some((m) => m.id === agents.model) ? agents.model : ''} disabled={!!status.mission} onChange={(e) => onChange({ ...agents, model: e.target.value || undefined })}>
          <option value="">Automatic{automatic ? `: ${automatic.id}` : ': the model of your chat'}</option>
          {models.filter((m) => !isTooWeak(m)).map((m) => <option key={m.id} value={m.id}>{m.id} · {isLight ? '' : canWorkTogether(settings, m) ? `0 to ${mostHelpers(settings, m)} sub-agents, ` : '0 sub-agents, '}{m.tokensPerSecond} tok/s</option>)}
        </Select>
      </label>
      {isTeam ? (
        <label className="field">
          <span>
            Sub-agents at the same time
            <p className="small muted">All of them work while the main agent leads. {most} is the most that fits with this model, and each one manages with a little less memory then.</p>
          </span>
          <Select value={Math.min(agents.helpers ?? DEFAULT_HELPERS, most)} disabled={!!status.mission} onChange={(e) => onChange({ ...agents, helpers: Number(e.target.value) })}>
            {Array.from({ length: most + 1 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'None, only the main agent' : `Up to ${n}${n === DEFAULT_HELPERS ? ' (recommended)' : ''}`}</option>)}
          </Select>
        </label>
      ) : isLight ? null : <Unavailable reason={LOW_SPEC_REASONS.helpers}><span className="field"><span>Sub-agents<span className="small muted"> The main agent works alone{model ? ` with ${model.id}` : ''}.</span></span></span></Unavailable>}
    </>
  );
}
