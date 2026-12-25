import type { EngineId } from '../shared/media.js';
import type { Attachment, Chat, ChatSummary, FileEntry, LibraryHit, ModelList, RecycleBin, RunEvent, Settings, Skill, SkillSource, Status } from '../shared/types.js';

async function request(method: string, url: string, body?: unknown): Promise<Response> {
  const response = await fetch(url, {
    method,
    headers: { 'x-harness': '1', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) await fail(response);
  return response;
}

async function fail(response: Response): Promise<never> {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(data.error ?? `Request failed (${response.status})`);
}

const json = async <T>(method: string, url: string, body?: unknown): Promise<T> =>
  (await request(method, url, body)).json() as Promise<T>;

export const api = {
  status: () => json<Status>('GET', '/api/status'),
  startModel: (id: string) => request('POST', '/api/model/start', { id }),
  switchEngine: (id: EngineId) => request('POST', '/api/engine', { id }),
  openCreationsFolder: () => request('POST', '/api/creations/open-folder'),
  saveCreation: (chatId: string, name: string, save: boolean) =>
    request('POST', `/api/chats/${chatId}/creations/${encodeURIComponent(name)}`, { save }),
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
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) onEvent(JSON.parse(line) as RunEvent);
    }
  },
};
