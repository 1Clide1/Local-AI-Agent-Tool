import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { applyEvent } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, ChatSummary, MessagePart, RunEvent, Status, UserPrompt } from '../shared/types.js';
import { api } from './api.js';
import { ContextMeter } from './ContextMeter.js';
import { DownloadProgress } from './DownloadProgress.js';
import { EngineSwitch } from './EngineSwitch.js';
import { MediaOptions } from './MediaOptions.js';
import { applyTheme } from './theme.js';
import { ENGINE_LABELS, MEDIA_NAMES, MEDIA_WORDS, type EngineId, type MediaSettings } from '../shared/media.js';
import { BrowserLinks } from './browserLinks.js';
import { Files } from './Files.js';
import { LOADING_WORDS, Loader, WORKING_WORDS } from './Loader.js';
import { Greeting } from './Greeting.js';
import { InstallOffer } from './InstallApp.js';
import { MicButton } from './MicButton.js';
import { Message } from './Message.js';
import { Prompt } from './Prompt.js';
import { ModelPicker } from './ModelPicker.js';
import { RecycleBinButton } from './RecycleBinButton.js';
import { withTransition } from './transition.js';
import { Splash } from './Splash.js';
import { useAttention } from './useAttention.js';

const LibraryPage = lazy(() => import('./Pages.js').then((m) => ({ default: m.LibraryPage })));
const SettingsPage = lazy(() => import('./Pages.js').then((m) => ({ default: m.SettingsPage })));

const RecycleBinPage = lazy(() => import('./RecycleBinPage.js').then((m) => ({ default: m.RecycleBinPage })));

type View = 'chat' | 'library' | 'recycle' | 'settings';

const CHARS_PER_TOKEN = 4;
/** Failed status checks in a row before the app counts as turned off. */
const OFF_AFTER = 2;

