/** Types shared by the server and the browser client. */

export interface Settings {
  /** Tokens of context the model server is started with. */
  contextTokens: number;
  /** Let the model reason before it answers. Slower, better on hard tasks. */
  thinking: boolean;
}

export type ModelState = 'stopped' | 'starting' | 'ready' | 'error';

export interface Status {
  model: { state: ModelState; name: string; detail?: string };
  settings: Settings;
  ram: { usedGb: number; totalGb: number };
  gpu?: { name: string; usedMb: number; totalMb: number; utilization: number };
}

export interface Attachment {
  name: string;
  /** Path the model can read. PDFs and Word files are converted to text. */
  path: string;
  size: number;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
  result?: string;
  isError?: boolean;
}

export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: ToolCall }
  | { type: 'notice'; text: string };

export interface ChatMessage {
  role: 'user' | 'assistant';
  parts: MessagePart[];
  attachments?: Attachment[];
}

export interface ChatSummary {
  id: string;
  title: string;
  folder: string;
  updatedAt: number;
}

export interface Chat extends ChatSummary {
  /** Agent SDK session, used to resume the conversation. */
  sessionId?: string;
  contextUsed?: number;
  messages: ChatMessage[];
}

export interface PromptOption {
  value: string;
  label: string;
  detail?: string;
}

/** A question the user must answer before a run can continue. */
export interface UserPrompt {
  id: string;
  title: string;
  body: string;
  options: PromptOption[];
}

export type RunEvent =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: ToolCall }
  | { type: 'tool_result'; id: string; result: string; isError: boolean }
  | { type: 'prompt'; prompt: UserPrompt }
  | { type: 'prompt_closed'; id: string }
  | { type: 'notice'; text: string }
  | { type: 'usage'; contextUsed: number }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
}

export interface LibraryHit {
  id: string;
  title: string;
  url: string;
  file: string;
  snippet: string;
  hits: number;
}
