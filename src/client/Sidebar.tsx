import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui/Icon.js';
import { Button, Progress } from './ui/index.js';
import { ChatGroup } from './ChatGroup.js';
import { ChatRow, type ChatActions } from './ChatRow.js';
import { groupChats } from '../shared/chatGroups.js';
import { englishLocale } from '../shared/understanding.js';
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
  onPinChat: (id: string, isPinned: boolean) => void;
  onBinEmptied: () => void;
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
      <Progress value={value} max={max} aria-label={label} />
    </div>
  );
}

/** Pages, recent chats, downloads, and what the context and the computer are doing. */
export function Sidebar({ status, chats, view, openChat, contextUsed, notes, onView, onNewChat, onOpenChat, onRemoveChat, onRenameChat, onPinChat, onBinEmptied, onError }: Props) {
  const isAgents = view === 'agents';
  const locale = englishLocale(navigator.language);
  const now = new Date();
  // The functions of the page are new with every status, but the rows always call the latest ones through this object.
  const latest = useRef({ onOpenChat, onPinChat, onRenameChat, onRemoveChat, onError });
  useEffect(() => { latest.current = { onOpenChat, onPinChat, onRenameChat, onRemoveChat, onError }; });
  const [actions] = useState<ChatActions>(() => ({
    open: (id) => latest.current.onOpenChat(id),
    pin: (id, isPinned) => latest.current.onPinChat(id, isPinned),
    rename: (id, title) => latest.current.onRenameChat(id, title),
    remove: (id) => latest.current.onRemoveChat(id),
    fail: (e) => latest.current.onError(e),
  }));
  const contextTokens = status?.engine === 'chat' ? status.model.contextTokens : undefined;
  return (
    <nav className="side">
      <div className="brand">
        <img src="icon.svg" alt="" width="40" height="40" />
        Local AI Agent
      </div>
      <Button onClick={onNewChat}><Icon name="add" /> {isAgents ? 'New goal' : 'New chat'}</Button>
      <Button className={view === 'library' ? 'on' : ''} onClick={() => onView('library')}><Icon name="saved" /> Saved pages</Button>
      <RecycleBinButton isOpen={view === 'recycle'} onOpen={() => onView('recycle')} onEmptied={onBinEmptied} onError={onError} />
      <Button className={view === 'settings' ? 'on' : ''} onClick={() => onView('settings')}><Icon name="settings" /> Settings</Button>
      <h2>{isAgents ? 'Agent history' : 'Recents'}</h2>
      <div className="recents">
        {groupChats(chats, now, locale).map((group) => (
          <ChatGroup key={`${isAgents} ${group.name}`} section={isAgents ? 'agents' : 'chat'} name={group.name} count={group.chats.length}>
            {group.chats.map((c) => <ChatRow key={c.id} chat={c} isOn={(view === 'chat' || isAgents) && openChat === c.id} note={notes[c.id]} today={now.toDateString()} actions={actions} />)}
          </ChatGroup>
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
