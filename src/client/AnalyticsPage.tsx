import { useEffect, useState } from 'react';
import { PERIODS, countText, durationText, reusedShare, sumUp, type AnalyticsReport, type RequestSums, type Section } from '../shared/analytics.js';
import { canRunAgent } from '../shared/agents.js';
import { englishLocale } from '../shared/understanding.js';
import type { Status } from '../shared/types.js';
import { api } from './api.js';
import { Columns, Graph, Lines, StackedBars } from './graphs.js';
import { HintBubble } from './HintBubble.js';
import { Button, Select } from './ui/index.js';

const LOOK_MS = 30_000;
const PERIOD_NAMES: Record<(typeof PERIODS)[number], string> = { 7: 'Last 7 days', 30: 'Last 30 days', 365: 'Last year' };
const NAMES: Record<Section, string> = { chat: 'Chat', agents: 'Agents' };
const MEASURES = [
  { key: 'firstSeconds', name: 'First words', format: durationText },
  { key: 'seconds', name: 'Whole answer', format: durationText },
  { key: 'tokensPerSecond', name: 'Writing speed', format: (value: number) => `${Math.round(value)}/s` },
] as const;
/** Older starts of the same model say nothing new. */
const MOST_BARS = 4;
const gb = (value: number) => `${Number(value.toFixed(1))} GB`;
const percent = (value: number) => `${Math.round(value)}%`;
const locale = () => englishLocale(navigator.language);
const dayText = (at: number) => new Date(at).toLocaleDateString(locale(), { month: 'short', day: 'numeric' });
const timeText = (at: number | string) => new Date(at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** Noon, so that no time zone moves it to another day. */
const dayAt = (day: string) => Date.parse(`${day}T12:00:00`);
const orDash = (value: number | undefined, format: (value: number) => string) => (value === undefined ? '–' : format(value));

function Tile({ name, value, note }: { name: string; value: string; note?: string }) {
  return <li><span className="small muted">{name}</span><b>{value}</b>{note && <span className="small muted">{note}</span>}</li>;
}

/** Where the models lie: on the graphics card, in the RAM, or only on the drive. */
function Places({ loads }: Pick<AnalyticsReport, 'loads'>) {
  const seen = new Set<string>();
  const latest = loads.filter(({ modelId }) => !seen.has(modelId) && seen.add(modelId)).slice(0, MOST_BARS);
  if (latest.length === 0) return null;
  return (
    <Graph title="Where each model was loaded" note="At its latest start. The graphics card also holds the conversation."
      table={{ head: ['Model', 'Start', 'Graphics card', 'RAM', 'Only on the drive', 'Context', 'Loaded in', 'Limit power usage'], rows: loads.map((l) => [l.modelId, timeText(l.at), orDash(l.cardGb, gb), gb(l.ramGb), gb(l.ssdGb), `${Math.round(l.contextTokens / 1024)}K`, durationText(l.seconds), l.limitsPower ? 'On' : 'Off']) }}>
      <StackedBars format={gb} bars={latest.map(({ modelId, at, cardGb = 0, ramGb, ssdGb }) => ({
        key: `${modelId} ${at}`, label: modelId, end: gb(cardGb + ramGb + ssdGb),
        parts: [{ name: 'Graphics card', series: 1, value: cardGb }, { name: 'RAM', series: 2, value: ramGb }, { name: 'Drive (SSD)', series: 3, value: ssdGb }],
      }))} />
    </Graph>
  );
}

function Tokens({ models }: Pick<AnalyticsReport, 'models'>) {
  const ids = [...new Set(models.map(({ modelId }) => modelId))];
  const rows = ids.map((modelId) => ({ modelId, ...sumUp(models.filter((row) => row.modelId === modelId)) }))
    .toSorted((a, b) => b.tokensRead + b.tokensReused + b.tokensWritten - (a.tokensRead + a.tokensReused + a.tokensWritten));
  return (
    <Graph title="Tokens spent by each model" note="Reused tokens were still known from the step before, so they cost almost no time."
      table={{ head: ['Model', 'Requests', 'Reused', 'Newly read', 'Written', 'Share reused', 'Speed'], rows: rows.map((r) => [r.modelId, r.requests, countText(r.tokensReused), countText(r.tokensRead), countText(r.tokensWritten), `${reusedShare(r)}%`, orDash(r.tokensPerSecond, (v) => `${Math.round(v)}/s`)]) }}>
      <StackedBars format={countText} bars={rows.map((r) => ({
        key: r.modelId, label: r.modelId, end: `${countText(r.tokensRead + r.tokensReused + r.tokensWritten)}, ${reusedShare(r)}% reused`,
        parts: [{ name: 'Reused', series: 1, value: r.tokensReused }, { name: 'Newly read', series: 2, value: r.tokensRead }, { name: 'Written', series: 3, value: r.tokensWritten }],
      }))} />
    </Graph>
  );
}

/** Answers of the chat take seconds and goals of agents minutes, so each has a graph of its own. */
function Times({ days, section, measure }: Pick<AnalyticsReport, 'days'> & { section: Section; measure: (typeof MEASURES)[number] }) {
  const rows = days.filter((day) => day.section === section);
  if (rows.length === 0) return null;
  return (
    <Graph title={`${measure.name}, ${NAMES[section]}`} note="Average of each day, without the time that the model waited for you."
      table={{ head: ['Day', 'Requests', ...MEASURES.map(({ name }) => name)], rows: rows.map((r) => [dayText(dayAt(r.day)), r.requests, ...MEASURES.map((m) => orDash(r[m.key], m.format))]) }}>
      <Lines isTime={measure.key !== 'tokensPerSecond'} format={measure.format} timeOf={dayText} lines={[{ name: measure.name, series: section === 'chat' ? 1 : 2, points: rows.map((row) => ({ at: dayAt(row.day), value: row[measure.key] })) }]} />
    </Graph>
  );
}

function Compressed({ compressions }: Pick<AnalyticsReport, 'compressions'>) {
  if (compressions.length === 0) return null;
  return (
    <Graph title="Compressed conversations" note="When a conversation gets too long, the model writes a summary and goes on with that."
      table={{ head: ['When', 'Where', 'Model', 'Before', 'Kept', 'Took'], rows: compressions.toReversed().map((c) => [timeText(c.at), NAMES[c.section], c.modelId, countText(c.before), countText(c.after), durationText(c.seconds)]) }}>
      <Columns format={countText} columns={compressions.map((c, i) => ({
        key: `${c.at} ${i}`, about: `${timeText(c.at)}, ${NAMES[c.section]}, took ${durationText(c.seconds)}`,
        parts: [{ name: 'Kept', series: 1, value: c.after }, { name: 'Compressed away', series: 2, value: Math.max(0, c.before - c.after) }],
      }))} />
    </Graph>
  );
}

function Load({ samples }: Pick<AnalyticsReport, 'samples'>) {
  if (samples.length === 0) return null;
  const line = (name: string, series: number, key: 'cardMemory' | 'cardBusy' | 'ram' | 'processor') => ({ name, series, points: samples.map((s) => ({ at: Date.parse(s.at), value: s[key] })) });
  const lines = [line('Graphics memory', 1, 'cardMemory'), line('Graphics card busy', 2, 'cardBusy'), line('RAM', 3, 'ram'), line('Processor', 4, 'processor')].filter(({ points }) => points.some(({ value }) => value !== undefined));
  return (
    <Graph title="Load of this computer" note="While a model worked, with all other programs."
      table={{ head: ['When', ...lines.map(({ name }) => name)], rows: samples.toReversed().slice(0, 60).map((s) => [timeText(s.at), ...lines.map(({ points }) => orDash(points.find(({ at }) => at === Date.parse(s.at))?.value, percent))]) }}>
      <Lines most={100} format={percent} timeOf={timeText} lines={lines} />
    </Graph>
  );
}

const average = (rows: RequestSums[], section: Section) => sumUp(rows.filter((row) => row.section === section));

/** How the models work on this computer, with everything that the app wrote down about it. */
export function AnalyticsPage({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [days, setDays] = useState<number>(30);
  const [section, setSection] = useState<Section | ''>('');
  const [picked, setModel] = useState('');
  const [measure, setMeasure] = useState<(typeof MEASURES)[number]>(MEASURES[0]);
  const [report, setReport] = useState<AnalyticsReport>();
  /** They stay in the list while one of them is chosen. */
  const [seen, setSeen] = useState<string[]>([]);
  const installed = status.models.map(({ id }) => id).join('|');
  const known = seen.filter((id) => status.models.some((m) => m.id === id));
  // A model that was deleted meanwhile is no longer chosen.
  const model = known.includes(picked) ? picked : '';
  const isWorking = status.answering !== undefined || status.mission !== undefined;
  useEffect(() => {
    let isOpen = true;
    const look = () => api.analytics({ days, section, model }).then((next) => {
      if (!isOpen) return;
      setReport(next);
      setSeen((before) => [...new Set([...before, ...next.models.map((m) => m.modelId), ...next.loads.map((l) => l.modelId)])].toSorted());
    }, onError);
    void look();
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => {
      isOpen = false;
      clearInterval(timer);
    };
  }, [days, section, model, isWorking, installed, onError]);
  if (!report) return null;
  const { memory } = report;
  const all = sumUp(report.days), [chat, agents] = [average(report.days, 'chat'), average(report.days, 'agents')];
  const isEmpty = report.days.length === 0 && report.loads.length === 0;
  const clear = () => {
    if (!confirm('Delete all numbers of the analytics?\n\nThis cannot be undone. Your chats, the memory and the results of the models stay.')) return;
    api.clearAnalytics().then(() => api.analytics({ days, section, model })).then(setReport, onError);
  };
  return (
    <div className="field stack analytics">
      <div className="filters" role="group" aria-label="What the graphs show">
        <label><span className="small muted">Time</span><Select value={days} onChange={(e) => setDays(Number(e.target.value))}>{PERIODS.map((n) => <option key={n} value={n}>{PERIOD_NAMES[n]}</option>)}</Select></label>
        <label><span className="small muted">Where</span><Select value={section} onChange={(e) => setSection(e.target.value as Section | '')}><option value="">Chat and Agents</option><option value="chat">Chat</option><option value="agents">Agents</option></Select></label>
        <label><span className="small muted">Model</span><Select value={model} onChange={(e) => setModel(e.target.value)}><option value="">All models</option>{known.map((id) => <option key={id}>{id}</option>)}</Select></label>
      </div>
      {isEmpty && <p className="notice">There is nothing to show yet. The app starts to count with the next start of a model and your next message.</p>}
      <p><Button variant="outline" className="small" onClick={() => void api.analyticsPdf({ days, section, model }).then(async (response) => {
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'analytics.pdf';
        link.click();
        URL.revokeObjectURL(url);
      }, onError)}>Download PDF</Button></p>
      <ul className="tiles">
        <Tile name="Requests" value={String(all.requests)} note={`Chat ${chat.requests}, Agents ${agents.requests}`} />
        <Tile name="First words after" value={orDash(all.firstSeconds, durationText)} />
        <Tile name="Whole answer, Chat" value={orDash(chat.seconds, durationText)} />
        <Tile name="Whole goal, Agents" value={orDash(agents.seconds, durationText)} />
        <Tile name="Writes" value={orDash(all.tokensPerSecond, (v) => `${Math.round(v)} tokens/s`)} />
        <Tile name="Tokens reused" value={all.requests === 0 ? '–' : `${reusedShare(all)}%`} note={`${countText(all.tokensReused)} tokens`} />
      </ul>
      <div className="figures">
        <Places loads={report.loads} />
        {report.models.length > 0 && <Tokens models={report.models} />}
      </div>
      {report.days.length > 0 && (
        <>
          <div className="measures" role="group" aria-label="What the next graphs measure">
            {MEASURES.map((m) => <Button key={m.key} className="small" aria-pressed={m.key === measure.key} onClick={() => setMeasure(m)}>{m.name}</Button>)}
          </div>
          <div className="figures">
            <Times days={report.days} section="chat" measure={measure} />
            <Times days={report.days} section="agents" measure={measure} />
          </div>
        </>
      )}
      <div className="figures">
        <Compressed compressions={report.compressions} />
        <Load samples={report.samples} />
      </div>
      <section>
        <h3>Memory that stays <HintBubble label="What is the memory that stays?">Chat and Agents share it. Notes and rules help in every new chat and goal. Of a chat that you delete for good, only a few of your own words are kept.</HintBubble></h3>
        <ul className="tiles">
          <Tile name="Rules" value={String(memory.rules)} note="always apply" />
          <Tile name="Notes" value={String(memory.notes)} note="used where they fit" />
          <Tile name="Deleted chats" value={String(memory.chats)} note="kept in short form" />
          <Tile name="Deleted goals" value={String(memory.agents)} note="kept in short form" />
          <Tile name="Size" value={memory.kilobytes < 1024 ? `${memory.kilobytes} KB` : `${(memory.kilobytes / 1024).toFixed(1)} MB`} note={memory.isOn ? 'Memory is on' : 'Memory is off'} />
        </ul>
      </section>
      <section>
        <h3>Long coding session</h3>
        <p className="small muted">Every downloaded chat model builds the same Pac-Man web app in TypeScript, with Three.js, a server and unit tests. A program checks what came out. The app cannot send email, so the PDF is for download.</p>
        {report.longCoding.length === 0 ? <p className="notice">No model has finished this long coding session yet.</p> : (
          <table className="small">
            <thead><tr><th>Model</th><th>Result</th><th>Time</th><th>When</th></tr></thead>
            <tbody>{report.longCoding.map((row) => <tr key={row.modelId}><td>{row.modelId}</td><td>{row.isRight ? 'Right' : 'Wrong'}</td><td>{durationText(row.seconds)}</td><td>{timeText(row.at)}</td></tr>)}</tbody>
          </table>
        )}
        <p>
          <Button variant="outline" className="small" disabled={isWorking || status.modelTest?.isRunning === true || !status.models.some((m) => m.canUseTools && canRunAgent([m], status.settings))} onClick={() => api.longTest().catch(onError)}>Test every model</Button>
          {' '}
          <Button variant="outline" className="small" onClick={() => void api.longCodingPdf().then(async (response) => {
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'long-coding-session.pdf';
            link.click();
            URL.revokeObjectURL(url);
          }, onError)}>Download PDF</Button>
        </p>
      </section>
      <p className="small muted">The app only keeps numbers and names of models here, never what you write. All of it stays in a database on this computer. <Button variant="link" onClick={clear}>Delete these numbers</Button></p>
    </div>
  );
}
