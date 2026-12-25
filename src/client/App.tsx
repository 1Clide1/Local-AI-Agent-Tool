import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MEDIA_NAMES, type EngineId } from '../shared/media.js';
import { applyEvent } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, ChatSummary, MessagePart, RunEvent, Settings, Status, UserPrompt } from '../shared/types.js';
import { api } from './api.js';
import { setEffects } from './effects.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { BrowserLinks } from './browserLinks.js';
import { Composer } from './Composer.js';
import { DesktopOffer } from './DesktopOffer.js';
import { EngineSwitch } from './EngineSwitch.js';
import { Files } from './Files.js';
import { LOADING_WORDS, Loader, WORKING_WORDS } from './Loader.js';
import { Message } from './Message.js';
import { ModelPicker } from './ModelPicker.js';
import { Prompt } from './Prompt.js';
import { Sidebar, type View } from './Sidebar.js';
import { Splash } from './Splash.js';
import { applyTheme } from './theme.js';
import { withTransition } from './transition.js';
import { endedEarly, type Waiting } from './queue.js';
import { useAttention } from './useAttention.js';
import { useQueue } from './useQueue.js';
import { WaitingList } from './WaitingList.js';
import { Welcome } from './Welcome.js';

const LibraryPage = lazy(() => import('./Pages.js').then((m) => ({ default: m.LibraryPage })));
const SettingsPage = lazy(() => import('./Pages.js').then((m) => ({ default: m.SettingsPage })));

const RecycleBinPage = lazy(() => import('./RecycleBinPage.js').then((m) => ({ default: m.RecycleBinPage })));

const POLL_MS = 2_000;
const HIDDEN_POLL_MS = 50_000;
const CHARS_PER_TOKEN = 4;
/** Failed status checks in a row before the app counts as turned off. */
const OFF_AFTER = 2;

const STATE_LABEL = { ready: 'Ready', starting: 'Loading', stopped: '', error: '' };

/** Time to read the first answer before the question about the desktop covers it. */
const READING_MS = 6_000;

