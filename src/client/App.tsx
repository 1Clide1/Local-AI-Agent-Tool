import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { applyEvent } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, ChatSummary, RunEvent, Status, UserPrompt } from '../shared/types.js';
import { api } from './api.js';
import { Files } from './Files.js';
import { Message } from './Message.js';
import { LibraryPage, SettingsPage } from './Pages.js';

type View = 'chat' | 'library' | 'settings';

const STATE_LABEL = { ready: 'Ready', starting: 'Loading model', stopped: 'Stopped', error: 'Not running' };

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <div className="meter">
      <div>
        <span>{label}</span>
        <span>{text}</span>
      </div>
      <progress value={value} max={max} aria-label={label} />
    </div>
  );
}

export function App() {
  const [status, setStatus] = useState<Status>();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chat, setChat] = useState<Chat>();
  const [view, setView] = useState<View>('chat');
  /** Folder picked before the first message of a new chat. */
  const [nextFolder, setNextFolder] = useState<string>();
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busyChat, setBusyChat] = useState<string>();
  const [prompt, setPrompt] = useState<UserPrompt>();
  const [error, setError] = useState('');
  const [showFiles, setShowFiles] = useState(true);
  const [dropping, setDropping] = useState(false);
  const [filesVersion, setFilesVersion] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const picker = useRef<HTMLInputElement>(null);

  const report = useCallback((e: Error) => setError(e.message), []);
  const refreshChats = useCallback(() => api.chats().then(setChats, report), [report]);

  useEffect(() => {
    void refreshChats();
    const poll = () => {
      api.status().then(setStatus, () => setStatus(undefined));
    };
    poll();
    const timer = setInterval(poll, 2000);
    return () => clearInterval(timer);
  }, [refreshChats]);

  useEffect(() => {
    if (pinned.current) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [chat, prompt]);

  /** Applies a change only if that chat is still the one on screen. */
  const update = (id: string, change: (c: Chat) => Chat) => setChat((c) => (c?.id === id ? change(c) : c));

  const open = async (id: string) => {
    try {
      setChat(await api.chat(id));
      setView('chat');
      setAttachments([]);
      setError('');
      pinned.current = true;
    } catch (e) {
      report(e as Error);
    }
  };

  const newChat = () => {
    setChat(undefined);
    setNextFolder(undefined);
    setAttachments([]);
    setError('');
    setView('chat');
  };

  /** Chats are created on first use, so opening the app leaves no empty ones behind. */
  const ensureChat = async (): Promise<Chat> => {
    if (chat) return chat;
    const created = await api.createChat(nextFolder);
    setChat(created);
    return created;
  };

  const changeFolder = async () => {
    try {
      const { folder } = await api.pickFolder();
      if (!folder) return;
      if (!chat) return setNextFolder(folder);
      setChat(await api.moveChat(chat.id, folder));
      setFilesVersion((v) => v + 1);
    } catch (e) {
      report(e as Error);
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this chat? This cannot be undone.')) return;
    try {
      await api.removeChat(id);
      if (chat?.id === id) newChat();
      await refreshChats();
    } catch (e) {
      report(e as Error);
    }
  };

  const upload = async (files: File[]) => {
    const target = await ensureChat().catch(report);
    if (!target) return;
    for (const file of files) {
      try {
        const saved = await api.upload(target.id, file);
        setAttachments((list) => [...list.filter((a) => a.path !== saved.path), saved]);
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || busyChat || status?.model.state !== 'ready') return;
    const target = await ensureChat().catch(report);
    if (!target) return;
    const { id } = target;
    const files = attachments;
    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const question: ChatMessage = {
      role: 'user',
      parts: [{ type: 'text', text }],
      ...(files.length ? { attachments: files } : {}),
    };
    setDraft('');
    setAttachments([]);
    setError('');
    setBusyChat(id);
    pinned.current = true;
    update(id, (c) => ({ ...c, messages: [...c.messages, question, structuredClone(reply)] }));

    const onEvent = (event: RunEvent) => {
      if (event.type === 'prompt') return setPrompt(event.prompt);
      if (event.type === 'prompt_closed') return setPrompt(undefined);
      if (event.type === 'usage') return update(id, (c) => ({ ...c, contextUsed: event.contextUsed }));
      if (event.type === 'tool_result') setFilesVersion((v) => v + 1);
      applyEvent(reply, event);
      update(id, (c) => ({ ...c, messages: [...c.messages.slice(0, -1), structuredClone(reply)] }));
    };
    try {
      await api.send(id, text, files, onEvent);
    } catch (e) {
      report(e as Error);
    } finally {
      setPrompt(undefined);
      setBusyChat(undefined);
      await refreshChats();
      // The saved copy is authoritative, including when the user switched chats meanwhile.
      const saved = await api.chat(id).catch(() => undefined);
      if (saved) update(id, () => saved);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropping(false);
    void upload([...e.dataTransfer.files]);
  };

  const model = status?.model;
  const running = model?.state === 'ready' || model?.state === 'starting';
  const folder = chat?.folder ?? nextFolder;
  const contextSize = status?.settings.contextTokens ?? 1;
  const contextPercent = Math.round(((chat?.contextUsed ?? 0) / contextSize) * 100);

  return (
    <div className="shell">
      <nav className="side">
        <button onClick={newChat}>New chat</button>
        <button className={view === 'library' ? 'on' : ''} onClick={() => setView('library')}>Saved pages</button>
        <button className={view === 'settings' ? 'on' : ''} onClick={() => setView('settings')}>Settings</button>
        <h2>Recents</h2>
        <div className="recents">
          {chats.map((c) => (
            <div key={c.id} className={view === 'chat' && chat?.id === c.id ? 'row on' : 'row'}>
              <button title={c.title} onClick={() => void open(c.id)}>{c.title}</button>
              <button className="remove" aria-label={`Delete ${c.title}`} onClick={() => void remove(c.id)}>✕</button>
            </div>
          ))}
        </div>
        {status && (
          <div className="meters">
            {status.gpu && (
              <Meter
                label="GPU memory"
                value={status.gpu.usedMb}
                max={status.gpu.totalMb}
                text={`${(status.gpu.usedMb / 1024).toFixed(1)} / ${(status.gpu.totalMb / 1024).toFixed(0)} GB`}
              />
            )}
            <Meter
              label="Memory"
              value={status.ram.usedGb}
              max={status.ram.totalGb}
              text={`${status.ram.usedGb.toFixed(1)} / ${status.ram.totalGb.toFixed(0)} GB`}
            />
          </div>
        )}
      </nav>

      <main className="main">
        <header className="top">
          <div className="model">
            <span className={`dot ${model?.state ?? 'error'}`} />
            {model ? model.name : 'Harness is not running'}
          </div>
          <span className="small muted">{model && STATE_LABEL[model.state]}</span>
          {model && (
            <button className="small outline" onClick={() => (running ? api.stopModel() : api.startModel()).catch(report)}>
              {running ? 'Stop model' : 'Start model'}
            </button>
          )}
          <span className="grow" />
          {view === 'chat' && (
            <button
              className="small outline folder"
              title="Choose the folder the model works in"
              disabled={!!chat && busyChat === chat.id}
              onClick={() => void changeFolder()}
            >
              {folder && !folder.endsWith('\\.harness\\workspace') ? folder : 'Choose folder'}
            </button>
          )}
          {view === 'chat' && chat && (
            <button className="small outline" aria-pressed={showFiles} onClick={() => setShowFiles(!showFiles)}>Files</button>
          )}
        </header>

        {view === 'library' && <LibraryPage onError={report} />}
        {view === 'settings' && status && <SettingsPage status={status} onError={report} />}
        {view === 'chat' && !chat?.messages.length && (
          <div className="log">
            <div className="welcome">
              <h1>Welcome</h1>
              <p className="muted">Ask a question, attach files, or choose a folder to work in.</p>
            </div>
          </div>
        )}
        {view === 'chat' && chat && chat.messages.length > 0 && (
          <div
            className="log"
            ref={log}
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
            }}
          >
            <div>
              {chat.messages.map((m, i) => (
                <Message key={i} message={m} />
              ))}
              {busyChat === chat.id && !prompt && <p className="notice" role="status">Working…</p>}
              {busyChat === chat.id && prompt && (
                <div className="prompt" role="alertdialog" aria-label={prompt.title}>
                  <h3>{prompt.title}</h3>
                  <pre>{prompt.body}</pre>
                  <div className="choices">
                    {prompt.options.map((o) => (
                      <button
                        key={o.value}
                        className="outline"
                        onClick={() => void api.answerPrompt(prompt.id, o.value).catch(report)}
                      >
                        {o.label} {o.detail && <span className="small muted">{o.detail}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {(error || model?.state === 'error') && (
          <p className="composer error" role="alert">{error || model?.detail}</p>
        )}
        {view === 'chat' && (
          <div className="composer">
            <div
              className={dropping ? 'box drop' : 'box'}
              onDragOver={(e) => {
                e.preventDefault();
                setDropping(true);
              }}
              onDragLeave={() => setDropping(false)}
              onDrop={onDrop}
            >
              {attachments.length > 0 && (
                <div className="chips">
                  {attachments.map((a) => (
                    <span className="chip" key={a.path}>
                      {a.name}
                      <button
                        aria-label={`Remove ${a.name}`}
                        onClick={() => setAttachments(attachments.filter((x) => x !== a))}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <textarea
                aria-label="Message"
                placeholder="Ask anything, or drop files here"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
              />
              <div className="bar">
                <input
                  ref={picker}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    void upload([...(e.target.files ?? [])]);
                    e.target.value = '';
                  }}
                />
                <button className="small" onClick={() => picker.current?.click()}>Attach files</button>
                <span className="grow" style={{ flex: 1 }} />
                <span className="small muted">{contextPercent}% of context used</span>
                {chat && busyChat === chat.id ? (
                  <button className="outline" onClick={() => void api.stop(chat.id).catch(report)}>Stop</button>
                ) : (
                  <button
                    className="primary"
                    disabled={!draft.trim() || !!busyChat || model?.state !== 'ready'}
                    onClick={() => void send()}
                  >
                    Send
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
      {view === 'chat' && chat && showFiles && <Files key={chat.id + chat.folder} chatId={chat.id} version={filesVersion} />}
    </div>
  );
}
