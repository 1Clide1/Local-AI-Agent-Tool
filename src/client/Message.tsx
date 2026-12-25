import { memo } from 'react';
import type { Helper } from '../shared/agents.js';
import type { ChatMessage, MessagePart } from '../shared/types.js';
import { Creation } from './Creation.js';
import { Markdown } from './Markdown.js';
import { HelperTree, ToolLine } from './ToolLine.js';

type OnSave = (name: string, save: boolean) => void;
type OnMute = (name: string) => Promise<void>;

/** Shows one part of a message in the way that fits its type. */
const Part = memo(function Part({ part, chatId, onSave, onMute }: { part: MessagePart; chatId: string; onSave?: OnSave; onMute?: OnMute }) {
  switch (part.type) {
    case 'text':
      return <Markdown text={part.text} />;
    case 'thinking':
      return (
        <details>
          <summary>Reasoning</summary>
          <pre>{part.text}</pre>
        </details>
      );
    case 'tool':
      return <ToolLine call={part.call} />;
    case 'helper':
      return <HelperTree helpers={[part.helper]} />;
    case 'media':
      return <Creation part={part} chatId={chatId} onSave={onSave} onMute={onMute} />;
    case 'notice':
      return (
        <>
          <p className={part.isError ? 'notice error' : 'notice'}>{part.text}</p>
          {part.details && (
            <details>
              <summary>Details</summary>
              <pre>{part.details}</pre>
            </details>
          )}
        </>
      );
  }
});

/** Sub-agents that started together belong into one tree. All other parts stand for themselves. */
export function groupHelpers(parts: MessagePart[]): (MessagePart | Helper[])[] {
  const groups: (MessagePart | Helper[])[] = [];
  for (const part of parts) {
    const last = groups.at(-1);
    if (part.type !== 'helper') groups.push(part);
    else if (Array.isArray(last)) last.push(part.helper);
    else groups.push([part.helper]);
  }
  return groups;
}

/** One message of the chat, from the user or the model. Only drawn again if it changed, because long chats hold hundreds. */
export const Message = memo(function Message({ message, chatId, onSave, onMute }: { message: ChatMessage; chatId: string; onSave?: OnSave; onMute?: OnMute }) {
  const hasSilentVideo = message.parts.some((p) => p.type === 'media' && p.hasSound === false);
  if (message.role === 'user') {
    return (
      <div className="msg user">
        {message.attachments && (
          <div className="chips">
            {message.attachments.map((a) => (
              <span className="chip" key={a.path}>{a.name}</span>
            ))}
          </div>
        )}
        <div className="bubble">{message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')}</div>
      </div>
    );
  }
  return (
    <div className="msg">
      {groupHelpers(message.parts).map((part, i) =>
        Array.isArray(part)
          ? <HelperTree key={i} helpers={part} />
          : <Part key={i} part={part} chatId={chatId} onSave={onSave} onMute={hasSilentVideo ? undefined : onMute} />)}
    </div>
  );
});
