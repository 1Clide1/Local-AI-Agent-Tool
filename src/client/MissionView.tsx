import { useCallback, useEffect, useRef, useState } from 'react';
import type { Mission, MissionState } from '../shared/agents.js';
import { applyEvent, snapshot } from '../shared/transcript.js';
import type { Chat, ChatMessage, Status, UndoPoint, UserPrompt } from '../shared/types.js';
import { Loader } from './Loader.js';
import { Message } from './Message.js';
import { MicButton } from './MicButton.js';
import { Prompt } from './Prompt.js';
import { chooseVoice, speakAnswer } from './voicePlayer.js';
import { api } from './api.js';

export const MISSION_LABELS: Record<MissionState, string> = { working: 'Working', 'needs-you': 'Needs you', done: 'Goal reached', paused: 'Paused' };
const RECONNECT_MS = 1_500;
const DRAW_MS = 250;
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
  onError: (e: Error) => void;
}

/** One mission: its goal, what the agents did, their questions, and the way back. */
export function MissionView({ id, status, onSpoken, isModelReady, isModelBusy, onChanged, onUsage, onError }: Props) {
  const [chat, setChat] = useState<Chat>();
  const [mission, setMission] = useState<Mission>();
  const [live, setLive] = useState<ChatMessage>();
  const [prompts, setPrompts] = useState<UserPrompt[]>([]);
  const [progress, setProgress] = useState('');
  const [text, setText] = useState('');
  const [points, setPoints] = useState<UndoPoint[]>();
  /** Changes when the agents go on, to watch them again. */
  const [round, setRound] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);

  useEffect(() => {
    const stop = new AbortController();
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
        if (event.type === 'usage') onUsage(event.contextUsed);
        if (event.type === 'mission') {
          setMission(event.mission);
          if (event.mission.state !== 'working') setReport(event.mission.note ?? '');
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
  useEffect(() => {
    if (!report || !wasSpoken || !speaker.isOn) return;
    wasSpoken = false;
    chooseVoice(speaker.voice);
    speakAnswer(report, true, onError);
  }, [report, speaker, onError]);

  if (!chat || !mission) return null;
  const isWorking = mission.state === 'working';
  const prompt = prompts[0];
  const goOn = (message: string) => {
    api.continueAgents(id, message).then(() => {
      setText('');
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
      <header className="mission">
        <span className={`dot ${mission.state}`} /> <b>{MISSION_LABELS[mission.state]}</b>
        <span className="small muted where" title={chat.folder}>Round {mission.round} · {chat.folder.split(/[\\/]/).slice(-2).join('/')}</span>
        <span className="grow" />
        {isWorking
          ? <button className="small stop-all" onClick={() => void api.stop(id).catch(onError)}>Stop all agents</button>
          : <button className="small outline" aria-expanded={!!points} onClick={() => (points ? setPoints(undefined) : void api.undoPoints(id).then(setPoints, onError))}>Undo changes</button>}
      </header>
      {points && (
        <ol className="undo-points small">
          {points.length === 0 && <li className="muted">There are no saved points for this folder.</li>}
          {points.map((p) => <li key={p.id}><span>{p.label} <span className="muted">{new Date(p.time).toLocaleString()}</span></span><button className="small outline" onClick={() => goBack(p)}>Go back to this</button></li>)}
        </ol>
      )}
      <div className="log" ref={log} onScroll={(e) => {
        const el = e.currentTarget;
        // Growing content also leaves the end behind. Only moving up means that the user wants to read.
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) pinned.current = true;
        else if (el.scrollTop < lastTop.current) pinned.current = false;
        lastTop.current = el.scrollTop;
      }}>
        <div ref={followEnd}>
          {chat.messages.map((m, i) => <Message key={i} message={m} chatId={id} />)}
          {live && <Message message={live} chatId={id} />}
          {isWorking && !prompt && <Loader words={progress ? [progress] : WORDS} label={progress || 'Working'} />}
          {prompt && <Prompt key={prompt.id} prompt={prompt} onError={onError} />}
          {!isWorking && mission.note && <p className={`mission-note ${mission.state}`}><b>{MISSION_LABELS[mission.state]}.</b> {mission.note}</p>}
        </div>
      </div>
      {!isWorking && (
        <form className="composer mission-reply" onSubmit={(e) => { e.preventDefault(); goOn(text.trim() || 'Go on.'); }}>
          <input type="text" value={text} maxLength={20_000} placeholder={mission.state === 'done' ? 'Ask for a change, or something more' : 'Answer or correct the agents, or just continue'} aria-label="Message to the agents" onChange={(e) => setText(e.target.value)} />
          {status.speech && status.settings.voice && isModelReady && !isModelBusy && (
            <MicButton onText={(said) => { onSpoken(); markSpoken(); goOn(said); }} onError={onError} />
          )}
          <button className="primary" disabled={!isModelReady || isModelBusy || (mission.state === 'done' && !text.trim())}>{text.trim() ? 'Send' : 'Continue'}</button>
        </form>
      )}
    </>
  );
}
