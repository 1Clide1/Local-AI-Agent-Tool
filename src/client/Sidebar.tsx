import { useState } from 'react';
import type { ChatSummary, Status } from '../shared/types.js';
import { ContextMeter } from './ContextMeter.js';
import { DownloadProgress } from './DownloadProgress.js';
import { RecycleBinButton } from './RecycleBinButton.js';

export type View = 'chat' | 'agents' | 'library' | 'settings' | 'recycle';

interface Props {
  status?: Status;
  chats: ChatSummary[];
  view: View;
  /** Id of the chat on screen. */
  openChat?: string;
  /** Tokens that the chat on screen takes. */
  contextUsed: number;
  /** What the model does in a chat, shown next to its title. */
  notes: Record<string, string>;
  onView: (view: View) => void;
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onRemoveChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onBinEmptied: () => void;
  /** Only on the computer that runs the app. A phone is already where this leads. */
  onPhone?: () => void;
  onError: (e: Error) => void;
}

const inGb = (used: number, total: number) => `${used.toFixed(1)} / ${total.toFixed(0)} GB`;

/** One bar, such as for graphics memory. */
function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <div className="meter">
      <div>
        <span>{label}</span>
        <span>{text}</span>
      </div>
      <progress value={value} max={max} aria-label={label} />
    </div>
  );
}

/** Pages, recent chats, downloads, and what the context and the computer are doing. */
export function Sidebar({ status, chats, view, openChat, contextUsed, notes, onView, onNewChat, onOpenChat, onRemoveChat, onRenameChat, onBinEmptied, onPhone, onError }: Props) {
  const isAgents = view === 'agents';
  const [renaming, setRenaming] = useState<string>();
  const contextTokens = status?.engine === 'chat' ? status.model.contextTokens : undefined;
  return (
    <nav className="side">
      <div className="brand">
        <img src="icon.svg" alt="" width="40" height="40" />
        Local AI Agent
      </div>
      <button onClick={onNewChat}>{isAgents ? 'New goal' : 'New chat'}</button>
      <button className={view === 'library' ? 'on' : ''} onClick={() => onView('library')}>Saved pages</button>
      <RecycleBinButton isOpen={view === 'recycle'} onOpen={() => onView('recycle')} onEmptied={onBinEmptied} onError={onError} />
      <button className={view === 'settings' ? 'on' : ''} onClick={() => onView('settings')}>Settings</button>
      {onPhone && <button onClick={onPhone}>Use on your phone</button>}
      <h2>{isAgents ? 'Agent history' : 'Recents'}</h2>
      <div className="recents">
        {chats.map((c) => (
          <div key={c.id} className={(view === 'chat' || isAgents) && openChat === c.id ? 'row on' : 'row'}>
            {renaming === c.id ? (
              <input
                autoFocus
                aria-label="New name"
                defaultValue={c.title}
                maxLength={80}
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.currentTarget.value = c.title;
                  if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const title = e.currentTarget.value.trim();
                  setRenaming(undefined);
                  if (title && title !== c.title) onRenameChat(c.id, title);
                }}
              />
            ) : (
              <button title={c.title} onClick={() => onOpenChat(c.id)} onDoubleClick={() => setRenaming(c.id)}>
                {notes[c.id] && <span className="small note">{notes[c.id]} </span>}
                {c.title}
              </button>
            )}
            <button className="remove" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => setRenaming(c.id)}>✎</button>
            <button className="remove" aria-label={`Move ${c.title} to the recycle bin`} title="Move to the recycle bin" onClick={() => onRemoveChat(c.id)}>✕</button>
          </div>
        ))}
      </div>
      {status?.download && <DownloadProgress download={status.download} onError={onError} />}
      {status && (
        <div className="meters">
          {contextTokens && <ContextMeter used={contextUsed} size={contextTokens} />}
          {status.gpu && (
            <Meter
              label="GPU memory"
              value={status.gpu.usedMb}
              max={status.gpu.totalMb}
              text={inGb(status.gpu.usedMb / 1024, status.gpu.totalMb / 1024)}
            />
          )}
          <Meter label="Processor" value={status.cpu.utilization} max={100} text={`${status.cpu.utilization}%`} />
          <Meter label="Memory" value={status.ram.usedGb} max={status.ram.totalGb} text={inGb(status.ram.usedGb, status.ram.totalGb)} />
        </div>
      )}
    </nav>
  );
}
