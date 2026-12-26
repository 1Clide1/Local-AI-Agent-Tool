import { memo } from 'react';
import type { Helper } from '../shared/agents.js';
import type { ChatMessage, MessagePart } from '../shared/types.js';
import { Details, Summary } from './ui/index.js';
import { Pre } from './Pre.js';
import { CopyButton } from './CopyButton.js';
import { Creation } from './Creation.js';
import { MarketChart } from './MarketChart.js';
import { Markdown } from './Markdown.js';
import { HelperTree, ToolLine } from './ToolLine.js';

type OnSave = (name: string, save: boolean) => void;
type OnMute = (name: string) => Promise<void>;

/** Shows one part of a message in the way that fits its type. */
const Part = memo(function Part({ part, chatId, isDone, onSave, onMute }: { part: MessagePart; chatId: string; isDone?: boolean; onSave?: OnSave; onMute?: OnMute }) {
  switch (part.type) {
    case 'text':
      return part.isAnswer ? <div className="agent-answer"><Markdown text={part.text} /></div> : <Markdown text={part.text} />;
    case 'said':
      return <div className="msg user"><div className="bubble">{part.text}</div></div>;
    case 'thinking':
      return (
        <Details>
          <Summary>Reasoning</Summary>
          <Pre label="Details">{part.text}</Pre>
        </Details>
      );
    case 'tool':
      return <ToolLine call={part.call} />;
    case 'helper':
      return <HelperTree helpers={[part.helper]} />;
    case 'market':
      return <MarketChart chart={part.chart} />;
    case 'media':
      return <Creation part={part} chatId={chatId} canRate={isDone ?? false} onSave={onSave} onMute={onMute} />;
    case 'notice':
      return (
        <>
          <p className={part.isError ? 'notice error' : 'notice'}>{part.text}</p>
          {part.details && (
            <Details>
              <Summary>Details</Summary>
              <Pre label="Details">{part.details}</Pre>
            </Details>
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
export const Message = memo(function Message({ message, chatId, isDone, onSave, onMute }: { message: ChatMessage; chatId: string; isDone?: boolean; onSave?: OnSave; onMute?: OnMute }) {
  const hasSilentVideo = message.parts.some((p) => p.type === 'media' && p.hasSound === false);
  if (message.role === 'user') {
    const said = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');
    return (
      <div className="msg user">
        {message.attachments && (
          <div className="chips">
            {message.attachments.map((a) => (
              <span className="chip" key={a.path}>{a.name}</span>
            ))}
          </div>
        )}
        <div className="bubble">{said}</div>
        {said && <CopyButton text={said} label="Copy this prompt" className="copy" />}
      </div>
    );
  }
  return (
    <div className="msg">
      {groupHelpers(message.parts).map((part, i) =>
        Array.isArray(part)
          ? <HelperTree key={i} helpers={part} />
          : <Part key={i} part={part} chatId={chatId} isDone={isDone} onSave={onSave} onMute={hasSilentVideo ? undefined : onMute} />)}
    </div>
  );
});
