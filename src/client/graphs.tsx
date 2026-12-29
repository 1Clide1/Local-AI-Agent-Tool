import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Button, Details, Summary, Table } from './ui/index.js';

const W = 380;
const H = 200;
const PAD = { left: 46, right: 12, top: 10, bottom: 24 };
const PLOT = { width: W - PAD.left - PAD.right, height: H - PAD.top - PAD.bottom };

/** Round steps from zero, such as 0, 50, 100. */
export function ticks(high: number): number[] {
  const rough = (high || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
  return Array.from({ length: Math.ceil((high || 1) / step) + 1 }, (_, i) => Number((i * step).toPrecision(6)));
}

export interface TableData { head: string[]; rows: (string | number)[][] }

/** A graph with its title, an explanation, and the same numbers as a table. */
export function Graph({ title, note, table, children }: { title: string; note?: ReactNode; table: TableData; children: ReactNode }) {
  return (
    <figure>
      <figcaption>{title}{note && <span className="small muted">{note}</span>}</figcaption>
      {children}
      <Details>
        <Summary>Show as a table</Summary>
        <Table className="small">
          <thead><tr>{table.head.map((name) => <th key={name}>{name}</th>)}</tr></thead>
          <tbody>{table.rows.map((row, i) => <tr key={i}>{row.map((cell, n) => <td key={n}>{cell}</td>)}</tr>)}</tbody>
        </Table>
      </Details>
    </figure>
  );
}

export interface Line { name: string; series: number; points: { at: number; value?: number | undefined }[] }

/** A pause of the model is no line. Neighbours further apart than this many usual steps are not joined. */
const GAP = 4;

function pieces(points: { at: number; value: number }[]): { at: number; value: number }[][] {
  const steps = points.slice(1).map((p, i) => p.at - (points[i]?.at ?? 0)).toSorted((a, b) => a - b);
  const usual = steps[Math.floor(steps.length / 2)] ?? 0;
  const found: { at: number; value: number }[][] = [];
  for (const [i, point] of points.entries()) {
    const before = points[i - 1];
    if (!before || point.at - before.at > usual * GAP) found.push([]);
    found.at(-1)?.push(point);
  }
  return found;
}

/** Lines over time. The mouse, a finger or the arrow keys show the values of one moment, and the names turn lines on and off. */
export function Lines({ lines, format, timeOf, most, isTime }: { lines: Line[]; format: (value: number) => string; timeOf: (at: number) => string; most?: number; /** The values are seconds, so longer ones get steps of whole minutes. */ isTime?: boolean }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [index, setIndex] = useState<number>();
  const shown = lines.filter(({ name }) => !hidden.includes(name));
  const times = [...new Set(lines.flatMap(({ points }) => points.map(({ at }) => at)))].toSorted((a, b) => a - b);
  const [first = 0, last = 0] = [times[0], times.at(-1)];
  const top = most ?? Math.max(0, ...shown.flatMap(({ points }) => points.map(({ value = 0 }) => value)));
  const unit = isTime && top > 120 ? 60 : 1;
  const steps = ticks(top / unit).map((step) => step * unit);
  const high = most ?? steps.at(-1) ?? 1;
  const x = (at: number) => PAD.left + (last === first ? 0.5 : (at - first) / (last - first)) * PLOT.width;
  const y = (value: number) => PAD.top + PLOT.height * (1 - Math.min(value, high) / high);
  const now = index === undefined ? undefined : times[Math.min(index, times.length - 1)];
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), at = ((e.clientX - box.left) / box.width) * W;
    setIndex(times.reduce((best, time, i) => (Math.abs(x(time) - at) < Math.abs(x(times[best] ?? 0) - at) ? i : best), 0));
  };
  const press = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === 'Escape') setIndex(undefined);
    if (by === undefined) return;
    e.preventDefault();
    setIndex(Math.min(times.length - 1, Math.max(0, (index ?? times.length - 1) + by)));
  };
  const valueAt = (line: Line) => line.points.find(({ at }) => at === (now ?? last))?.value;
  return (
    <>
      <ul className="legend">
        {lines.map((line) => {
          const value = valueAt(line), text = <><i className={`series-${line.series}`} />{line.name} <b>{value === undefined ? '–' : format(value)}</b></>;
          return <li key={line.name}>{lines.length === 1 ? <span>{text}</span> : <Button className="small" aria-pressed={!hidden.includes(line.name)} title="Show or hide" onClick={() => setHidden(hidden.includes(line.name) ? hidden.filter((n) => n !== line.name) : [...hidden, line.name])}>{text}</Button>}</li>;
        })}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${shown.map((line) => `${line.name}: ${valueAt(line) === undefined ? 'nothing' : format(valueAt(line) ?? 0)}`).join(', ')}, ${timeOf(now ?? last)}. The arrow keys show other times.`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setIndex(undefined)} onKeyDown={press} onBlur={() => setIndex(undefined)}>
        {steps.filter((step) => step <= high).map((step) => (
          <g key={step}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(step)} y2={y(step)} />
            <text x={PAD.left - 6} y={y(step) + 4} textAnchor="end">{format(step)}</text>
          </g>
        ))}
        {(last === first ? [first] : [first, last]).map((at, i, all) => <text key={at} x={x(at)} y={H - 6} textAnchor={all.length === 1 ? 'middle' : i === 0 ? 'start' : 'end'}>{timeOf(at)}</text>)}
        {now !== undefined && <line className="cross" x1={x(now)} x2={x(now)} y1={PAD.top} y2={H - PAD.bottom} />}
        {shown.map((line) => {
          const points = line.points.flatMap(({ at, value }) => (value === undefined ? [] : [{ at, value }])), value = valueAt(line);
          return (
            <g key={line.name} className={`series-${line.series}`}>
              {pieces(points).map((piece) => piece.length === 1
                ? <circle key={piece[0]?.at} cx={x(piece[0]?.at ?? 0)} cy={y(piece[0]?.value ?? 0)} r="4" />
                : <polyline key={piece[0]?.at} points={piece.map((p) => `${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} />)}
              {value !== undefined && <circle cx={x(now ?? last)} cy={y(value)} r="4.5" />}
            </g>
          );
        })}
      </svg>
      <p className="small muted" aria-hidden="true">{now === undefined ? `Latest: ${timeOf(last)}. Move over the graph for other times.` : timeOf(now)}</p>
    </>
  );
}

