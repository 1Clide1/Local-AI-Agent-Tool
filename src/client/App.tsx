import { flushSync } from 'react-dom';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canRunAgent, type MissionState } from '../shared/agents.js';
import { Abilities } from './abilities.js';
import { packOf } from './voicePack.js';
import { asksBack } from '../shared/explainCommand.js';
import { voiceWish } from '../shared/voiceWish.js';
import { VoicePicker, VoiceWishes } from './VoicePicker.js';
import { MEDIA_NAMES, MEDIA_WORDS, type EngineId } from '../shared/media.js';
import { applyEvent, snapshot } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, ChatSummary, MessagePart, RunEvent, Settings, Status, UserPrompt } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';
import { api } from './api.js';
import { drawMs, effects, setEffects } from './effects.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { isRamFull } from '../shared/load.js';
import { BrowserLinks } from './browserLinks.js';
import { Composer } from './Composer.js';
import { DesktopOffer } from './DesktopOffer.js';
import { AppWindowHint } from './AppWindowHint.js';
import { VoiceNotice } from './VoiceNotice.js';
import { PhoneOffer } from './PhoneOffer.js';
import { ModelMenu } from './ModelMenu.js';
import { agentGroups, chatEntry, chatGroups, mediaOf, modelOfAgents } from './agentModels.js';
import { SilentHint } from './SilentHint.js';
import { playShutter } from './notifications.js';
import { ModeScene, modeAloud, type Mode } from './ModeScene.js';
import { TurnLine } from './TurnLine.js';
import { SpeedChip } from './SpeedChip.js';
import { WhatsNew } from './WhatsNew.js';
import { deviceName, isOnThisComputer } from './device.js';
import { SectionSwitch, type Section } from './SectionSwitch.js';
import type { SettingsSection } from './SettingsPage.js';
import { VoiceOffer } from './VoiceOffer.js';
import { chooseVoice, speakAnswer, speakAside, speakSample, stopSpeaking, unlockVoice } from './voicePlayer.js';
import { LOADING_WORDS, Loader, WORKING_WORDS } from './Loader.js';
import { Message } from './Message.js';
import { ModelPicker } from './ModelPicker.js';
import { savePlace, takePlace, type Place } from './place.js';
import { Prompt } from './Prompt.js';
import { Sidebar, type View, type SidebarCalls } from './Sidebar.js';
import { Splash } from './Splash.js';
import { CursorTrail } from './CursorTrail.js';
import { applyDesign, applyScheme, applyTerminal, applyTheme } from './theme.js';
import { Arrive } from './Arrive.js';
import { loadAhead } from './loadAhead.js';
import { glideIn } from './sectionMotion.js';
import { withTransition } from './transition.js';
import type { Waiting } from './queue.js';
import { endedEarly, isUnfinished } from '../shared/goOn.js';
import { Interrupted } from './Interrupted.js';
import { LastUpdated } from './LastUpdated.js';
import { MessageList } from './MessageList.js';
import { useStable } from './useStable.js';
import { readDraft, setDraft, useHasDraft } from './draft.js';
import { hideKeys } from '../shared/keys.js';
import { useAttention } from './useAttention.js';
import { questionAloud } from '../shared/warning.js';
import { canSend } from './canSend.js';
import { useQueue } from './useQueue.js';
import { WaitingList } from './WaitingList.js';
import { Welcome } from './Welcome.js';

const PhoneDialog = lazy(() => import('./PhoneLink.js').then((m) => ({ default: m.PhoneDialog })));
const LibraryPage = loadAhead(() => import('./Pages.js').then((m) => m.LibraryPage));
const AgentsPage = loadAhead(() => import('./AgentsPage.js').then((m) => m.AgentsPage));
const SettingsPage = loadAhead(() => import('./SettingsPage.js').then((m) => m.SettingsPage));

const RecycleBinPage = loadAhead(() => import('./RecycleBinPage.js').then((m) => m.RecycleBinPage));

const POLL_MS = 2_000;
const HIDDEN_POLL_MS = 50_000;
/** Weak computers and phones are asked half as often. */
const LIGHT_POLL_MS = 4_000;
const CHARS_PER_TOKEN = 4;
const WATCH_MS = 1_500;
/** Failed status checks in a row before the app counts as turned off. */
const OFF_AFTER = 2;

