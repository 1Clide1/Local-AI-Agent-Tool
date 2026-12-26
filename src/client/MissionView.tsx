import { useCallback, useEffect, useRef, useState } from 'react';
import { isLowSpec } from '../shared/lowSpec.js';
import type { Mission, MissionState } from '../shared/agents.js';
import { applyEvent, snapshot } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, Settings, Status, UndoPoint, UserPrompt } from '../shared/types.js';
import { Button, Input } from './ui/index.js';
import { Loader } from './Loader.js';
import { Markdown } from './Markdown.js';
import { Message } from './Message.js';
import { AttachButtons, AttachedFiles } from './AttachBar.js';
import { SkillPicker } from './SkillPicker.js';
import { MicButton } from './MicButton.js';
import { Prompt } from './Prompt.js';
import { SilentHint } from './SilentHint.js';
import { TurnLine } from './TurnLine.js';
import { TeamPanel } from './TeamPanel.js';
import { Narrator } from '../shared/narrate.js';
import { chooseVoice, forgetSaid, isSpeaking, speakAnswer, stopSpeaking, unlockVoice } from './voicePlayer.js';
import { api } from './api.js';
import { callForAnswer } from './notifications.js';
import { englishLocale } from '../shared/understanding.js';

export const MISSION_LABELS: Record<MissionState, string> = { waiting: 'Waits for its turn', working: 'Working', 'needs-you': 'Needs you', done: 'Goal reached', paused: 'Paused' };
const RECONNECT_MS = 1_500;
const DRAW_MS = 250;
const READ_ALOUD = 'agents-read-aloud';
const MOST_NEWS = 30;
const GO_ON = 'What would you like next?';
const WORDS = ['Working on the goal'];

/** The last message to the agents was spoken, so their report may be spoken too. Kept outside, because a new mission has a new page. */
let wasSpoken = false;
export function markSpoken(): void {
  wasSpoken = true;
}

interface Props {
  id: string;
  status: Status;
  onSpoken: () => void;
  isModelReady: boolean;
  /** Another mission or chat uses the model. */
  isModelBusy: boolean;
  onChanged: () => void;
  /** Tokens that the main agent's conversation takes. */
  onUsage: (tokens: number) => void;
  onSkills: (skills: Settings['skills']) => void;
  onError: (e: Error) => void;
}