/** The whole window: sidebar, top bar, and a chat or another page. Holds what all of them share, such as the open chat. */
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
  /** The question about the desktop comes after the first answer, when the user knows what the app does. */
  const [canOffer, setCanOffer] = useState(false);
  /** How often the user asked to see the intro again. */
  const [introReplays, setIntroReplays] = useState(0);
  const [showFiles, setShowFiles] = useState(true);
  /** Changes when the recycle bin is emptied, which reloads its page. */
  const [binVersion, setBinVersion] = useState(0);
  const [filesVersion, setFilesVersion] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  /** The chat being created, so that quick repeated actions share one. */
  const creating = useRef<Promise<Chat>>(undefined);
  const openChat = useRef<string>(undefined);
  useEffect(() => {
    openChat.current = chat?.id;
  }, [chat]);

  const report = useCallback((e: Error) => setError(e.message), []);
  const refreshChats = useCallback(() => api.chats().then(setChats, report), [report]);

  useEffect(() => {
    void refreshChats();
    let failures = 0;
    let lastPoll = 0;
    const poll = () => {
      // A hidden page only shows now and then that it is still open.
      if (document.hidden && Date.now() - lastPoll < HIDDEN_POLL_MS) return;
      lastPoll = Date.now();
      api.status().then(
        (next) => {
          failures = 0;
          setStatus(next);
        },
        () => {
          setStatus(undefined);
          // The app was turned off. Loading the page again shows the start page, which the service worker keeps.
          if (++failures >= OFF_AFTER && 'serviceWorker' in navigator && navigator.serviceWorker.controller) location.reload();
        },
      );
    };
    const pollNow = () => {
      lastPoll = 0;
      poll();
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', pollNow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', pollNow);
    };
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

  /** Shows a copy of the video without sound below it. */
  const copyWithoutSound = async (id: string, name: string) => {
    try {
      const copy = await api.copyWithoutSound(id, name);
      const add = (p: MessagePart) => (p.type === 'media' && p.name === name ? [p, copy] : [p]);
      update(id, (c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, parts: m.parts.flatMap(add) })) }));
    } catch (e) {
      report(e as Error);
    }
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
      if (!chat) {
        setNextFolder(folder);
        return;
      }
      setChat(await api.moveChat(chat.id, folder));
      setFilesVersion((v) => v + 1);
    } catch (e) {
      report(e as Error);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.removeChat(id);
      queue.removeChat(id);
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
    if (!text || !status || !(busyChat || status.model.state === 'ready' || status.model.state === 'starting')) return;
    const files = attachments;
    // Emptied at once, so that pressing Enter twice does not send it twice.
    setDraft('');
    setAttachments([]);
    setError('');
    const target = await ensureChat().catch(report);
    if (!target) {
      setDraft(text);
      return;
    }
    queue.add({ chatId: target.id, text, files, engine: status.engine });
    if (!chat) void refreshChats();
  };

  /** Sends a message whose turn has come, and shows the answer while it is written. */
  const answerNext = async (message: Waiting) => {
    const { chatId: id, text, files } = message;
    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const question: ChatMessage = {
      role: 'user',
      parts: [{ type: 'text', text }],
      ...(files.length ? { attachments: files } : {}),
    };
    setError('');
    setBusyChat(id);
    if (openChat.current === id) pinned.current = true;
    setLive(reply);
    update(id, (c) => ({ ...c, messages: [...c.messages, question] }));

    let isListed = false;
    const onEvent = (event: RunEvent) => {
      // By now the server has named a new chat after its first message.
      if (!isListed) void refreshChats();
      isListed = true;
      if (event.type === 'prompt') setPrompts((list) => [...list, event.prompt]);
      if (event.type === 'prompt_closed') setPrompts((list) => list.filter((p) => p.id !== event.id));
      if (event.type === 'progress') setProgress({ text: event.text, share: event.share });
      if (event.type === 'usage') update(id, (c) => ({ ...c, contextUsed: event.contextUsed }));
      if (event.type === 'tool_result') setFilesVersion((v) => v + 1);
      // An estimate until the model reports the exact number after each step.
      if (event.type === 'text' || event.type === 'thinking') update(id, (c) => ({ ...c, contextUsed: (c.contextUsed ?? 0) + event.text.length / CHARS_PER_TOKEN }));
      applyEvent(reply, event);
      setLive(structuredClone(reply));
    };
    try {
      await api.send(id, text, files, onEvent);
      if (endedEarly(reply)) queue.pause();
    } catch (e) {
      report(e as Error);
      queue.pause(reply.parts.length === 0 ? message : undefined);
    } finally {
      const saved = await api.chat(id).catch(() => undefined);
      if (saved) update(id, () => saved);
      // The model may have switched engines, and the next message has to know.
      await api.status().then(setStatus, () => undefined);
      setPrompts([]);
      setProgress(undefined);
      setLive(undefined);
      setBusyChat(undefined);
      setTimeout(() => setCanOffer(true), READING_MS);
      await refreshChats();
    }
  };

  const model = status?.model;
  const running = model?.state === 'ready' || model?.state === 'starting';
  const prompt = prompts[0];
  useAttention(!!prompt, !!busyChat);
  const folder = chat?.folder ?? nextFolder;
  const startModel = (id: string) => {
    api.startModel(id).then(() => api.status()).then(setStatus, report);
  };
  const isLight = !!status && isLowSpec(status.settings);
  const isModelWorking = !!busyChat || status?.model.state === 'starting';
  useEffect(() => setEffects(isLight, isModelWorking), [isLight, isModelWorking]);
  const media = status && status.engine !== 'chat' ? status.engine : undefined;
  const theme = status?.settings.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  const switchEngine = (id: EngineId) => {
    setError('');
    return api.switchEngine(id).then(() => api.status()).then(setStatus, report);
  };
  const queue = useQueue({ status, isBusy: !!busyChat, onSend: (message) => void answerNext(message), onSwitch: switchEngine });
  const notes: Record<string, string> = Object.fromEntries(queue.waiting.map((m) => [m.chatId, 'Waiting ·']));
  if (busyChat) notes[busyChat] = prompt ? 'Asks you ·' : 'Working ·';
  const changeSettings = useCallback((change: Partial<Settings>) => {
    api.saveSettings(change).then((settings) => setStatus((s) => s && { ...s, settings }), report);
  }, [report]);

  const browserLinks = useMemo(
    () => ({
      choice: status?.settings.browserLinks ?? 'off',
      choose: (choice: 'on' | 'off') => changeSettings({ browserLinks: choice }),
    }),
    [status?.settings.browserLinks, changeSettings],
  );

  return (
    <BrowserLinks value={browserLinks}>
    <Splash key={introReplays} isReplay={introReplays > 0} isSetUp={status && status.chatInstalled && status.models.length > 0} />
    {canOffer && status && !status.settings.desktopAsked && !busyChat && !draft && <DesktopOffer onAnswered={changeSettings} onError={report} />}
    <div className="shell">
      <Sidebar
        status={status}
        chats={chats.map((c) => (c.title === 'New chat' ? { ...c, title: queue.waiting.find((m) => m.chatId === c.id)?.text ?? c.title } : c))}
        view={view}
        openChat={chat?.id}
        contextUsed={chat?.contextUsed ?? 0}
        notes={notes}
        onView={(next) => withTransition(() => setView(next))}
        onNewChat={newChat}
        onOpenChat={(id) => void open(id)}
        onRemoveChat={(id) => void remove(id)}
        onBinEmptied={() => setBinVersion((v) => v + 1)}
        onError={report}
      />

      <main className={view === 'chat' && status?.settings.terminalStyle ? 'main terminal' : 'main'}>
        <header className="top">
          <div className="model">
            <span className={`dot ${model?.state ?? 'error'}`} />
            {media && running ? (
              <span>{model.id ?? MEDIA_NAMES[media]}</span>
            ) : status && running ? (
              <select
                aria-label="Model"
                value={model.id}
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
          <span className="small muted">{running && STATE_LABEL[model.state]}</span>
          {running && model.isShortOfMemory && (
            <span className="small low-ram" title="Other programs used much of the RAM when the model started. For full speed, close some of them, such as browser tabs, then stop and start the model.">
              Slower: little free RAM
            </span>
          )}
          {running && (
            <button className="small outline" onClick={() => void api.stopModel().catch(report)}>Stop model</button>
          )}
          {status && <EngineSwitch status={status} disabled={!!busyChat} onPick={switchEngine} />}
          <span className="grow" />
          {view === 'chat' && status && (
            <button
              className="small outline style"
              title="Terminal style"
              aria-label="Terminal style"
              aria-pressed={status.settings.terminalStyle}
              onClick={() => changeSettings({ terminalStyle: !status.settings.terminalStyle })}
            >
              &gt;_
            </button>
          )}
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
          {view === 'settings' && status && <SettingsPage status={status} onPlayIntro={() => setIntroReplays((n) => n + 1)} onError={report} />}
        </Suspense>
        {view === 'chat' && !chat?.messages.length && (
          <Welcome
            status={status}
            media={media}
            onPickModel={startModel}
            onPickEngine={switchEngine}
            onSetFps={(animationFps) => changeSettings({ animationFps })}
            onError={report}
          />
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
                <Message key={i} message={m} chatId={chat.id} onSave={(name, save) => saveCreation(chat.id, name, save)} onMute={(name) => copyWithoutSound(chat.id, name)} />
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
        {view === 'chat' && queue.waiting.length > 0 && (!!busyChat || queue.isPaused || model?.state !== 'ready') && (
          <div className="composer queue">
            <WaitingList
              waiting={queue.waiting}
              isPaused={queue.isPaused}
              openChat={chat?.id}
              onOpen={(id) => void open(id)}
              onRemove={queue.remove}
              onResume={queue.resume}
            />
          </div>
        )}
        {view === 'chat' && (
          <Composer
            status={status}
            media={media}
            draft={draft}
            attachments={attachments}
            isAnswering={!!chat && busyChat === chat.id}
            isBusy={!!busyChat}
            onDraft={setDraft}
            onAttachments={setAttachments}
            onUpload={(files) => void upload(files)}
            onSend={(text) => void send(text)}
            onStop={() => chat && void api.stop(chat.id).catch(report)}
            onMediaSettings={(settings) => changeSettings({ media: settings })}
            onBackToChat={() => switchEngine('chat')}
            onError={report}
          />
        )}
      </main>
      {view === 'chat' && chat && showFiles && <Files key={chat.id + chat.folder} chatId={chat.id} version={filesVersion} />}
    </div>
    </BrowserLinks>
  );
}
