import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { memo, useMemo } from 'react';
import { EngineNames, FoundPages, SearchElsewhere } from './SearchedWith.js';
import { Creation } from './Creation.js';
import type { ChatMessage, MessagePart, ToolCall } from '../shared/types.js';

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

const Markdown = memo(function Markdown({ text }: { text: string }) {
  // Remote images are dropped: model output could use them to leak data.
  const html = useMemo(
    () => DOMPurify.sanitize(marked.parse(text, { async: false }), { FORBID_TAGS: ['img', 'style', 'form'] }),
    [text],
  );
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
});

const TOOL_LABELS: Record<string, string> = {
  Read: 'Read file',
  Write: 'Write file',
  Edit: 'Edit file',
  Glob: 'Find files',
  Grep: 'Search in files',
  Bash: 'Run command',
  Skill: 'Use skill',
  mcp__harness__web_search: 'Search the web',
  mcp__harness__image_search: 'Search for images',
  mcp__harness__image_save: 'Save image',
  mcp__harness__web_fetch: 'Open web page',
  mcp__harness__web_scrape: 'Scrape website',
  mcp__harness__create_media: 'Make a picture or video',
  mcp__harness__model_suggest: 'Suggest AI models for this computer',
  mcp__harness__model_delete: 'Delete AI model',
  mcp__harness__model_search: 'Search for AI models',
  mcp__harness__model_download: 'Download AI model',
  mcp__harness__chat_search: 'Search earlier chats',
  mcp__harness__change_feature: 'Change feature',
  mcp__harness__library_search: 'Search library',
  mcp__harness__library_read: 'Read from library',
};

/** What a tool works on, such as the file or the command, for its one-line summary. */
function toolTarget(input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  return String(i.file_path ?? i.command ?? i.url ?? i.pattern ?? i.query ?? i.skill ?? i.prompt ?? i.id ?? '');
}

/** A tool call as one line that opens to show its input and result. */
function Tool({ call }: { call: ToolCall }) {
  const search = call.name === 'mcp__harness__web_search' ? (call.input as { query?: string; engines?: unknown; site?: unknown }) : undefined;
  const state = call.result === undefined ? 'running' : call.isError ? 'failed' : 'done';
  const row = (
    <details>
      <summary>
        <b>{TOOL_LABELS[call.name] ?? call.name}</b> {search && <EngineNames search={search} />} {toolTarget(call.input)} ({state})
      </summary>
      <pre>{JSON.stringify(call.input, null, 2)}</pre>
      {call.result !== undefined && <pre className={call.isError ? 'error' : ''}>{call.result}</pre>}
    </details>
  );
  if (!search || !call.result) return row;
  return (
    <>
      {row}
      <FoundPages result={call.result} />
      {search.query && <SearchElsewhere query={search.query} />}
    </>
  );
}

type OnSave = (name: string, save: boolean) => void;
type OnMute = (name: string) => Promise<void>;

/** Shows one part of a message in the way that fits its type. */
function Part({ part, chatId, onSave, onMute }: { part: MessagePart; chatId: string; onSave?: OnSave; onMute?: OnMute }) {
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
      return <Tool call={part.call} />;
    case 'media':
      return <Creation part={part} chatId={chatId} onSave={onSave} onMute={onMute} />;
    case 'notice':
      return (
        <>
          <p className={part.isError ? 'notice error' : 'notice'}>{part.text}</p>
          {part.details && (
            <details>
              <summary>What the model remembers</summary>
              <pre>{part.details}</pre>
            </details>
          )}
        </>
      );
  }
}

/** One message of the chat, from the user or the model. */
export function Message({ message, chatId, onSave, onMute }: { message: ChatMessage; chatId: string; onSave?: OnSave; onMute?: OnMute }) {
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
      {message.parts.map((part, i) => (
        <Part key={i} part={part} chatId={chatId} onSave={onSave} onMute={hasSilentVideo ? undefined : onMute} />
      ))}
    </div>
  );
}