export interface Part { name: string; series: number; value: number }
export interface Bar { key: string; label: string; end: string; parts: Part[] }

/** Bars that are made of parts. The part under the mouse, or the one with the focus, says what it is. */
export function StackedBars({ bars, format }: { bars: Bar[]; format: (value: number) => string }) {
  const [now, setNow] = useState<{ bar: Bar; part: Part }>();
  const most = Math.max(...bars.map(({ parts }) => parts.reduce((sum, { value }) => sum + value, 0)), 0.001);
  const names = (bars[0]?.parts ?? []).map(({ name, series }) => ({ name, series }));
  const share = ({ bar, part }: { bar: Bar; part: Part }) => Math.round((100 * part.value) / Math.max(0.001, bar.parts.reduce((sum, { value }) => sum + value, 0)));
  return (
    <>
      <ul className="legend">{names.map(({ name, series }) => <li key={name}><span><i className={`series-${series}`} />{name}</span></li>)}</ul>
      <ul className="stacks" onPointerLeave={() => setNow(undefined)}>
        {bars.map((bar) => (
          <li key={bar.key}>
            <span title={bar.label}>{bar.label}</span>
            <span className="stack">
              {bar.parts.filter(({ value }) => value > 0).map((part) => (
                <button key={part.name} type="button" className={`series-${part.series}`} style={{ width: `${(100 * part.value) / most}%` }} aria-label={`${bar.label}, ${part.name}: ${format(part.value)}, ${share({ bar, part })}%`}
                  onPointerEnter={() => setNow({ bar, part })} onFocus={() => setNow({ bar, part })} onBlur={() => setNow(undefined)} onClick={() => setNow({ bar, part })} />
              ))}
            </span>
            <b>{bar.end}</b>
          </li>
        ))}
      </ul>
      <p className="small muted" aria-hidden="true">{now ? `${now.bar.label}, ${now.part.name}: ${format(now.part.value)} (${share(now)}%)` : 'Move over a bar for its parts.'}</p>
    </>
  );
}

export interface Column { key: string; about: string; parts: Part[] }
const MOST_COLUMN = 24;

/** One column for each event, from the oldest to the newest. */
export function Columns({ columns, format }: { columns: Column[]; format: (value: number) => string }) {
  const [now, setNow] = useState<Column>();
  const steps = ticks(Math.max(0, ...columns.map(({ parts }) => parts.reduce((sum, { value }) => sum + value, 0))));
  const high = steps.at(-1) ?? 1, slot = PLOT.width / Math.max(1, columns.length), width = Math.min(MOST_COLUMN, slot * 0.7);
  const height = (value: number) => (PLOT.height * value) / high;
  const names = (columns[0]?.parts ?? []).map(({ name, series }) => ({ name, series }));
  return (
    <>
      <ul className="legend">{names.map(({ name, series }) => <li key={name}><span><i className={`series-${series}`} />{name} {now && <b>{format(now.parts.find((part) => part.name === name)?.value ?? 0)}</b>}</span></li>)}</ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="One column for each time" onPointerLeave={() => setNow(undefined)}>
        {steps.map((step) => (
          <g key={step}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom - height(step)} y2={H - PAD.bottom - height(step)} />
            <text x={PAD.left - 6} y={H - PAD.bottom - height(step) + 4} textAnchor="end">{format(step)}</text>
          </g>
        ))}
        {columns.map((column, i) => {
          const left = PAD.left + slot * (i + 0.5) - width / 2;
          let base = H - PAD.bottom;
          return (
            <g key={column.key} role="img" tabIndex={0} aria-label={`${column.about}: ${column.parts.map(({ name, value }) => `${name} ${format(value)}`).join(', ')}`} className={now?.key === column.key ? 'now' : undefined}
              onPointerEnter={() => setNow(column)} onPointerDown={() => setNow(column)} onFocus={() => setNow(column)} onBlur={() => setNow(undefined)}>
              <rect className="target" x={PAD.left + slot * i} y={PAD.top} width={slot} height={PLOT.height} />
              {column.parts.map(({ name, series, value }, n) => {
                const tall = Math.max(0, height(value) - (n === 0 ? 0 : 2));
                base -= height(value);
                return <rect key={name} className={`series-${series}`} x={left} y={base} width={width} height={tall} rx={n === column.parts.length - 1 ? 4 : 0} />;
              })}
            </g>
          );
        })}
      </svg>
      <p className="small muted" aria-hidden="true">{now?.about ?? 'Move over a column to see when it was.'}</p>
    </>
  );
}
