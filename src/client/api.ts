import type { DriveKind } from '../shared/drives.js';
import type { AnalyticsReport, Section } from '../shared/analytics.js';
import type { ModelStatistics } from '../shared/reliability.js';
import type { Weather } from '../shared/weather.js';
import type { EngineId, FoundMedia, MediaChoice, MediaKind } from '../shared/media.js';
import { newId } from './newId.js';
import type { MemoryInfo, VoiceKind, Access, LoggedAction, MissionEvent, UndoPoint, Attachment, Chat, ChatSummary, LibraryHit, MessagePart, ModelList, PackId, RecycleBin, RunEvent, SetupInfo, Settings, Skill, SkillSource, Status, OtherModel, SuggestedModel } from '../shared/types.js';
import { must } from '../shared/must.js';

const PAGE = newId();
/** Tells the server which pages are open, so that it can stop when the app's own window is closed. */
const pageHeader = () => `${PAGE} ${document.hidden ? 'hidden' : 'visible'} ${matchMedia('(display-mode: standalone)').matches ? 'window' : 'tab'}`;

/** Calls the server. The extra header proves that the call comes from this page and not from another website. */
async function request(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(url, {
    method,
    signal,
    headers: { 'x-harness': '1', 'x-page': pageHeader(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) await fail(response);
  return response;
}

const SILENCE_MS = 40_000;

/** Sent on the window when the server no longer knows this browser. */
export const SIGNED_OUT = 'signed-out';

/** Turns the server's error message into an error that the page can show. */
async function fail(response: Response): Promise<never> {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (response.status === 401 && !response.url.includes('/api/access')) dispatchEvent(new Event(SIGNED_OUT));
  throw new Error(data.error ?? `Request failed (${response.status})`);
}

const json = async <T>(method: string, url: string, body?: unknown): Promise<T> =>
  (await request(method, url, body)).json() as Promise<T>;

/** Reads a streamed answer with one JSON value per line. */
async function readLines(response: Response, onLine: (value: unknown) => void, onData?: () => void): Promise<void> {
  const reader = must(response.body, 'answer').pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    onData?.();
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) if (line) onLine(JSON.parse(line) as unknown);
  }
}

export interface LoginState {
  isSignedIn: boolean;
  needsCode: boolean;
  hasPassword: boolean;
}

export const api = {
  loginState: () => json<LoginState>('GET', '/api/login'),
  signInWithKey: (key: string) => request('POST', '/api/login/key', { key }),
  phoneKey: () => json<{ key?: string }>('POST', '/api/access/phone-key'),
  signIn: (password: string, code: string) => request('POST', '/api/login', { password, code }),
  access: () => json<Access>('GET', '/api/access'),
  setPassword: (password: string, code: string, next: string) => json<Access>('POST', '/api/access/password', { password, code, next }),
  setHosts: (password: string, code: string, hosts: string[]) => json<Access>('POST', '/api/access/hosts', { password, code, hosts }),
  prepareCode: (password: string, code: string) => json<{ secret: string }>('POST', '/api/access/code', { password, code }),
  confirmCode: (code: string) => json<Access>('POST', '/api/access/code/confirm', { code }),
  turnOffAccess: (password: string, code: string) => json<Access>('POST', '/api/access/turn-off', { password, code }),
  signOutEveryone: async () => {
    await request('POST', '/api/access/sign-out-everyone');
    dispatchEvent(new Event(SIGNED_OUT));
  },
  startAgents: (input: { goal: string; folder: string; check: string; id: string; attachments: Attachment[] }) => json<Chat>('POST', '/api/agents', input),
  continueAgents: (id: string, text: string, attachments: Attachment[] = []) => request('POST', `/api/agents/${id}/messages`, { text, attachments }),
  /** Ends when the agents are done, and fails when the connection is lost. The server sends something every 25 seconds, so silence means that too. */
  watchAgents: async (id: string, signal: AbortSignal, onEvent: (event: MissionEvent) => void) => {
    const silence = new AbortController();
    let timer = setTimeout(() => silence.abort(), SILENCE_MS);
    const heard = () => {
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), SILENCE_MS);
    };
    // Back from a locked phone or without a network, the old connection is often dead without saying so.
    const renew = () => silence.abort();
    addEventListener('online', renew);
    addEventListener('offline', renew);
    const stop = () => silence.abort();
    signal.addEventListener('abort', stop, { once: true });
    try {
      await readLines(await request('GET', `/api/agents/${id}/events`, undefined, silence.signal), (event) => onEvent(event as MissionEvent), heard);
    } finally {
      clearTimeout(timer);
      removeEventListener('online', renew);
      removeEventListener('offline', renew);
      signal.removeEventListener('abort', stop);
    }
  },
  undoPoints: (id: string) => json<UndoPoint[]>('GET', `/api/agents/${id}/undo`),
  undo: (id: string, point: string) => request('POST', `/api/agents/${id}/undo`, { point }),
  pushKey: () => json<{ key: string }>('GET', '/api/push/key'),
  addPush: (endpoint: string) => request('POST', '/api/push', { endpoint }),
  removePush: (endpoint: string) => request('DELETE', '/api/push', { endpoint }),
  memory: () => json<MemoryInfo>('GET', '/api/memory'),
  addRule: (text: string) => json<MemoryInfo>('POST', '/api/memory', { text }),
  forget: (id: string) => json<MemoryInfo>('DELETE', `/api/memory/${id}`),
  forgetEverything: () => json<MemoryInfo>('DELETE', '/api/memory'),
  speak: async (text: string, voice: VoiceKind) => (await request('POST', '/api/speak', { text, voice })).arrayBuffer(),
  weather: () => json<Weather>('GET', '/api/weather'),
  weatherPlaces: (name: string) => json<{ place: string; detail: string; lat: number; lon: number }[]>('GET', `/api/weather/places?q=${encodeURIComponent(name)}`),
  news: () => json<{ text: string }>('GET', '/api/news'),
  actionLog: () => json<LoggedAction[]>('GET', '/api/agents/log'),
  pinChat: (id: string, isPinned: boolean) => json<Chat>('PATCH', `/api/chats/${id}`, { isPinned }),
  renameChat: (id: string, title: string) => json<Chat>('PATCH', `/api/chats/${id}`, { title }),
  status: () => json<Status>('GET', '/api/status'),
  setup: () => json<SetupInfo>('GET', '/api/setup'),
  analytics: ({ days, section, model }: { days: number; section: Section | ''; model: string }) =>
    json<AnalyticsReport>('GET', `/api/analytics?${new URLSearchParams({ days: String(days), ...(section ? { section } : {}), ...(model ? { model } : {}) })}`),
  clearAnalytics: () => request('DELETE', '/api/analytics'),
  longCodingPdf: () => request('GET', '/api/analytics/long-coding.pdf'),
  analyticsPdf: ({ days, section, model }: { days: number; section: Section | ''; model: string }) =>
    request('GET', `/api/analytics/report.pdf?${new URLSearchParams({ days: String(days), ...(section ? { section } : {}), ...(model ? { model } : {}) })}`),
  longTest: (id?: string) => request('POST', '/api/models/long-test', id ? { id } : {}),
  modelStatistics: () => json<ModelStatistics[]>('GET', '/api/models/statistics'),
  testModel: (id: string) => request('POST', `/api/models/${encodeURIComponent(id)}/test`),
  stopModelTest: () => request('DELETE', '/api/models/test'),
  recommendedModels: () => json<SuggestedModel[]>('GET', '/api/setup/models'),
  searchModels: (description: string, kind: 'any' | 'chat' | MediaKind = 'chat') => json<{ models: SuggestedModel[]; media?: FoundMedia[]; others?: OtherModel[]; reason?: string; largestGb?: number }>('GET', `/api/models/search?q=${encodeURIComponent(description)}&kind=${kind}`),
  downloadMedia: (repo: string) => request('POST', '/api/models/download-media', { repo }),
  downloadModel: (repo: string, file: string) => request('POST', '/api/models/download', { repo, file }),
  install: (packs: PackId[], model?: Pick<SuggestedModel, 'repo' | 'file'>) => request('POST', '/api/setup', { packs, model }),
  startModel: (id: string) => request('POST', '/api/model/start', { id }),
  switchEngine: (id: EngineId, model?: MediaChoice['id']) => request('POST', '/api/engine', { id, ...(model ? { model } : {}) }),
  openCreationsFolder: () => request('POST', '/api/creations/open-folder'),
  saveCreation: (chatId: string, name: string, save: boolean) =>
    request('POST', `/api/chats/${chatId}/creations/${encodeURIComponent(name)}`, { save }),
  likeCreation: (chatId: string, name: string, isGood: boolean) => request('POST', `/api/chats/${chatId}/creations/${encodeURIComponent(name)}/good`, { isGood }),
  copyWithoutSound: (chatId: string, name: string) =>
    json<MessagePart>('POST', `/api/chats/${chatId}/creations/${encodeURIComponent(name)}/without-sound`),
  driveKinds: () => json<Record<string, DriveKind>>('GET', '/api/drives'),
  allModels: () => json<ModelList>('GET', '/api/models'),
  skills: () => json<SkillSource[]>('GET', '/api/skills'),
  findSkills: (link: string) => json<Skill[]>('POST', '/api/skills/find', { link }),
  addSkills: (link: string) => request('POST', '/api/skills', { link }),
  removeSkills: (id: string) => request('DELETE', `/api/skills/${encodeURIComponent(id)}`),
  desktop: () => json<{ isSaved: boolean }>('GET', '/api/desktop'),
  saveToDesktop: () => request('POST', '/api/desktop'),
  removeFromDesktop: () => request('DELETE', '/api/desktop'),
  setWifi: (isOn: boolean, allowHere = false) => json<Access>('POST', '/api/access/wifi', { isOn, allowHere }),
  shutDown: () => request('POST', '/api/shut-down'),
  openAppWindow: () => request('POST', '/api/app-window'),
  openModelsFolder: () => request('POST', '/api/models/open-folder'),
  /** To the recycle bin of the device, or for good. */
  deleteModel: (id: string, isForGood = false) => json<{ isDone: boolean; reason?: string }>('DELETE', `/api/models/${encodeURIComponent(id)}${isForGood ? '?forever=yes' : ''}`),
  addModelsFolder: (folder: string) => request('POST', '/api/models/folders', { folder }),
  removeModelsFolder: (folder: string) => request('DELETE', '/api/models/folders', { folder }),
  /** To a drive, or into any folder. */
  moveModel: (id: string, place: string) => json<{ folder: string }>('POST', `/api/models/${encodeURIComponent(id)}/move`, { place }),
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
  explainPrompt: (id: string, asked: string) => json<{ text: string }>('POST', `/api/prompts/${id}/explain`, { asked }),
  answerPrompt: (id: string, values: string[]) => request('POST', `/api/prompts/${id}`, { values }),
  /** Opens the folder dialog of the computer. From another device, the user types the folder instead. */
  pickFolder: async (): Promise<{ folder: string | null }> => {
    const { folder, mustType } = await json<{ folder: string | null; mustType?: true }>('POST', '/api/pick-folder');
    if (!mustType) return { folder };
    const typed = window.prompt('Which folder on the computer that runs the app?')?.trim();
    return { folder: typed === undefined || typed === '' ? null : typed };
  },
  library: (query: string) => json<LibraryHit[]>('GET', `/api/library?q=${encodeURIComponent(query)}`),

  /** For agents that do not exist yet. They get this ID when they start. */
  uploadForAgents: (id: string, file: File) => api.upload(id, file, 'agents'),
  async upload(id: string, file: File, section: 'chats' | 'agents' = 'chats'): Promise<Attachment> {
    const response = await fetch(`/api/${section}/${id}/files?name=${encodeURIComponent(file.name)}`, {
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
    await readLines(response, (event) => onEvent(event as RunEvent));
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
