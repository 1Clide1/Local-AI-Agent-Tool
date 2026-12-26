import { useState, type PointerEvent } from 'react';
import { changeOf, largest, latest, money, percent, risers, type MarketChart as Chart, type MarketRow } from '../shared/market.js';
import { Details, Summary, Table } from './ui/index.js';

const RISERS = 4;
const LARGEST = 8;
const W = 380;
const H = 200;
const PAD = { left: 46, right: 10, top: 10, bottom: 24 };

/** Round steps for an axis, such as 0, 50, 100. */
function ticks(low: number, high: number): number[] {
  const rough = (high - low || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
  const start = Math.floor(low / step) * step;
  return Array.from({ length: Math.ceil((high - start) / step) + 1 }, (_, i) => Number((start + i * step).toPrecision(6)));
}

const timeOf = (seconds: number): string => (seconds > 300 ? `${Math.round(seconds / 60)} min` : `${Math.round(seconds)} s`);
const keyOf = ({ section, name }: MarketRow): string => `${section}|${name}`;

/** The value at a time: the last one that was seen before. */
const at = (row: MarketRow, seconds: number): number => row.points.findLast(([t]) => t <= seconds)?.[1] ?? row.points[0]?.[1] ?? 0;

/** How the entries that rose the most went, in percent since the start. */
function Lines({ rows }: { rows: MarketRow[] }) {
  const [hover, setHover] = useState<number>();
  const end = Math.max(...rows.map((row) => row.points.at(-1)?.[0] ?? 0), 1);
  const changes = rows.flatMap((row) => row.points.map(([, value]) => changeOf(row, value)));
  const steps = ticks(Math.min(0, ...changes), Math.max(...changes));
  const low = steps[0] ?? 0;
  const high = steps.at(-1) ?? 1;
  const x = (t: number) => PAD.left + (t / end) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - ((v - low) / (high - low || 1)) * (H - PAD.top - PAD.bottom);
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = (((e.clientX - box.left) / box.width) * W - PAD.left) / (W - PAD.left - PAD.right);
    setHover(Math.min(1, Math.max(0, share)) * end);
  };
  return (
    <figure>
      <figcaption>Rising the most <span className="muted">{end >= 3600 ? 'change in the last hour' : 'change since the start'}</span></figcaption>
      <ul className="legend">
        {rows.map((row, i) => <li key={keyOf(row)} className={`series-${i + 1}`}><i />{row.name} <b>{percent(changeOf(row, hover === undefined ? undefined : at(row, hover)))}</b></li>)}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Change in percent: ${rows.map((row) => `${row.name} ${percent(changeOf(row))}`).join(', ')}`} onPointerMove={move} onPointerLeave={() => setHover(undefined)}>
        {steps.map((step) => (
          <g key={step}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(step)} y2={y(step)} />
            <text x={PAD.left - 6} y={y(step) + 4} textAnchor="end">{step}%</text>
          </g>
        ))}
        {[0, 0.5, 1].map((part) => <text key={part} x={x(end * part)} y={H - 6} textAnchor={part === 0 ? 'start' : part === 1 ? 'end' : 'middle'}>{timeOf(end * part)}</text>)}
        {hover !== undefined && <line className="cross" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} />}
        {rows.map((row, i) => {
          const t = hover ?? row.points.at(-1)?.[0] ?? 0;
          return (
            <g key={keyOf(row)} className={`series-${i + 1}`}>
              <polyline points={row.points.map(([s, value]) => `${x(s).toFixed(1)},${y(changeOf(row, value)).toFixed(1)}`).join(' ')} />
              <circle cx={x(t)} cy={y(changeOf(row, at(row, t)))} r="4.5" />
            </g>
          );
        })}
      </svg>
      <p className="small muted">{hover === undefined ? 'Move over the lines to see earlier values.' : `After ${timeOf(hover)}`}</p>
    </figure>
  );
}

function Bars({ rows, label }: { rows: MarketRow[]; label: string }) {
  const most = Math.max(...rows.map((row) => latest(row)), 1);
  return (
    <figure>
      <figcaption>The largest <span className="muted">{/^mc/i.test(label) ? 'market cap now' : `${label || 'value'} now`}</span></figcaption>
      <ol className="bars">
        {rows.map((row) => (
          <li key={keyOf(row)} title={`${row.name}${row.section ? `, ${row.section}` : ''}: ${money(latest(row))}, ${percent(changeOf(row))}`}>
            <span>{row.name}</span>
            <span><i style={{ width: `${Math.max(1, (latest(row) / most) * 100)}%` }} /></span>
            <b>{money(latest(row))}</b>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** What the agents saw on a page with live numbers: who rose, who is the largest, and everything as a table. */
export function MarketChart({ chart: { source, label, rows } }: { chart: Chart }) {
  const up = risers(rows, RISERS);
  const site = URL.canParse(source) ? new URL(source).host : source;
  return (
    <section className="market" aria-label="Watched numbers">
      <p><b>{rows.length} entries from {site}</b> <span className="small muted">Read by the agents. No advice to buy or sell.</span></p>
      <div className="figures">
        {up.length > 0 ? <Lines rows={up} /> : <p className="muted">Nothing rose while the agents watched.</p>}
        <Bars rows={largest(rows, LARGEST)} label={label} />
      </div>
      <Details>
        <Summary>All numbers</Summary>
        <Table>
          <thead><tr><th>Name</th><th>List</th><th>Start</th><th>Now</th><th>Change</th></tr></thead>
          <tbody>
            {rows.toSorted((a, b) => changeOf(b) - changeOf(a)).map((row) => (
              <tr key={keyOf(row)}><td>{row.name}</td><td>{row.section}</td><td>{money(row.points[0]?.[1] ?? 0)}</td><td>{money(latest(row))}</td><td>{percent(changeOf(row))}</td></tr>
            ))}
          </tbody>
        </Table>
      </Details>
    </section>
  );
}
