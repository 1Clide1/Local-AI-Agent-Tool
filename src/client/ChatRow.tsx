import { memo, useState } from 'react';
import { shortTime } from '../shared/chatGroups.js';
import type { ChatSummary } from '../shared/types.js';
import { englishLocale } from '../shared/understanding.js';
import { api } from './api.js';
import { CopyButton } from './CopyButton.js';
import { Icon } from './ui/Icon.js';
import { Button, Input } from './ui/index.js';

/** What can be done with a chat in the list. The object stays the same, so that the rows are not drawn again for it. */
export interface ChatActions {
  open: (id: string) => void;
  pin: (id: string, isPinned: boolean) => void;
  rename: (id: string, title: string) => void;
  remove: (id: string) => void;
  fail: (e: Error) => void;
}

interface Props {
  chat: ChatSummary;
  isOn: boolean;
  /** What the model does in it right now. */
  note?: string;
  /** Changes at midnight, because the times of yesterday also show the day. */
  today: string;
  actions: ChatActions;
}

/** What the user wrote first in a chat or goal. The list only knows the title, which is cut. */
async function firstPrompt(id: string): Promise<string> {
  const { messages } = await api.chat(id);
  const text = messages.find(({ role }) => role === 'user')?.parts.map((p) => (p.type === 'text' ? p.text : '')).join('') ?? '';
  if (!text) throw new Error('There is no prompt in it yet.');
  return text;
}

const isSame = (a: Props, b: Props): boolean =>
  a.isOn === b.isOn && a.note === b.note && a.today === b.today && a.actions === b.actions &&
  a.chat.id === b.chat.id && a.chat.title === b.chat.title && a.chat.updatedAt === b.chat.updatedAt && a.chat.isPinned === b.chat.isPinned;

/**
 * One chat in the list. The status comes every two seconds, and with hundreds of chats most of the work of the page was to draw them all
 * again. So a row only changes with its chat, and its buttons only exist while the mouse or the keyboard is there.
 */
export const ChatRow = memo(function ChatRow({ chat: c, isOn, note, actions }: Props) {
  const [isRenaming, setRenaming] = useState(false);
  const [isNear, setNear] = useState(false);
  return (
    <div className={isOn ? 'row on' : 'row'} onMouseEnter={() => setNear(true)} onMouseLeave={() => setNear(false)} onFocus={() => setNear(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setNear(false); }}>
      {isRenaming ? (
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
            setRenaming(false);
            if (title && title !== c.title) actions.rename(c.id, title);
          }}
        />
      ) : (
        <Button title={c.title} onClick={() => actions.open(c.id)} onDoubleClick={() => setRenaming(true)}>
          {note && <span className="small note">{note} </span>}
          <span className="name">{c.title}</span>
          <time className="small muted" dateTime={new Date(c.updatedAt).toISOString()}>{shortTime(c.updatedAt, new Date(), englishLocale(navigator.language))}</time>
        </Button>
      )}
      {(isNear || isOn) && (
        <span className="row-buttons">
          <Button className="remove" aria-label={`${c.isPinned ? 'Unpin' : 'Pin'} ${c.title}`} title={c.isPinned ? 'Unpin' : 'Pin to the top'} onClick={() => actions.pin(c.id, !c.isPinned)}><Icon name="pin" /></Button>
          <CopyButton className="remove" label="Copy the prompt" text={() => firstPrompt(c.id)} onError={actions.fail} />
          <Button className="remove" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => setRenaming(true)}><Icon name="edit" /></Button>
          <Button className="remove" aria-label={`Move ${c.title} to the recycle bin`} title="Move to the recycle bin" onClick={() => actions.remove(c.id)}><Icon name="trash" /></Button>
        </span>
      )}
    </div>
  );
}, isSame);
