import { z } from 'zod';
import { money, percent, type MarketChart } from '../../shared/market.js';
import { download } from '../web/fetcher.js';

/** The open data of DEX Screener needs no login and no key. It allows 300 of these requests per minute, and this needs two. */
const API = 'https://api.dexscreener.com';
export const COIN_SOURCE = 'https://dexscreener.com/';
/** So many fit into one request. */
const MOST_COINS = 30;
const LISTS = { trending: '/token-boosts/top/v1', new: '/token-profiles/latest/v1' } as const;
export type CoinList = keyof typeof LISTS;
const TITLES: Record<CoinList, string> = { trending: 'Trending', new: 'New' };
const HOUR_S = 3_600;
const FIVE_MINUTES_S = 300;

const listed = z.array(z.object({ chainId: z.string(), tokenAddress: z.string().regex(/^\w{20,80}$/) }));
const pairs = z.array(z.object({
  baseToken: z.object({ address: z.string(), symbol: z.string() }),
  marketCap: z.number().optional(),
  priceChange: z.object({ m5: z.number().optional(), h1: z.number().optional(), h24: z.number().optional() }).optional(),
}));

export interface Coin {
  name: string;
  marketCap: number;
  /** Price changes in percent. */
  minutes?: number;
  hour?: number;
  day?: number;
}

/** Names come from whoever made the coin, so only plain signs stay. */
const plain = (symbol: string): string => symbol.replace(/[^\p{L}\p{N}$._-]/gu, '').slice(0, 16) || 'unnamed';

/** The coins of an answer. A coin can have several markets, and the first is the largest. */
export function coinsOf(answer: unknown): Coin[] {
  const seen = new Map<string, Coin>();
  for (const { baseToken, marketCap, priceChange: { m5, h1, h24 } = {} } of pairs.parse(answer)) {
    if (seen.has(baseToken.address) || !marketCap) continue;
    seen.set(baseToken.address, { name: plain(baseToken.symbol), marketCap, ...(m5 === undefined ? {} : { minutes: m5 }), ...(h1 === undefined ? {} : { hour: h1 }), ...(h24 === undefined ? {} : { day: h24 }) });
  }
  return [...seen.values()];
}

/** What it was worth before a change in percent. */
const before = (now: number, change: number): number => now / (1 + Math.max(change, -99.9) / 100);

/** The last hour for the graphs, worked out from the changes that the source names. */
export function chartOf(coins: Coin[], section: string): MarketChart {
  return {
    source: COIN_SOURCE, label: 'MC',
    rows: coins.filter(({ hour }) => hour !== undefined).map(({ name, marketCap, minutes, hour = 0 }) => ({
      name, section, points: [[0, before(marketCap, hour)], ...(minutes === undefined ? [] : [[HOUR_S - FIVE_MINUTES_S, before(marketCap, minutes)] as [number, number]]), [HOUR_S, marketCap]],
    })),
  };
}

const list = (coins: Coin[], show: (coin: Coin) => string, count = 8): string => coins.slice(0, count).map((coin, i) => `${i + 1}. ${coin.name}: ${show(coin)}`).join('\n');

/** Rankings that a model only has to pass on. */
export function describeCoins(coins: Coin[], title: string, chain: string): string {
  const by = (key: 'minutes' | 'hour' | 'day') => coins.filter((coin) => (coin[key] ?? 0) > 0).toSorted((a, b) => (b[key] ?? 0) - (a[key] ?? 0));
  const [hour, minutes, day] = [by('hour'), by('minutes'), by('day')];
  const top = hour[0];
  const all = ({ marketCap, minutes: m, hour: h, day: d }: Coin) => `market cap ${money(marketCap)}${m === undefined ? '' : `, 5 minutes ${percent(m)}`}${h === undefined ? '' : `, hour ${percent(h)}`}${d === undefined ? '' : `, day ${percent(d)}`}`;
  return [
    `${coins.length} coins from the list "${title}" on ${chain}, from DEX Screener.`,
    top ? `Highest mover of the last hour: ${top.name} with ${percent(top.hour ?? 0)}.` : 'Nothing rose in the last hour.',
    `Rising the most in the last hour:\n${list(hour, all) || 'none'}`,
    `Rising the most in the last 5 minutes:\n${list(minutes, ({ minutes: m = 0 }) => percent(m), 5) || 'none'}`,
    `Rising the most in the last day:\n${list(day, ({ day: d = 0 }) => percent(d), 5) || 'none'}`,
    `Largest market caps:\n${list(coins.toSorted((a, b) => b.marketCap - a.marketCap), ({ marketCap }) => money(marketCap))}`,
  ].join('\n\n');
}

/** Looks up coins with their market caps and price changes. */
export async function lookUpCoins(which: CoinList, chain: string, signal: AbortSignal): Promise<{ text: string; chart?: MarketChart }> {
  const json = async (path: string): Promise<unknown> => JSON.parse((await download(`${API}${path}`, signal)).body);
  const found = listed.parse(await json(LISTS[which])).filter(({ chainId }) => chainId === chain);
  const addresses = [...new Set(found.map(({ tokenAddress }) => tokenAddress))].slice(0, MOST_COINS);
  if (addresses.length === 0) return { text: `There are no ${which} coins on ${chain} right now. Try "solana", "base", "bsc" or "ethereum".` };
  const coins = coinsOf(await json(`/tokens/v1/${chain}/${addresses.join(',')}`));
  const chart = chartOf(coins, TITLES[which]);
  return { text: describeCoins(coins, TITLES[which], chain), ...(chart.rows.length > 0 ? { chart } : {}) };
}