/** One mission: its goal, what the agents did, their questions, and the way back. */
export function MissionView({ id, status, onSpoken, isModelReady, isModelBusy, onChanged, onUsage, onSkills, onError }: Props) {
  const [chat, setChat] = useState<Chat>();
  const [mission, setMission] = useState<Mission>();
  const [live, setLive] = useState<ChatMessage>();
  const [prompts, setPrompts] = useState<UserPrompt[]>([]);
  const [progress, setProgress] = useState('');
  const [news, setNews] = useState<string[]>([]);
  /** Counts on, although only the latest are kept. */
  const [told, setTold] = useState(0);
  /** Goals that were spoken are also explained aloud. The button changes it for all. */
  const [isReadAloud, setReadAloud] = useState(() => wasSpoken || localStorage.getItem(READ_ALOUD) === 'on');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [points, setPoints] = useState<UndoPoint[]>();
  /** Changes when the agents go on, to watch them again. */
  const [round, setRound] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);

  useEffect(() => {
    const stop = new AbortController();
    const narrator = new Narrator();
    let reply: ChatMessage | undefined;
    // Hours of work add up to megabytes, so the page is not drawn again for every word.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown: ChatMessage | undefined;
    const showSoon = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        if (stop.signal.aborted) return;
        shown = reply && snapshot(reply, shown);
        setLive(shown);
      }, DRAW_MS);
    };
    const load = async () => {
      const next = await api.chat(id);
      if (stop.signal.aborted) return undefined;
      setChat(next);
      setMission(next.mission);
      onUsage(next.contextUsed ?? 0);
      return next.mission?.state;
    };
    const watch = () =>
      api.watchAgents(id, stop.signal, (event) => {
        if (event.type === 'now') {
          reply = event.reply;
          setPrompts(event.prompts);
        }
        // A question comes before everything else, and is over with its answer.
        if (event.type === 'prompt' || event.type === 'prompt_closed') stopSpeaking();
        const line = narrator.next(event);
        if (line) {
          setNews((list) => [...list, line].slice(-MOST_NEWS));
          setTold((n) => n + 1);
        }
        if (event.type === 'prompt') void callForAnswer().catch(() => undefined);
        if (event.type === 'usage') onUsage(event.contextUsed);
        if (event.type === 'mission') {
          setMission(event.mission);
          if (event.mission.state !== 'working') setReport([event.mission.note, event.mission.followUp ?? (event.mission.state === 'done' ? GO_ON : undefined)].filter(Boolean).join('\n\n'));
        }
        if (event.type === 'prompt') setPrompts((list) => [...list, event.prompt]);
        if (event.type === 'prompt_closed') setPrompts((list) => list.filter((p) => p.id !== event.id));
        if (event.type === 'progress') setProgress(event.text);
        else if (event.type !== 'usage') setProgress('');
        if (!reply) return;
        if (event.type !== 'now' && event.type !== 'mission') applyEvent(reply, event);
        showSoon();
      });
    const isStopped = () => stop.signal.aborted;
    const follow = async () => {
      await load();
      // Phones cut the connection when they are locked, and tunnels now and then. The agents go on meanwhile.
      for (;;) {
        await watch().catch(() => undefined);
        if (isStopped()) return;
        const state = await load().catch(() => 'working' as const);
        if (state !== 'working') break;
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
        if (isStopped()) return;
      }
      clearTimeout(timer);
      timer = undefined;
      reply = undefined;
      setLive(undefined);
      setPrompts([]);
      onChanged();
    };
    follow().catch((error: unknown) => {
      if (!stop.signal.aborted) onError(error as Error);
    });
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [id, round, onChanged, onUsage, onError]);

  const followEnd = useCallback((content: HTMLDivElement | null) => {
    if (!content) return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) log.current?.scrollTo({ top: log.current.scrollHeight });
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  // The report is read aloud once, when the agents have finished or need the user.
  const { speaker } = status.settings;
  const [report, setReport] = useState('');
  const toldAloud = useRef(0);
  const latest = news.at(-1);
  useEffect(() => {
    if (!latest || !isReadAloud || toldAloud.current === told) return;
    const isStep = /^The main agent (writes|changes|reads|runs)/.test(latest);
    toldAloud.current = told;
    // Single steps come faster than anybody can speak. Whoever listens hears the next one instead.
    if (isStep && isSpeaking()) return;
    chooseVoice(speaker.voice);
    speakAnswer(latest, true, onError);
  }, [latest, told, isReadAloud, speaker, onError]);
  const readAloud = (isOn: boolean) => {
    unlockVoice();
    if (!isOn) stopSpeaking();
    else if (!status.speaker && speaker.voice !== 'sam') api.install(['speaker']).catch(onError);
    // Only what happens from now on.
    toldAloud.current = told;
    if (isOn && (status.speaker || speaker.voice === 'sam')) {
      chooseVoice(speaker.voice);
      // An answer right away, so that the user hears that it works.
      speakAnswer(`I am reading along now. ${latest ?? 'The agents are just starting.'}`, true, onError);
    }
    localStorage.setItem(READ_ALOUD, isOn ? 'on' : 'off');
    setReadAloud(isOn);
  };
  useEffect(() => {
    if (!report || !(isReadAloud || (wasSpoken && speaker.isOn))) return;
    wasSpoken = false;
    chooseVoice(speaker.voice);
    speakAnswer(report, true, onError);
  }, [report, isReadAloud, speaker, onError]);

  if (!chat || !mission) return null;
  const isWorking = mission.state === 'working';
  const isWaiting = mission.state === 'waiting';
  const prompt = prompts[0];
  const attach = (picked: File[]) => picked.forEach((file) => void api.upload(id, file).then((saved) => setFiles((list) => [...list.filter((x) => x.path !== saved.path), saved]), onError));
  const goOn = (message: string) => {
    forgetSaid();
    if (isWorking) {
      api.continueAgents(id, message).then(() => setText(''), onError);
      return;
    }
    api.continueAgents(id, message, files).then(() => {
      setText('');
      setFiles([]);
      setPoints(undefined);
      pinned.current = true;
      setRound((n) => n + 1);
      onChanged();
    }, onError);
  };
  const goBack = (point: UndoPoint) => {
    if (!confirm(`Bring the folder back to "${point.label}"?\n\nFiles that changed since then are replaced, and newer files are removed. The present state is saved first, so you can come back to it.`)) return;
    api.undo(id, point.id).then(() => api.undoPoints(id)).then(setPoints, onError);
  };
  return (
    <>
      <h1 className="visually-hidden">Agents: {mission.goal.slice(0, 80)}</h1>
      <header className="mission">
        <span className={`dot ${mission.state}`} /> <b>{MISSION_LABELS[mission.state]}</b>
        <span className="small muted where" title={chat.folder}>Works in {chat.folder} · round {mission.round}</span>
        <span className="grow" />
        {isWaiting ? <Button variant="outline" className="small" onClick={() => void api.stop(id).then(() => { setRound((n) => n + 1); onChanged(); }, onError)}>Take out of the line</Button> : isWorking
          ? <Button className="small stop-all" onClick={() => void api.stop(id).catch(onError)}>Stop all agents</Button>
          : <Button variant="outline" className="small" aria-expanded={!!points} onClick={() => (points ? setPoints(undefined) : void api.undoPoints(id).then(setPoints, onError))}>Undo changes</Button>}
      </header>
      {points && (
        <ol className="undo-points small">
          {points.length === 0 && <li className="muted">There are no saved points for this folder.</li>}
          {points.map((p) => <li key={p.id}><span>{p.label} <span className="muted">{new Date(p.time).toLocaleString(englishLocale(navigator.language))}</span></span><Button variant="outline" className="small" onClick={() => goBack(p)}>Go back to this</Button></li>)}
        </ol>
      )}
      {isWorking && live && <TeamPanel live={live} prompt={prompt} news={news} isReadAloud={isReadAloud} onReadAloud={readAloud} />}
      <div className="log" ref={log} onScroll={(e) => {
        const el = e.currentTarget;
        // Growing content also leaves the end behind. Only moving up means that the user wants to read.
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) pinned.current = true;
        else if (el.scrollTop < lastTop.current) pinned.current = false;
        lastTop.current = el.scrollTop;
      }}>
        <div ref={followEnd}>
          {chat.messages.map((m, i) => <Message key={i} message={m} chatId={id} isDone />)}
          {live && <Message message={live} chatId={id} />}
          {isWorking && !prompt && <Loader words={progress ? [progress] : WORDS} label={progress || 'Working'} />}
          {prompt && <Prompt key={prompt.id} prompt={prompt} onError={onError} />}
          {isWaiting && !mission.note && <p className="notice" role="status">Other agents or a chat are using the model. This goal starts by itself as soon as they are done, with a main agent and sub-agents of its own.</p>}
          {isWaiting && mission.note && <p className="notice" role="status">{mission.note}</p>}
          {!isWorking && !isWaiting && mission.note && (
            <div className={`mission-note ${mission.state}`}>
              <p><b>{MISSION_LABELS[mission.state]}.</b></p>
              {!mission.isSaid && <Markdown text={mission.note} />}
            </div>
          )}
          {!isWorking && !isWaiting && (mission.state === 'done' || mission.isClaimed === true || mission.followUp !== undefined || mission.next !== undefined) && (
            <div className="go-on">
              <p><b>{mission.followUp ?? GO_ON}</b></p>
              {mission.next && mission.next.length > 0 && <div className="ideas">{mission.next.map((idea) => <Button key={idea} variant="outline" className="small" onClick={() => (mission.state === 'done' ? setText(idea) : goOn(idea))}>{idea}</Button>)}</div>}
            </div>
          )}
        </div>
      </div>
      <SilentHint isReadAloud={isReadAloud || speaker.isOn} />
      {!isWaiting && <TurnLine status={status} id={id} isWorking={isWorking} />}
      {!isWaiting && (
        <form className="composer mission-reply" onSubmit={(e) => { e.preventDefault(); if (text.trim() || !isWorking) goOn(text.trim() || 'Go on.'); }}>
          <Input type="text" value={text} maxLength={20_000} placeholder={prompt?.options.length === 0 ? 'Write or say "done" when you are finished in the browser' : isWorking ? 'Answer, add or correct something while they work' : mission.state === 'done' ? 'Ask for a change, or something more' : 'Answer or correct the agents, or just continue'} aria-label="Message to the agents" onChange={(e) => setText(e.target.value)} />
          {status.speech && status.settings.voice && (isWorking || (isModelReady && !isModelBusy)) && (
            <MicButton onText={(said) => { onSpoken(); markSpoken(); goOn(said); }} onError={onError} />
          )}
          {!isWorking && <><AttachedFiles files={files} onChange={setFiles} /><AttachButtons onFiles={attach} /></>}
          <SkillPicker skills={status.settings.skills} kinds={isLowSpec(status.settings) ? ['text'] : ['text', 'image', 'video']} onChange={onSkills} onError={onError} />
          <Button variant="primary" disabled={(!isWorking && status.model.state === 'starting') || ((isWorking || mission.state === 'done') && !text.trim())}>{text.trim() || isWorking ? 'Send' : 'Continue'}</Button>
        </form>
      )}
    </>
  );
}