const STATE_LABEL = { ready: 'Ready', starting: 'Loading', stopped: '', error: '' };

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
  /** The answer being streamed. Kept apart from `chat`, which can be switched or reloaded meanwhile. */
  const [live, setLive] = useState<ChatMessage>();
  /** Several tools can ask at once; they are shown one at a time. */
  const [prompts, setPrompts] = useState<UserPrompt[]>([]);
  /** What the engine is doing while it makes a picture or video. */
  const [progress, setProgress] = useState<{ text: string; share?: number }>();
  const [error, setError] = useState('');
  const [showFiles, setShowFiles] = useState(true);
  const [dropping, setDropping] = useState(false);
  /** Changes when the recycle bin is emptied, which reloads its page. */
  const [binVersion, setBinVersion] = useState(0);
  const [filesVersion, setFilesVersion] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  /** The chat being created, so that quick repeated actions share one. */
  const creating = useRef<Promise<Chat>>(undefined);
  const sending = useRef(false);
  const openChat = useRef<string>(undefined);
  useEffect(() => {
    openChat.current = chat?.id;
  }, [chat]);

  const report = useCallback((e: Error) => setError(e.message), []);
  const refreshChats = useCallback(() => api.chats().then(setChats, report), [report]);

  useEffect(() => {
    void refreshChats();
    let failures = 0;
    const poll = () => {
      if (document.hidden) return;
      api.status().then(
        (next) => {
          failures = 0;
          setStatus(next);
        },
        () => {
          setStatus(undefined);
          // The app was turned off. Loading the page again shows the start page, which the service worker keeps.
          if (++failures >= OFF_AFTER && navigator.serviceWorker?.controller) location.reload();
        },
      );
    };
    poll();
    const timer = setInterval(poll, 2000);
    return () => clearInterval(timer);
  }, [refreshChats]);

  /** Follows the end of the chat, also when a picture finishes loading and makes the chat longer. */
  const followEnd = useCallback((content: HTMLDivElement | null) => {
    if (!content) return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) log.current?.scrollTo({ top: log.current.scrollHeight });
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  /** Applies a change only if that chat is still the one on screen. */
  const update = (id: string, change: (c: Chat) => Chat) => setChat((c) => (c?.id === id ? change(c) : c));

  const saveCreation = (id: string, name: string, save: boolean) => {
    const mark = (p: MessagePart): MessagePart => (p.type === 'media' && p.name === name ? { ...p, saved: save } : p);
    api.saveCreation(id, name, save).then(
      () => update(id, (c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, parts: m.parts.map(mark) })) })),
      report,
    );
  };

  const open = async (id: string) => {
    try {
      const next = await api.chat(id);
      pinned.current = true;
      withTransition(() => {
        setChat(next);
        setView('chat');
        setAttachments([]);
        setError('');
      });
    } catch (e) {
      report(e as Error);
    }
  };

  const newChat = () => {
    withTransition(() => {
      setChat(undefined);
      setNextFolder(undefined);
      setAttachments([]);
      setError('');
      setView('chat');
    });
  };

  /** Chats are created on first use, so opening the app leaves no empty ones behind. */
  const ensureChat = (): Promise<Chat> => {
    if (chat) return Promise.resolve(chat);
    creating.current ??= api
      .createChat(nextFolder)
      .then((created) => {
        setChat(created);
        return created;
      })
      .finally(() => (creating.current = undefined));
    return creating.current;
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
        if (openChat.current !== target.id) return; // the user moved to another chat
        setAttachments((list) => [...list.filter((a) => a.path !== saved.path), saved]);
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
  };

  const send = async (message = draft) => {
    const text = message.trim();
    if (!text || busyChat || sending.current || status?.model.state !== 'ready') return;
    sending.current = true;
    const target = await ensureChat().catch(report);
    if (!target) {
      sending.current = false;
      return;
    }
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
    setLive(reply);
    update(id, (c) => ({ ...c, messages: [...c.messages, question] }));

    const onEvent = (event: RunEvent) => {
      if (event.type === 'prompt') return setPrompts((list) => [...list, event.prompt]);
      if (event.type === 'prompt_closed') return setPrompts((list) => list.filter((p) => p.id !== event.id));
      if (event.type === 'progress') return setProgress({ text: event.text, share: event.share });
      if (event.type === 'usage') return update(id, (c) => ({ ...c, contextUsed: event.contextUsed }));
      if (event.type === 'tool_result') setFilesVersion((v) => v + 1);
      // An estimate until the model reports the exact number after each step.
      if (event.type === 'text' || event.type === 'thinking') update(id, (c) => ({ ...c, contextUsed: (c.contextUsed ?? 0) + event.text.length / CHARS_PER_TOKEN }));
      applyEvent(reply, event);
      setLive(structuredClone(reply));
    };
    try {
      await api.send(id, text, files, onEvent);
    } catch (e) {
      report(e as Error);
    } finally {
      const saved = await api.chat(id).catch(() => undefined);
      if (saved) update(id, () => saved);
      setPrompts([]);
      setProgress(undefined);
      setLive(undefined);
      setBusyChat(undefined);
      sending.current = false;
      await refreshChats();
    }
  };

  const onSpoken = (said: string, sendNow: boolean) => {
    const text = draft.trim() ? `${draft.trimEnd()} ${said}` : said;
    setDraft(text); // stays in the box if it cannot be sent yet
    if (sendNow) void send(text);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };
  /** Pasted screenshots and files become attachments; pasted text is left to the browser. */
  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.files];
    if (files.length === 0) return;
    e.preventDefault();
    void upload(files);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropping(false);
    void upload([...e.dataTransfer.files]);
  };

  const model = status?.model;
  const running = model?.state === 'ready' || model?.state === 'starting';
  const prompt = prompts[0];
  useAttention(!!prompt, !!busyChat);
  const folder = chat?.folder ?? nextFolder;
  const startModel = (id: string) => {
    api.startModel(id).then(() => api.status()).then(setStatus, report);
  };
  const media = status && status.engine !== 'chat' ? status.engine : undefined;
  const theme = status?.settings.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  const switchEngine = (id: EngineId) => {
    setError('');
    api.switchEngine(id).then(() => api.status()).then(setStatus, report);
  };
  const saveMedia = (next: MediaSettings) => {
    api.saveSettings({ media: next }).then((settings) => setStatus((s) => s && { ...s, settings }), report);
  };

  const browserLinks = useMemo(
    () => ({
      choice: status?.settings.browserLinks ?? 'off',
      choose: (choice: 'on' | 'off') => {
        api.saveSettings({ browserLinks: choice }).then((settings) => setStatus((s) => s && { ...s, settings }), report);
      },
    }),
    [status?.settings.browserLinks, report],
  );

  return (
    <BrowserLinks value={browserLinks}>
    <Splash />
    <div className="shell">
      <nav className="side">
        <div className="brand">
          <img src="icon.svg" alt="" width="40" height="40" />
          Local AI Agent
        </div>
        <button onClick={newChat}>New chat</button>
        <button className={view === 'library' ? 'on' : ''} onClick={() => withTransition(() => setView('library'))}>Saved pages</button>
        <RecycleBinButton
          isOpen={view === 'recycle'}
          onOpen={() => withTransition(() => setView('recycle'))}
          onEmptied={() => setBinVersion((v) => v + 1)}
          onError={report}
        />
        <button className={view === 'settings' ? 'on' : ''} onClick={() => withTransition(() => setView('settings'))}>Settings</button>
        <h2>Recents</h2>
        <div className="recents">
          {chats.map((c) => (
            <div key={c.id} className={view === 'chat' && chat?.id === c.id ? 'row on' : 'row'}>
              <button title={c.title} onClick={() => void open(c.id)}>{c.title}</button>
              <button className="remove" aria-label={`Move ${c.title} to the recycle bin`} title="Move to the recycle bin" onClick={() => void remove(c.id)}>✕</button>
            </div>
          ))}
        </div>
        {status?.download && <DownloadProgress download={status.download} onError={report} />}
        {status && (
          <div className="meters">
            {!media && model?.contextTokens && <ContextMeter used={chat?.contextUsed ?? 0} size={model.contextTokens} />}
            {status.gpu && (
              <Meter
                label="GPU memory"
                value={status.gpu.usedMb}
                max={status.gpu.totalMb}
                text={`${(status.gpu.usedMb / 1024).toFixed(1)} / ${(status.gpu.totalMb / 1024).toFixed(0)} GB`}
              />
            )}
            <Meter label="Processor" value={status.cpu.utilization} max={100} text={`${status.cpu.utilization}%`} />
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
            {media && running ? (
              <span>{model?.id ?? MEDIA_NAMES[media]}</span>
            ) : status && running ? (
              <select
                aria-label="Model"
                value={model?.id}
                disabled={!!busyChat}
                onChange={(e) => startModel(e.target.value)}
              >
                {status.models.map((m) => (
                  <option key={m.id}>{m.id}</option>
                ))}
              </select>
            ) : (
              <span>{status ? 'No model running' : 'Local AI Agent is not running'}</span>
            )}
          </div>
          <span className="small muted">{running && model && STATE_LABEL[model.state]}</span>
          {running && (
            <button className="small outline" onClick={() => void api.stopModel().catch(report)}>Stop model</button>
          )}
          {status && <EngineSwitch status={status} disabled={!!busyChat} onPick={switchEngine} />}
          <span className="grow" />
          {view === 'chat' && !media && (
            <button
              className="small outline folder"
              title="Choose the folder the model works in"
              disabled={!!chat && busyChat === chat.id}
              onClick={() => void changeFolder()}
            >
              {folder && folder !== status?.defaultFolder ? folder : 'Choose folder'}
            </button>
          )}
          {view === 'chat' && chat && (
            <button className="small outline" aria-pressed={showFiles} onClick={() => setShowFiles(!showFiles)}>Files</button>
          )}
        </header>

        <Suspense fallback={null}>
          {view === 'library' && <LibraryPage onError={report} />}
          {view === 'recycle' && <RecycleBinPage key={binVersion} onError={report} onRestored={() => void refreshChats()} />}
          {view === 'settings' && status && <SettingsPage status={status} onError={report} />}
        </Suspense>
        {view === 'chat' && !chat?.messages.length && (
          <div className="log">
            <div className="welcome">
              <InstallOffer />
              <Greeting holidays={status?.settings.holidayAnimations ?? false} />
              {status && !running ? (
                <>
                  <p className="muted">Which model do you want to use?</p>
                  <ModelPicker status={status} onPick={startModel} onPickEngine={switchEngine} />
                </>
              ) : model?.state === 'starting' ? (
                <>
                  <Loader large words={LOADING_WORDS} label={`Loading ${model.id}`} detail={model.id} />
                  <p className="muted small">{media ? 'You can already type your description.' : 'Large models take about 40 seconds. You can already type your question.'}</p>
                </>
              ) : (
                <p className="muted">{media ? `Describe the ${MEDIA_WORDS[media]} you want.` : 'Ask a question, attach files, or choose a folder to work in.'}</p>
              )}
            </div>
          </div>
        )}
        {view === 'chat' && chat && chat.messages.length > 0 && (
          <div
            className="log"
            ref={log}
            onScroll={(e) => {
              const el = e.currentTarget;
              const isAtEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
              // Growing content also leaves the end behind. Only moving up means that the user wants to read.
              if (isAtEnd) pinned.current = true;
              else if (el.scrollTop < lastTop.current) pinned.current = false;
              lastTop.current = el.scrollTop;
            }}
          >
            <div ref={followEnd}>
              {chat.messages.map((m, i) => (
                <Message key={i} message={m} chatId={chat.id} onSave={(name, save) => saveCreation(chat.id, name, save)} />
              ))}
              {busyChat === chat.id && live && <Message message={live} chatId={chat.id} />}
              {busyChat === chat.id && !prompt && (
                progress ? <Loader words={[progress.text]} label={progress.text} share={progress.share} /> : <Loader words={WORKING_WORDS} label="Working" />
              )}
              {busyChat === chat.id && prompt && <Prompt key={prompt.id} prompt={prompt} onError={report} />}
            </div>
          </div>
        )}

        {view === 'chat' && model?.state === 'starting' && !busyChat && !!chat?.messages.length && (
          <div className="composer">
            <Loader words={LOADING_WORDS} label={`Loading ${model.id}`} detail={model.id} />
          </div>
        )}
        {view === 'chat' && status && !running && !busyChat && !!chat?.messages.length && (
          <div className="composer">
            <ModelPicker status={status} onPick={startModel} onPickEngine={switchEngine} />
          </div>
        )}
        {(error || model?.state === 'error') && (
          <p className="composer error" role="alert">{error || model?.detail}</p>
        )}
        {view === 'chat' && (
          <div className="composer">
            {media && running && !busyChat && (
              <p className="small muted engine-note">
                Messages make {MEDIA_WORDS[media]}s now. The chat model is off.
                <button className="small outline" onClick={() => switchEngine('chat')}>Switch back to {ENGINE_LABELS.chat.toLowerCase()}</button>
              </p>
            )}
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
                placeholder={media ? `Describe the ${MEDIA_WORDS[media]} you want` : 'Ask anything, or drop files here'}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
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
                {media && status ? (
                  <MediaOptions kind={media} settings={status.settings.media} onChange={saveMedia} />
                ) : (
                  <button className="small" onClick={() => picker.current?.click()}>Attach files</button>
                )}
                {status?.speech && status.settings.voice && (
                  <MicButton onText={onSpoken} onError={report} />
                )}
                <span className="grow" style={{ flex: 1 }} />
                {chat && busyChat === chat.id ? (
                  <button className="outline" onClick={() => void api.stop(chat.id).catch(report)}>Stop</button>
                ) : (
                  <button
                    className="primary"
                    disabled={!draft.trim() || !!busyChat || model?.state !== 'ready'}
                    onClick={() => void send()}
                  >
                    {media ? 'Create' : 'Send'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
      {view === 'chat' && chat && showFiles && <Files key={chat.id + chat.folder} chatId={chat.id} version={filesVersion} />}
    </div>
    </BrowserLinks>
  );
}
