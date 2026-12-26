/** One entry of a watched list, such as a coin, and how its value went. */
export interface MarketRow {
  name: string;
  /** Heading of its list on the page. */
  section: string;
  /** Seconds since the start, and the value at that time. */
  points: [seconds: number, value: number][];
}

/** What the agents saw while they watched a page. */
export interface MarketChart {
  /** Address of the page. */
  source: string;
  /** What the values are called on the page, such as MC. */
  label: string;
  rows: MarketRow[];
}

const first = ({ points }: MarketRow): number => points[0]?.[1] ?? 0;
export const latest = ({ points }: MarketRow): number => points.at(-1)?.[1] ?? 0;
/** Change since the start in percent. */
export const changeOf = (row: MarketRow, value = latest(row)): number => (first(row) > 0 ? (value / first(row) - 1) * 100 : 0);

export const risers = (rows: MarketRow[], count: number): MarketRow[] => rows.filter((row) => changeOf(row) > 0).toSorted((a, b) => changeOf(b) - changeOf(a)).slice(0, count);
export const largest = (rows: MarketRow[], count: number): MarketRow[] => rows.toSorted((a, b) => latest(b) - latest(a)).slice(0, count);

const keyOf = ({ section, name }: MarketRow): string => `${section}|${name}`;

/** Several sub-agents watch lists of the same page. Their results belong into one picture. */
export function mergeCharts(old: MarketChart, next: MarketChart): MarketChart {
  return { ...next, rows: [...new Map([...old.rows, ...next.rows].map((row) => [keyOf(row), row])).values()] };
}

/** Such as $12.4K. */
export function money(value: number): string {
  const [size, sign] = value >= 1e9 ? [1e9, 'B'] : value >= 1e6 ? [1e6, 'M'] : value >= 1e3 ? [1e3, 'K'] : [1, ''];
  const short = value / size;
  return `$${short >= 100 ? short.toFixed(0) : short >= 1 ? short.toFixed(1) : short.toPrecision(2)}${sign}`;
}
export const percent = (value: number): string => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
