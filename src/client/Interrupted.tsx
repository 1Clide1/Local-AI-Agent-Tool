import { useState } from 'react';
import type { ChatSummary } from '../shared/types.js';
import { Button } from './ui/index.js';

interface Props {
  /** All chats and goals. The one that was interrupted last is offered. */
  chats: ChatSummary[];
  isAgents: boolean;
  onContinue: (id: string) => void;
}

const KEY = 'not-continued';
/** The same work can be interrupted again later, and is offered again then. */
const markOf = ({ id, updatedAt }: ChatSummary) => `${id} ${updatedAt}`;

/** On the start page: work that the end of the app interrupted, such as after a crash of the computer. */
export function Interrupted({ chats, isAgents, onContinue }: Props) {
  const [refused, setRefused] = useState(() => localStorage.getItem(KEY));
  const last = chats.find((chat) => chat.isInterrupted && (chat.missionState !== undefined) === isAgents);
  if (!last || markOf(last) === refused) return null;
  const refuse = () => {
    localStorage.setItem(KEY, markOf(last));
    setRefused(markOf(last));
  };
  return (
    <section className="interrupted" aria-label="Interrupted work">
      <p><b>{isAgents ? 'Your agents were interrupted' : 'An answer was interrupted'}</b> when the app closed: {last.title}</p>
      <p className="small muted">Everything until then is saved{isAgents ? ', also the files' : ''}.</p>
      <div>
        <Button variant="primary" onClick={() => onContinue(last.id)}>Continue</Button>
        <Button variant="outline" onClick={refuse}>Not now</Button>
      </div>
    </section>
  );
}
