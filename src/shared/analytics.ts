/** Where a request was made. Both share one memory. */
export type Section = 'chat' | 'agents';

/** Where a model was put when it was started. */
export interface ModelLoad {
  modelId: string;
  at: string;
  /** How long the start took. */
  seconds: number;
  contextTokens: number;
  /** What the engine took on the graphics card, with the conversation. Unknown without an NVIDIA card. */
  cardGb?: number;
  /** The part of the model that lies in the RAM, and the one that is only read from the drive when it is needed. */
  ramGb: number;
  ssdGb: number;
  limitsPower: boolean;
}

/** How the requests of one day or of one model went. Times are averages of those that came to an end. */
export interface RequestSums {
  section: Section;
  requests: number;
  /** Until the first sign of the model, and until the end, without the time that it waited for the user. */
  firstSeconds?: number;
  seconds?: number;
  tokensPerSecond?: number;
  tokensWritten: number;
  /** What the model read anew, and what it still knew from the step before. */
  tokensRead: number;
  tokensReused: number;
}

/** One time that older messages were summarised. */
export interface Compression {
  modelId: string;
  section: Section;
  at: string;
  before: number;
  after: number;
  seconds: number;
}

/** How busy the computer was while a model worked, in percent. */
export interface LoadSample {
  at: string;
  cardMemory?: number;
  cardBusy?: number;
  ram: number;
  processor: number;
}

export interface AnalyticsReport {
  /** The latest starts, the newest first. */
  loads: ModelLoad[];
  days: (RequestSums & { day: string })[];
  models: (RequestSums & { modelId: string })[];
  compressions: Compression[];
  samples: LoadSample[];
  memory: { isOn: boolean; notes: number; rules: number; chats: number; agents: number; kilobytes: number };
  /** The newest long coding session of each model, from the Agents section. */
  longCoding: { modelId: string; isRight: boolean; seconds: number; at: string }[];
}

export const PERIODS = [7, 30, 365] as const;

/** Several days or models as one. An average counts as often as there were requests. */
export function sumUp(rows: RequestSums[]): Omit<RequestSums, 'section'> {
  const total = (key: 'requests' | 'tokensWritten' | 'tokensRead' | 'tokensReused') => rows.reduce((sum, row) => sum + row[key], 0);
  const average = (key: 'firstSeconds' | 'seconds' | 'tokensPerSecond') => {
    const known = rows.flatMap((row) => (row[key] === undefined ? [] : [{ value: row[key], times: row.requests }]));
    const times = known.reduce((sum, row) => sum + row.times, 0);
    return times === 0 ? {} : { [key]: known.reduce((sum, row) => sum + row.value * row.times, 0) / times };
  };
  return { requests: total('requests'), tokensWritten: total('tokensWritten'), tokensRead: total('tokensRead'), tokensReused: total('tokensReused'), ...average('firstSeconds'), ...average('seconds'), ...average('tokensPerSecond') };
}

/** How much of all tokens the model still knew from the step before, in percent. */
export const reusedShare = ({ tokensRead, tokensReused, tokensWritten }: Pick<RequestSums, 'tokensRead' | 'tokensReused' | 'tokensWritten'>): number =>
  Math.round((100 * tokensReused) / Math.max(1, tokensRead + tokensReused + tokensWritten));

export const durationText = (seconds: number): string =>
  seconds < 10 ? `${Number(seconds.toFixed(1))} s` : seconds < 120 ? `${Math.round(seconds)} s` : seconds < 7_200 ? `${Math.round(seconds / 60)} min` : `${Number((seconds / 3_600).toFixed(1))} h`;

/** Short enough for an axis: 950, 12K, 3.4M, 1.2B. */
export const countText = (count: number): string =>
  count < 999.5 ? String(Math.round(count)) : count < 999_500 ? `${Number((count / 1_000).toFixed(count < 10_000 ? 1 : 0))}K` : count < 999_950_000 ? `${Number((count / 1_000_000).toFixed(1))}M` : `${Number((count / 1_000_000_000).toFixed(1))}B`;
