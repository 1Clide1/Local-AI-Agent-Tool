import type { ChatMessage, MessagePart, RunEvent } from './types.js';

/** Folds a streamed event into the message being built. Shared, so saved and live chats look the same. */
export function applyEvent(message: ChatMessage, event: RunEvent): void {
  const last = message.parts.at(-1);
  switch (event.type) {
    case 'text':
    case 'thinking':
      if (last?.type === event.type) last.text += event.text;
      else message.parts.push({ type: event.type, text: event.text });
      break;
    case 'tool':
      message.parts.push({ type: 'tool', call: { ...event.call } });
      break;
    case 'tool_result':
      for (const part of message.parts) {
        if (part.type === 'tool' && part.call.id === event.id) {
          part.call.result = event.result;
          part.call.isError = event.isError;
        }
      }
      break;
    case 'helper': {
      const known = message.parts.find((part) => part.type === 'helper' && part.helper.id === event.helper.id);
      if (known?.type === 'helper') known.helper = { ...event.helper };
      else message.parts.push({ type: 'helper', helper: { ...event.helper } });
      break;
    }
    case 'media':
      message.parts.push({ ...event });
      break;
    case 'notice':
      message.parts.push({ type: 'notice', text: event.text, ...(event.details ? { details: event.details } : {}) });
      break;
    case 'error':
      message.parts.push({ type: 'notice', text: event.message, isError: true });
      break;
  }
}

/** Changes whenever something visible of a part changes while an answer is written. */
function stateOf(part: MessagePart): string {
  switch (part.type) {
    case 'text':
    case 'thinking':
      return String(part.text.length);
    case 'tool':
      return part.call.result === undefined ? 'running' : 'done';
    case 'helper':
      return `${part.helper.state} ${part.helper.steps} ${part.helper.activity ?? ''}`;
    default:
      return '';
  }
}

/**
 * A copy of the answer for the page. Parts that did not change since the copy before keep being the same objects, so the page does
 * not draw them again. In hours of work, that is nearly everything.
 */
export function snapshot(message: ChatMessage, before?: ChatMessage): ChatMessage {
  const parts = message.parts.map((part, i) => {
    const old = before?.parts[i];
    return old?.type === part.type && stateOf(old) === stateOf(part) ? old : structuredClone(part);
  });
  return { ...message, parts };
}
