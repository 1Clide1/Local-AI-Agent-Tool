import type { ChatMessage, RunEvent } from './types.js';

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
