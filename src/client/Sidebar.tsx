import { useState } from 'react';
import { Icon } from './ui/Icon.js';
import { Button, Input, Progress } from './ui/index.js';
import { api } from './api.js';
import { ChatGroup } from './ChatGroup.js';
import { CopyButton } from './CopyButton.js';
import { groupChats, shortTime } from '../shared/chatGroups.js';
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

/** What the user wrote first in a chat or goal. The list only knows the title, which is cut. */
async function firstPrompt(id: string): Promise<string> {
  const { messages } = await api.chat(id);
  const text = messages.find(({ role }) => role === 'user')?.parts.map((p) => (p.type === 'text' ? p.text : '')).join('') ?? '';
  if (!text) throw new Error('There is no prompt in it yet.');
  return text;
}

/** Pages, recent chats, downloads, and what the context and the computer are doing. */
export function Sidebar({ status, chats, view, openChat, contextUsed, notes, onView, onNewChat, onOpenChat, onRemoveChat, onRenameChat, onPinChat, onBinEmptied, onError }: Props) {
  const isAgents = view === 'agents';
  const locale = englishLocale(navigator.language);
  const [renaming, setRenaming] = useState<string>();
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
        {groupChats(chats, new Date(), locale).map((group) => (
          <ChatGroup key={`${isAgents} ${group.name}`} section={isAgents ? 'agents' : 'chat'} name={group.name} count={group.chats.length}>
            {group.chats.map((c) => (
              <div key={c.id} className={(view === 'chat' || isAgents) && openChat === c.id ? 'row on' : 'row'}>
                {renaming === c.id ? (
                  <Input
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
                  <Button title={c.title} onClick={() => onOpenChat(c.id)} onDoubleClick={() => setRenaming(c.id)}>
                    {notes[c.id] && <span className="small note">{notes[c.id]} </span>}
                    <span className="name">{c.title}</span>
                    <time className="small muted" dateTime={new Date(c.updatedAt).toISOString()}>{shortTime(c.updatedAt, new Date(), locale)}</time>
                  </Button>
                )}
                <span className="row-buttons">
                  <Button className="remove" aria-label={`${c.isPinned ? 'Unpin' : 'Pin'} ${c.title}`} title={c.isPinned ? 'Unpin' : 'Pin to the top'} onClick={() => onPinChat(c.id, !c.isPinned)}><Icon name="pin" /></Button>
                  <CopyButton className="remove" label="Copy the prompt" text={() => firstPrompt(c.id)} onError={onError} />
                  <Button className="remove" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => setRenaming(c.id)}><Icon name="edit" /></Button>
                  <Button className="remove" aria-label={`Move ${c.title} to the recycle bin`} title="Move to the recycle bin" onClick={() => onRemoveChat(c.id)}><Icon name="trash" /></Button>
                </span>
              </div>
            ))}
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
