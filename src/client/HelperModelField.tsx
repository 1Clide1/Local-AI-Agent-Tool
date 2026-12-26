import { NO_HELPER_MODEL, canUseTwoModels, helperModels, type AgentSettings } from '../shared/agents.js';
import { isLowSpec } from '../shared/lowSpec.js';
import type { Status } from '../shared/types.js';
import { Select } from './ui/index.js';
import { Unavailable } from './Unavailable.js';

interface Props {
  agents: AgentSettings;
  status: Status;
  onChange: (agents: AgentSettings) => void;
}

/** Which model the sub-agents use. A small second one is quicker, and makes more mistakes. */
export function HelperModelField({ agents, status, onChange }: Props) {
  const { settings, models } = status;
  if (isLowSpec(settings)) return null;
  const title = 'Model of the sub-agents';
  if (!canUseTwoModels(settings)) {
    return <Unavailable reason={NO_HELPER_MODEL}><span className="field"><span>{title}<span className="small muted"> They use the model of the main agent.</span></span></span></Unavailable>;
  }
  const main = status.engine === 'chat' ? status.model.id ?? settings.lastModel : settings.lastModel;
  const choices = helperModels(models, settings, main);
  const chosen = choices.some((m) => m.id === agents.helperModel) ? agents.helperModel : '';
  return (
    <label className="field">
      <span>
        {title}
        <p className="small muted">
          {choices.length > 0
            ? 'The same model gives the best results. A small one of its own answers faster and leaves less room for the main model, which gets slower. Changing this loads the model again.'
            : 'They use the model of the main agent. For another one, download a chat model of up to 3.5 GB. It has to fit on the graphics card next to the main model.'}
        </p>
      </span>
      <Select value={chosen} disabled={choices.length === 0 || !!status.mission} onChange={(e) => onChange({ ...agents, helperModel: e.target.value || undefined })}>
        <option value="">Same as the main agent (recommended)</option>
        {choices.map((m) => <option key={m.id} value={m.id}>{m.id}, {m.isMeasured ? '' : 'about '}{m.tokensPerSecond} tokens per second</option>)}
      </Select>
    </label>
  );
}
