import type { EngineId } from '../shared/media.js';
import type { Attachment, Chat, ChatSummary, FileEntry, LibraryHit, MessagePart, ModelList, PackId, RecycleBin, RunEvent, SetupInfo, Settings, Skill, SkillSource, Status, SuggestedModel } from '../shared/types.js';
import { must } from '../shared/must.js';

const PAGE = crypto.randomUUID();
/** Tells the server which pages are open, so that it can stop when the app's own window is closed. */
const pageHeader = () => `${PAGE} ${document.hidden ? 'hidden' : 'visible'} ${matchMedia('(display-mode: standalone)').matches ? 'window' : 'tab'}`;

/** Calls the server. The extra header proves that the call comes from this page and not from another website. */
async function request(method: string, url: string, body?: unknown): Promise<Response> {
  const response = await fetch(url, {
    method,
    headers: { 'x-harness': '1', 'x-page': pageHeader(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) await fail(response);
  return response;
}

/** Turns the server's error message into an error that the page can show. */
async function fail(response: Response): Promise<never> {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(data.error ?? `Request failed (${response.status})`);
}

const json = async <T>(method: string, url: string, body?: unknown): Promise<T> =>
  (await request(method, url, body)).json() as Promise<T>;

export const api = {
  status: () => json<Status>('GET', '/api/status'),
  setup: () => json<SetupInfo>('GET', '/api/setup'),
  recommendedModels: () => json<SuggestedModel[]>('GET', '/api/setup/models'),
  searchModels: (description: string) => json<SuggestedModel[]>('GET', `/api/models/search?q=${encodeURIComponent(description)}`),
  downloadModel: (repo: string, file: string) => request('POST', '/api/models/download', { repo, file }),
  install: (packs: PackId[], model?: Pick<SuggestedModel, 'repo' | 'file'>) => request('POST', '/api/setup', { packs, model }),
  startModel: (id: string) => request('POST', '/api/model/start', { id }),
  switchEngine: (id: EngineId) => request('POST', '/api/engine', { id }),
  openCreationsFolder: () => request('POST', '/api/creations/open-folder'),
  saveCreation: (chatId: string, name: string, save: boolean) =>
    request('POST', `/api/chats/${chatId}/creations/${encodeURIComponent(name)}`, { save }),
  copyWithoutSound: (chatId: string, name: string) =>
    json<MessagePart>('POST', `/api/chats/${chatId}/creations/${encodeURIComponent(name)}/without-sound`),
  allModels: () => json<ModelList>('GET', '/api/models'),
  skills: () => json<SkillSource[]>('GET', '/api/skills'),
  findSkills: (link: string) => json<Skill[]>('POST', '/api/skills/find', { link }),
  addSkills: (link: string) => request('POST', '/api/skills', { link }),
  removeSkills: (id: string) => request('DELETE', `/api/skills/${encodeURIComponent(id)}`),
  desktop: () => json<{ isSaved: boolean }>('GET', '/api/desktop'),
  saveToDesktop: () => request('POST', '/api/desktop'),
  removeFromDesktop: () => request('DELETE', '/api/desktop'),
  shutDown: () => request('POST', '/api/shut-down'),
  openModelsFolder: () => request('POST', '/api/models/open-folder'),
  deleteModel: (id: string) => request('DELETE', `/api/models/${encodeURIComponent(id)}`),
  moveModel: (id: string, root: string) => request('POST', `/api/models/${encodeURIComponent(id)}/move`, { root }),
  cancelDownload: () => request('POST', '/api/models/cancel-download'),
  stopModel: () => request('POST', '/api/model/stop'),
  saveSettings: (settings: Partial<Settings>) => json<Settings>('PUT', '/api/settings', settings),
  chats: () => json<ChatSummary[]>('GET', '/api/chats'),
  chat: (id: string) => json<Chat>('GET', `/api/chats/${id}`),
  createChat: (folder?: string) => json<Chat>('POST', '/api/chats', { folder }),
  moveChat: (id: string, folder: string) => json<Chat>('PATCH', `/api/chats/${id}`, { folder }),
  removeChat: (id: string) => request('DELETE', `/api/chats/${id}`),
  recycleBin: () => json<RecycleBin>('GET', '/api/recycle-bin'),
  emptyRecycleBin: () => request('DELETE', '/api/recycle-bin'),
  restoreChat: (id: string) => request('POST', `/api/recycle-bin/${id}/restore`),
  removeRecycled: (id: string) => request('DELETE', `/api/recycle-bin/${id}`),
  stop: (id: string) => request('POST', `/api/chats/${id}/stop`),
  answerPrompt: (id: string, values: string[]) => request('POST', `/api/prompts/${id}`, { values }),
  pickFolder: () => json<{ folder: string | null }>('POST', '/api/pick-folder'),
  tree: (id: string, path: string) =>
    json<FileEntry[]>('GET', `/api/chats/${id}/tree?path=${encodeURIComponent(path)}`),
  preview: (id: string, path: string) =>
    json<{ text: string }>('GET', `/api/chats/${id}/preview?path=${encodeURIComponent(path)}`),
  library: (query: string) => json<LibraryHit[]>('GET', `/api/library?q=${encodeURIComponent(query)}`),

  async upload(id: string, file: File): Promise<Attachment> {
    const response = await fetch(`/api/chats/${id}/files?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'x-harness': '1', 'content-type': 'application/octet-stream' },
      body: file,
    });
    if (!response.ok) await fail(response);
    return response.json() as Promise<Attachment>;
  },

  async transcribe(wav: ArrayBuffer): Promise<{ text: string }> {
    const response = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'x-harness': '1', 'content-type': 'audio/wav' },
      body: wav,
    });
    if (!response.ok) await fail(response);
    return response.json() as Promise<{ text: string }>;
  },

  async send(id: string, text: string, attachments: Attachment[], onEvent: (event: RunEvent) => void): Promise<void> {
    const response = await request('POST', `/api/chats/${id}/messages`, { text, attachments });
    const reader = must(response.body, 'answer').pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) onEvent(JSON.parse(line) as RunEvent);
    }
  },
};

/** Lets the app stop itself when its own window is closed. */
export function reportClosing(): void {
  addEventListener('pagehide', (event) => {
    if (event.persisted) return; // kept in memory, and may come back
    void fetch('/api/page-closed', {
      method: 'POST',
      keepalive: true, // finishes after the page is gone
      headers: { 'x-harness': '1', 'x-page': pageHeader() },
    }).catch(() => undefined);
  });
}
