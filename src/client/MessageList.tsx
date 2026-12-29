import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../shared/types.js';
import { Message } from './Message.js';
import { Button } from './ui/index.js';

/** So many are drawn when a chat opens, and with every look further back. All of a long chat at once take seconds on a weak computer. */
const AT_ONCE = 40;
/** Starts before the user reaches the first message that is there. */
const AHEAD = '800px';

const KEEPS_PLACE = CSS.supports('overflow-anchor', 'auto');

interface Props {
  messages: ChatMessage[];
  chatId: string;
  onSave: (name: string, save: boolean) => void;
  onMute: (name: string) => Promise<void>;
}

/** The messages of a chat, the newest first of all. Older ones appear while scrolling up. Give it the chat as its key. */
export const MessageList = memo(function MessageList({ messages, chatId, onSave, onMute }: Props) {
  const [first, setFirst] = useState(() => Math.max(0, messages.length - AT_ONCE));
  const more = useRef<HTMLDivElement>(null);
  /** Height of the content before older messages came in above. */
  const before = useRef<number>(undefined);
  const from = Math.min(first, Math.max(0, messages.length - 1));
  const showMore = () => {
    before.current = more.current?.closest('.log')?.scrollHeight;
    setFirst((n) => Math.max(0, n - AT_ONCE));
  };
  // What the user reads stays where it is. Most browsers do that by themselves, and a second correction would jump.
  useLayoutEffect(() => {
    const log = document.querySelector('.log');
    if (log && before.current !== undefined && !KEEPS_PLACE) log.scrollTop += log.scrollHeight - before.current;
    before.current = undefined;
  }, [first]);
  useEffect(() => {
    const mark = more.current;
    if (!mark) return;
    const watcher = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) showMore(); }, { root: mark.closest('.log'), rootMargin: `${AHEAD} 0px 0px` });
    // The chat first jumps to its end.
    const timer = setTimeout(() => watcher.observe(mark), 300);
    return () => {
      clearTimeout(timer);
      watcher.disconnect();
    };
  }, [first]);
  return (
    <>
      {from > 0 && <div ref={more} className="earlier"><Button variant="link" className="small" onClick={showMore}>Show earlier messages</Button></div>}
      {messages.slice(from).map((m, i) => <Message key={from + i} message={m} chatId={chatId} isDone onSave={onSave} onMute={onMute} />)}
    </>
  );
});
