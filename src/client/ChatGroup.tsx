import { useState, type ReactNode } from 'react';
import { startsOpen } from '../shared/chatGroups.js';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';

const KEY = 'chat-groups';

/** What the user opened or closed, by section and name. Damaged values count as nothing. */
function readChoices(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

interface Props {
  /** Chat and Agents remember their groups apart from each other. */
  section: string;
  name: string;
  count: number;
  children: ReactNode;
}

/** Chats of one day or month, which open and close like a folder. */
export function ChatGroup({ section, name, count, children }: Props) {
  const key = `${section} ${name}`;
  const [isOpen, setOpen] = useState(() => readChoices()[key] ?? startsOpen(name));
  const toggle = () => {
    localStorage.setItem(KEY, JSON.stringify({ ...readChoices(), [key]: !isOpen }));
    setOpen(!isOpen);
  };
  return (
    <section aria-label={name}>
      <h3>
        <Button aria-expanded={isOpen} onClick={toggle}>
          <Icon name={isOpen ? 'down' : 'right'} /> {name} <span className="muted">{count}</span>
        </Button>
      </h3>
      {isOpen && children}
    </section>
  );
}
