import type { ReactNode } from 'react';
import type { AgentSettings } from '../shared/agents.js';
import type { Settings, Status } from '../shared/types.js';
import { AgentsSetup, AgentsWelcome } from './AgentsWelcome.js';
import { MissionView } from './MissionView.js';

interface Props {
  status: Status;
  /** The mission on screen. Without one, the page asks for a new goal. */
  openId?: string;
  onOpen: (id: string) => void;
  onChanged: () => void;
  onUsage: (tokens: number) => void;
  onSettings: (agents: AgentSettings) => void;
  onSkills: (skills: Settings['skills']) => void;
  onOpenSettings: () => void;
  onSpoken: () => void;
  onAppSettings: (change: Partial<Settings>) => void;
  onError: (e: Error) => void;
  /** Offers to go on with what was interrupted. */
  interrupted?: ReactNode;
}

/** Agents mode: a main agent with sub-agents that works on a goal. */
export function AgentsPage({ status, openId, onOpen, onChanged, onUsage, onSettings, onSkills, onOpenSettings, onSpoken, onAppSettings, onError, interrupted }: Props) {
  if (openId) {
    return <MissionView key={`${openId} ${status.mission === openId}`} id={openId} isModelReady={status.model.state === 'ready' && status.engine === 'chat'} isModelBusy={!!status.mission} onChanged={onChanged} onUsage={onUsage} status={status} onSpoken={onSpoken} onSkills={onSkills} onError={onError} />;
  }
  return (
    <div className="log" key={String(status.settings.agents.isSetUp)}>
      {status.settings.agents.isSetUp && interrupted}
      {status.settings.agents.isSetUp ? <AgentsWelcome status={status} onStarted={onOpen} onOpenSettings={onOpenSettings} onSpoken={onSpoken} onSettings={onAppSettings} onAgents={onSettings} onSkills={onSkills} onError={onError} /> : <AgentsSetup status={status} onSave={onSettings} onOpenSettings={onOpenSettings} />}
    </div>
  );
}
