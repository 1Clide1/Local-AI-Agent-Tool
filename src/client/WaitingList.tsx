import { ENGINE_LABELS } from '../shared/media.js';
import type { Waiting } from './queue.js';

interface Props {
  waiting: Waiting[];
  isPaused: boolean;
  /** Id of the chat on screen. */
  openChat?: string;
  onOpen: (chatId: string) => void;
  onRemove: (id: string) => void;
  onResume: () => void;
}

/** The messages that are sent when the model is free, above the message box. */
export function WaitingList({ waiting, isPaused, openChat, onOpen, onRemove, onResume }: Props) {
  return (
    <section className="waiting" aria-label="Waiting messages">
      <header className="small muted">
        <span>{isPaused ? 'Paused' : 'Up next'} · {waiting.length} {waiting.length === 1 ? 'message' : 'messages'}</span>
        {isPaused && <button className="small outline" onClick={onResume}>Continue</button>}
      </header>
      <ol>
        {waiting.map((m) => (
          <li key={m.id}>
            <span className="what" title={m.text}>{m.engine !== 'chat' && <b>{ENGINE_LABELS[m.engine]}: </b>}{m.text}</span>
            {m.chatId === openChat ? <span className="small muted">This chat</span> : <button className="small" onClick={() => onOpen(m.chatId)}>Other chat</button>}
            <button className="small" aria-label={`Remove "${m.text.slice(0, 40)}" from the queue`} title="Remove" onClick={() => onRemove(m.id)}>✕</button>
          </li>
        ))}
      </ol>
    </section>
  );
}