const MISSION_NOTES: Record<MissionState, string> = { waiting: 'Waiting', working: 'Paused', paused: 'Paused', 'needs-you': 'Needs you', done: 'Done' };
const STATE_LABEL = { ready: 'Ready', starting: 'Loading', stopped: '', error: '' };

/** Time to read the first answer before the question about the desktop covers it. */
const READING_MS = 6_000;

/** The whole window: sidebar, top bar, and a chat or another page. Holds what all of them share, such as the open chat. */
export function App() {
  const [status, setStatus] = useState<Status>();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chat, setChat] = useState<Chat>();
  const [before] = useState(takePlace);
  const [view, setView] = useState<View>(before?.view ?? 'chat');
  /** On phones, the sidebar slides in over the page. */
  const [isMenuOpen, setMenuOpen] = useState(false);
  /** The mission on the Agents page. */
  const [missionId, setMissionId] = useState(before?.missionId);
  const [missionUsage, setMissionUsage] = useState(0);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [isPickingVoice, setPickingVoice] = useState(false);
  const [asked, setAsked] = useState<{ id: string; text: string }>();
  /** The user spoke for the first time, so the app offers spoken answers. */
  const [hasSpoken, setSpoken] = useState(false);
  /** Folder picked before the first message of a new chat. */
  const [nextFolder, setNextFolder] = useState<string>();
  const hasDraft = useHasDraft();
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
  /** Changes when the recycle bin is emptied, which reloads its page. */
  const [binVersion, setBinVersion] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  /** Everything below the top bar, which moves when the section changes. */
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  /** The chat being created, so that quick repeated actions share one. */
  const creating = useRef<Promise<Chat>>(undefined);
  const openChat = useRef<string>(undefined);
  const place = useRef<Place>({ view: 'chat' });
  useEffect(() => {
    openChat.current = chat?.id;
    place.current = { view, missionId, chatId: chat?.id };
  }, [chat, view, missionId]);

  const report = useCallback((e: Error) => setError(e.message), []);
  const refreshChats = useCallback(() => api.chats().then(setChats, report), [report]);
  useEffect(() => {
    if (before?.chatId) api.chat(before.chatId).then(setChat, () => undefined);
  }, [before]);

  /** The first look on a phone, or in a second window, goes to what is happening right now. */
  const isFirstLook = useRef(before === undefined);
  const lastWork = useRef<string>(undefined);
  useEffect(() => {
    void refreshChats();
    let failures = 0;
    let lastPoll = 0;
    const poll = () => {
      // A hidden page only shows now and then that it is still open.
      const gap = document.hidden ? HIDDEN_POLL_MS : effects.isLight ? LIGHT_POLL_MS : 0;
      if (Date.now() - lastPoll < gap - POLL_MS / 2) return;
      lastPoll = Date.now();
      api.status().then(
        (next) => {
          failures = 0;
          setStatus(next);
          // Goals and chats can also start on another device.
          const work = `${next.mission} ${next.waitingGoals} ${next.answering}`;
          if (lastWork.current !== undefined && lastWork.current !== work) void refreshChats();
          lastWork.current = work;
          if (!isFirstLook.current) return;
          isFirstLook.current = false;
          if (next.mission) {
            setMissionId(next.mission);
            setView('agents');
          } else if (next.answering) api.chat(next.answering).then(setChat, () => undefined);
        },
        () => {
          setStatus(undefined);
          // The app was turned off. Loading the page again shows the start page, which the service worker keeps.
          if (++failures < OFF_AFTER || !('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return;
          savePlace(place.current);
          location.reload();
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
  const update = useCallback((id: string, change: (c: Chat) => Chat) => setChat((c) => (c?.id === id ? change(c) : c)), []);

  // These two stay the same between renders. Otherwise every message of the chat would be drawn again for every new word.
  const openId = chat?.id;
  const saveCreation = useCallback((name: string, save: boolean) => {
    if (!openId) return;
    const id = openId;
    const mark = (p: MessagePart): MessagePart => (p.type === 'media' && p.name === name ? { ...p, saved: save } : p);
    api.saveCreation(id, name, save).then(
      () => update(id, (c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, parts: m.parts.map(mark) })) })),
      report,
    );
  }, [openId, update, report]);

  /** Shows a copy of the video without sound below it. */
  const copyWithoutSound = useCallback(async (name: string) => {
    if (!openId) return;
    const id = openId;
    try {
      const copy = await api.copyWithoutSound(id, name);
      const add = (p: MessagePart) => (p.type === 'media' && p.name === name ? [p, copy] : [p]);
      update(id, (c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, parts: m.parts.flatMap(add) })) }));
    } catch (e) {
      report(e as Error);
    }
  }, [openId, update, report]);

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
    } catch (e) {
      report(e as Error);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.removeChat(id);
      queue.removeChat(id);
      if (missionId === id) setMissionId(undefined);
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

  const changeSettings = useCallback((change: Partial<Settings>) => {
    api.saveSettings(change).then((settings) => setStatus((s) => s && { ...s, settings }), report);
  }, [report]);

  /** Messages about the voice of the app are done here, so that they work in every section, also while something runs, and without a model. */
  const takeVoiceWish = (text: string): boolean => {
    const wish = status && voiceWish(text);
    if (!wish) return false;
    unlockVoice();
    stopSpeaking();
    const { speaker } = status.settings;
    const next = wish.kind === 'use' ? { isOn: true, voice: wish.voice } : wish.kind === 'pick' ? undefined : { isOn: wish.kind === 'on', voice: speaker.voice };
    if (next) {
      changeSettings({ speaker: { ...speaker, ...next, isAsked: true } });
      if (next.isOn && next.voice !== 'sam' && !status.speaker) api.install([packOf(speaker.model)]).catch(report);
      else if (next.isOn) speakSample(next.voice, report);
    }
    setPickingVoice(true);
    return true;
  };

  const send = async (message = readDraft(), isSpoken = false) => {
    // A question about the open question is answered there, and it stays open.
    if (prompt && busyChat === chat?.id && prompt.options.length > 0 && !prompt.takesText && asksBack(message)) {
      setAsked({ id: prompt.id, text: message });
      setDraft('');
      return;
    }
    if (attachments.length === 0 && takeVoiceWish(message)) {
      setDraft('');
      return;
    }
    const text = message.trim();
    if (!text || !status || !canSend(status, !!busyChat)) return;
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
    if (isSpoken) setSpoken(true);
    queue.add({ chatId: target.id, text, files, isSpoken });
    if (!chat) void refreshChats();
  };

  /** The answer that was stopped goes on where it ended. */
  const goOn = (chatId: string) => {
    setError('');
    queue.add({ chatId, text: 'Continue', files: [] });
  };

  /** Who listens instead of reading also has to hear that the chat makes something else now. */
  const tellMode = (mode: Mode) => {
    if (mode === 'image') playShutter();
    if (!hasSpoken || !status?.settings.speaker.isOn) return;
    chooseVoice(status.settings.speaker.voice);
    speakAside(modeAloud(mode), report);
  };

  /** Sends a message whose turn has come, and shows the answer while it is written. */
  const answerNext = async (message: Waiting) => {
    const { chatId: id, text, files, isSpoken } = message;
    const speaker = status?.settings.speaker;
    const isReadAloud = isSpoken === true && speaker?.isOn === true;
    /** Everything the model has said in this answer so far. */
    let said = '';
    stopSpeaking();
    if (speaker) chooseVoice(speaker.voice);
    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const question: ChatMessage = {
      role: 'user',
      // The app keeps keys out of the chat, so they should not appear here for a moment either.
      parts: [{ type: 'text', text: hideKeys(text).text }],
      ...(files.length ? { attachments: files } : {}),
    };
    setError('');
    setBusyChat(id);
    if (openChat.current === id) pinned.current = true;
    setLive(reply);
    update(id, (c) => ({ ...c, messages: [...c.messages, question] }));

    /** Words arrive faster than anyone can read, so the page is drawn a few times per second. */
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown: ChatMessage | undefined;
    let newChars = 0;
    const showSoon = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        shown = snapshot(reply, shown);
        setLive(shown);
        const chars = newChars;
        newChars = 0;
        // An estimate until the model reports the exact number after each step.
        if (chars > 0) update(id, (c) => ({ ...c, contextUsed: (c.contextUsed ?? 0) + chars / CHARS_PER_TOKEN }));
      }, drawMs());
    };
    let isListed = false;
    const onEvent = (event: RunEvent) => {
      // By now the server has named a new chat after its first message.
      if (!isListed) void refreshChats();
      isListed = true;
      if (event.type === 'prompt') setPrompts((list) => [...list, event.prompt]);
      if (event.type === 'prompt_closed') setPrompts((list) => list.filter((p) => p.id !== event.id));
      if (event.type === 'progress') setProgress({ text: event.text, share: event.share });
      if (event.type === 'voice') {
        chooseVoice(event.voice);
        void api.status().then(setStatus, () => undefined);
      }
      if (event.type === 'usage') update(id, (c) => ({ ...c, contextUsed: event.contextUsed }));
      if (event.type === 'text' || event.type === 'thinking') newChars += event.text.length;
      applyEvent(reply, event);
      showSoon();
      if (isReadAloud && event.type === 'text') {
        said += event.text;
        speakAnswer(said, false, report);
      }
      if (isReadAloud && event.type === 'answer') said += `\n${event.text}`;
      if (isReadAloud && event.type === 'media') speakAside(`Your ${MEDIA_WORDS[event.kind]} is ready. Is this what you wanted?`, report);
      if (isReadAloud && event.type === 'tool' && said && !/\s$/.test(said)) said += '\n';
    };
    try {
      await api.send(id, text, files, onEvent);
      if (isReadAloud) speakAnswer(said, true, report);
      if (endedEarly(reply)) queue.pause();
    } catch (e) {
      report(e as Error);
      queue.pause(reply.parts.length === 0 ? message : undefined);
    } finally {
      clearTimeout(timer);
      setLive(snapshot(reply, shown));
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
  const isPromptAloud = !!status?.settings.speaker.isOn;
  const promptVoice = status?.settings.speaker.voice;
  useEffect(() => {
    if (!prompt || !isPromptAloud || !promptVoice) return;
    chooseVoice(promptVoice);
    speakAside(questionAloud(prompt), report);
  }, [prompt, isPromptAloud, promptVoice, report]);
  // The first request can also be one for the agents.
  const isFinished = status?.turn?.phase === 'finished';
  useEffect(() => {
    if (!isFinished) return;
    const timer = setTimeout(() => setCanOffer(true), READING_MS);
    return () => clearTimeout(timer);
  }, [isFinished]);
  useAttention(!!prompt || !!status?.missionAsks, !!busyChat || !!status?.mission);
  const folder = chat?.folder ?? nextFolder;
  const startModel = (id: string) => {
    api.startModel(id).then(() => api.status()).then(setStatus, report);
  };
  const isLight = !!status && isLowSpec(status.settings);
  // Work that already runs stays visible.
  const hasAgents = !status || !!status.mission || canRunAgent(status.models, status.settings);
  const isResting = !!status && isRamFull(status);
  const can = useMemo(() => ({ agents: hasAgents, media: !isLight, motion: !isResting }), [hasAgents, isLight, isResting]);
  if (!hasAgents && view === 'agents') setView('chat');
  const isModelWorking = !!busyChat || !!status?.mission || status?.model.state === 'starting';
  useEffect(() => setEffects(isLight, isModelWorking, isResting), [isLight, isModelWorking, isResting]);
  const media = status && status.engine !== 'chat' ? status.engine : undefined;
  const theme = status?.settings.theme;
  const colorScheme = status?.settings.colorScheme;
  const terminalStyle = status?.settings.terminalStyle;
  const design = status?.settings.design;
  useEffect(() => {
    if (theme) applyTheme(theme);
    if (colorScheme) applyScheme(colorScheme);
    if (design) applyDesign(design);
    if (terminalStyle !== undefined) applyTerminal(terminalStyle);
  }, [theme, colorScheme, design, terminalStyle]);
  const switchEngine = (id: EngineId) => {
    setError('');
    return api.switchEngine(id).then(() => api.status()).then(setStatus, report);
  };
  /** Text, picture and video models are in one menu. */
  const pickChatModel = (entry: string) => {
    const choice = status && mediaOf(status, entry);
    if (!choice) {
      startModel(entry);
      return;
    }
    setError('');
    api.switchEngine(choice.kind, choice.id).then(() => api.status()).then(setStatus, report);
  };
  const pickSection = (section: Section) => {
    // Agents need the chat model. Pictures and videos belong to Chat.
    if (section === 'agents' && status && status.engine !== 'chat' && !busyChat) void switchEngine('chat');
    setError('');
    // A second click on the tab leads to a new goal.
    if (section === 'agents') setMissionId(view === 'agents' ? undefined : status?.mission);
    if (view !== section) flushSync(() => setView(section));
    if (content.current && (view === 'chat' || view === 'agents')) glideIn(content.current, section === 'agents' ? 1 : -1);
  };
  const openSettings = (section: SettingsSection) => {
    setSettingsSection(section);
    setView('settings');
  };
  /** Another device sent a message that is being answered now. */
  const elsewhere = status?.answering !== undefined && !busyChat ? status.answering : undefined;
  const queue = useQueue({ status, isBusy: !!busyChat || !!status?.mission || !!elsewhere || status?.modelTest?.isRunning === true, onSend: (message) => void answerNext(message) });
  const asksNow = !!prompt;
  const working = status?.mission;
  const missionAsks = status?.missionAsks;
  const notes = useMemo(() => {
    const all: Record<string, string> = Object.fromEntries(queue.waiting.map((m) => [m.chatId, 'Waiting ·']));
    for (const c of chats) if (c.missionState) all[c.id] = `${working === c.id ? (missionAsks ? 'Asks you' : 'Working') : MISSION_NOTES[c.missionState]} ·`;
    if (elsewhere) all[elsewhere] = 'Working ·';
    if (busyChat) all[busyChat] = asksNow ? 'Asks you ·' : 'Working ·';
    return all;
  }, [queue.waiting, chats, working, missionAsks, elsewhere, busyChat, asksNow]);
  /** The list on the left: chats or goals. A new chat already shows what waits in it. */
  const listed = useMemo(
    () => chats.filter((c) => (c.missionState !== undefined) === (view === 'agents')).map((c) => (c.title === 'New chat' ? { ...c, title: queue.waiting.find((m) => m.chatId === c.id)?.text ?? c.title } : c)),
    [chats, view, queue.waiting],
  );
  // A chat that is answered for another device grows here too.
  const isWatching = elsewhere !== undefined && elsewhere === openId;
  useEffect(() => {
    if (!isWatching || !openId) return;
    const look = () => void api.chat(openId).then((next) => update(openId, () => next), () => undefined);
    const timer = setInterval(look, WATCH_MS);
    return () => {
      clearInterval(timer);
      look(); // the finished answer
    };
  }, [isWatching, openId, update]);

  const sideCalls = useStable<SidebarCalls>({
    onView: (next) => {
      setMenuOpen(false);
      setError('');
      setView(next);
    },
    onNewChat: () => {
      setMenuOpen(false);
      if (view === 'agents') setMissionId(undefined);
      else newChat();
    },
    onOpenChat: (id) => {
      setMenuOpen(false);
      if (view === 'agents') setMissionId(id);
      else void open(id);
    },
    onRemoveChat: (id) => void remove(id),
    onRenameChat: (id, title) => {
      api.renameChat(id, title).then(() => {
        update(id, (c) => ({ ...c, title }));
        void refreshChats();
      }, report);
    },
    onPinChat: (id, isPinned) => void api.pinChat(id, isPinned).then(refreshChats).catch(report),
    onBinEmptied: () => setBinVersion((v) => v + 1),
    onError: report,
  });
  const missionChanged = useCallback(() => {
    void refreshChats();
    api.status().then(setStatus, () => undefined);
  }, [refreshChats]);

  const browserLinks = useMemo(
    () => ({
      choice: status?.settings.browserLinks ?? 'off',
      choose: (choice: 'on' | 'off') => changeSettings({ browserLinks: choice }),
    }),
    [status?.settings.browserLinks, changeSettings],
  );

  return (
    <Abilities value={can}>
    <VoiceWishes value={takeVoiceWish}>
    <BrowserLinks value={browserLinks}>
    <CursorTrail isOn={can.motion && (status?.settings.cursorEffects ?? false)} />
    <Splash key={introReplays} isReplay={introReplays > 0} isSetUp={status && status.chatInstalled && status.models.length > 0} />
    {status && status.chatInstalled && status.settings.seenVersion !== status.version && <WhatsNew version={status.version} onClose={() => changeSettings({ seenVersion: status.version })} onError={report} />}
    {hasSpoken && status && !status.settings.speaker.isAsked && <VoiceOffer status={status} onAnswered={changeSettings} onError={report} />}
    {status && <VoiceNotice status={status} isPopup />}
    {canOffer && status && !(hasSpoken && !status.settings.speaker.isAsked) && !busyChat && !hasDraft && (deviceName() ? <PhoneOffer /> : isOnThisComputer() && !status.settings.desktopAsked && <DesktopOffer onAnswered={changeSettings} onError={report} />)}
    {canOffer && isOnThisComputer() && status?.settings.desktopAsked && !status.settings.phoneAsked && !busyChat && !hasDraft && !(hasSpoken && !status.settings.speaker.isAsked) && (
      <Suspense fallback={null}><PhoneDialog onError={report} onClose={() => changeSettings({ phoneAsked: true })} /></Suspense>
    )}
    <div className={isMenuOpen ? 'shell menu-open' : 'shell'}>
      <Button className="shade" aria-label="Close the menu" tabIndex={-1} onClick={() => setMenuOpen(false)} />
      <Sidebar
        status={status}
        chats={listed}
        view={view}
        openChat={view === 'agents' ? missionId : chat?.id}
        contextUsed={view === 'agents' ? (missionId ? missionUsage : 0) : (chat?.contextUsed ?? 0)}
        notes={notes}
        {...sideCalls}
      />

      <main className="main" data-mode={view === 'chat' ? status?.pickedMedia : undefined}>
        {view === 'chat' && status && <ModeScene mode={status.pickedMedia ?? 'text'} onChange={tellMode} />}
        {status && <AppWindowHint onError={report} />}
        <header className="top">
          <Button className="menu-button" aria-label="Menu" aria-expanded={isMenuOpen} onClick={() => setMenuOpen(true)}><Icon name="menu" /></Button>
          <div className="model">
            <span className={`dot ${model?.state ?? 'error'}`} />
            {status && status.models.length > 0 ? (
              view === 'agents' ? (
                <ModelMenu groups={agentGroups(status)} current={modelOfAgents(status)?.id} tag="Chosen for the agents" label="Choose a model" isDisabled={!!status.mission} onPick={(id) => changeSettings({ agents: { ...status.settings.agents, model: id } })} onFindMore={() => openSettings('models')} />
              ) : (
                <ModelMenu hasTabs={status.mediaModels.length > 0} groups={chatGroups(status)} current={chatEntry(status)} tag="Running" label={media && running ? model.id ?? MEDIA_NAMES[media] : 'Choose a model'} isDisabled={!!busyChat || !!status.mission} onPick={pickChatModel} onFindMore={() => openSettings('models')} />
              )
            ) : (
              <span>{status ? 'No model running' : 'Local AI Agent is not running'}</span>
            )}
          </div>
          {running && model.state !== 'ready' && <span className="small muted">{STATE_LABEL[model.state]}</span>}
          {running && model.isShortOfMemory && (
            <span className="small low-ram" title={`Other programs used much of the RAM when ${model.id ?? 'the model'} started, so it writes up to three times slower. For full speed, close some of them, such as browser tabs, then stop and start the model. Qwen 4 needs about 23 GB of free RAM before it starts, and is quickest with 25 GB.`}>
              Slower: close programs and restart the model
            </span>
          )}
          {running && (
            <Button variant="outline" className="small" onClick={() => void api.stopModel().catch(report)}>Stop model</Button>
          )}
          {status && can.agents && <SectionSwitch status={status} section={view === 'chat' || view === 'agents' ? view : undefined} onPick={pickSection} />}
          <span className="grow" />
          {status && (view === 'chat' || view === 'agents') && <SpeedChip status={status} onOpen={() => openSettings('models')} />}
          {view === 'chat' && !media && (
            <Button
              variant="outline" className="small folder"
              title={`Choose the folder the model works in. Now: ${folder ?? status?.defaultFolder ?? ''}`}
              disabled={!!chat && busyChat === chat.id}
              onClick={() => void changeFolder()}
            >
              {folder && folder !== status?.defaultFolder ? folder : 'Choose folder'}
            </Button>
          )}
        </header>

        <div className="content" ref={content}>
        <Suspense fallback={null}>
          <Arrive key={view} view={view} target={content} />
          {view === 'agents' && status && (
            <AgentsPage
              status={status}
              openId={missionId}
              interrupted={<Interrupted chats={chats} isAgents onContinue={(id) => void api.continueAgents(id, 'Go on.').then(() => setMissionId(id), report)} />}
              onOpen={(id) => {
                setError('');
                setMissionId(id);
                void refreshChats();
              }}
              onChanged={missionChanged}
              onUsage={setMissionUsage}
              onSettings={(agents) => changeSettings({ agents })}
              onSkills={(skills) => changeSettings({ skills })}
              onOpenSettings={() => openSettings('agents')}
              onSpoken={() => setSpoken(true)}
              onAppSettings={changeSettings}
              onError={report}
            />
          )}
          {view === 'library' && <LibraryPage onError={report} />}
          {view === 'recycle' && <RecycleBinPage key={binVersion} onError={report} onRestored={() => void refreshChats()} />}
          {view === 'settings' && status && <SettingsPage status={status} section={settingsSection} onSection={setSettingsSection} onPlayIntro={() => setIntroReplays((n) => n + 1)} onError={report} />}
        </Suspense>
        {view === 'chat' && !chat?.messages.length && (
          <Welcome
            interrupted={<Interrupted chats={chats} isAgents={false} onContinue={(id) => void open(id).then(() => goOn(id))} />}
            status={status}
            media={media}
            onPickModel={startModel}
            onSettings={changeSettings}
            onExample={setDraft}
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
              <MessageList key={chat.id} messages={chat.messages} chatId={chat.id} onSave={saveCreation} onMute={copyWithoutSound} />
              {busyChat === chat.id && live && <Message message={live} chatId={chat.id} />}
              {isWatching && <Loader words={WORKING_WORDS} label="Working for another device" />}
              {busyChat === chat.id && !prompt && (
                progress ? <Loader words={[progress.text]} label={progress.text} share={progress.share} /> : <Loader words={WORKING_WORDS} label="Working" />
              )}
              {busyChat === chat.id && prompt && <Prompt key={prompt.id} prompt={prompt} {...(asked?.id === prompt.id ? { asked: asked.text } : {})} chatId={chat.id} onError={report} />}
              {busyChat !== chat.id && <LastUpdated time={chat.updatedAt} />}
            </div>
          </div>
        )}

        {view === 'chat' && model?.state === 'starting' && !busyChat && !!chat?.messages.length && (
          <div className="composer">
            <Loader words={LOADING_WORDS} label={`Loading ${model.id}`} detail={model.id} />
          </div>
        )}
        {view === 'chat' && status && !running && !busyChat && !!chat?.messages.length && (
          <div className="composer picker">
            <ModelPicker status={status} onPick={startModel} />
          </div>
        )}
        {(error || model?.state === 'error') && (
          <p className="composer error" role="alert">{error || model?.detail}</p>
        )}
        {view === 'chat' && queue.waiting.length > 0 && (!!busyChat || !!status?.mission || queue.isPaused || model?.state !== 'ready') && (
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
        {view === 'chat' && status && <SilentHint isReadAloud={status.settings.speaker.isOn} />}
        {view === 'chat' && chat && <TurnLine status={status} id={chat.id} isWorking={busyChat === chat.id} />}
        {view === 'chat' && (
          <Composer
            status={status}
            media={media}
            attachments={attachments}
            isAnswering={!!chat && busyChat === chat.id}
            isBusy={!!busyChat || !!status?.mission}
            onAttachments={setAttachments}
            onSkills={(skills) => changeSettings({ skills })}
            onUpload={(files) => void upload(files)}
            onSend={(text, isSpoken) => void send(text, isSpoken)}
            onStop={() => {
              stopSpeaking();
              if (chat) void api.stop(chat.id).catch(report);
            }}
            {...(chat && !busyChat && isUnfinished(chat.messages) ? { onContinue: () => goOn(chat.id) } : {})}
            onMediaSettings={(settings) => changeSettings({ media: settings })}
            onError={report}
          />
        )}
        </div>
      </main>
    </div>
    {isPickingVoice && status && <VoicePicker status={status} onChange={changeSettings} onClose={() => setPickingVoice(false)} onError={report} />}
    </BrowserLinks>
    </VoiceWishes>
    </Abilities>
  );
}
