import type { ModelInfo, Speed } from './types.js';

export const SPEED_WORDS: Record<Speed, string> = { fast: 'Fast', medium: 'Medium speed', slow: 'Slow' };
export const TOO_SLOW = 'Too slow for this computer. Better not download it.';

const SHORT_CONTEXT = 49_152;
/** Models below this size know less and lose track sooner. */
const SMALL_GB = 4;

type Facts = Pick<ModelInfo, 'id' | 'sizeGb' | 'fitsGpu' | 'defaultContext' | 'speed' | 'tokensPerSecond'>;

/** What speaks against a model on this computer, in a few words. Every model has something. */
export function drawbacksOf({ sizeGb, fitsGpu, defaultContext, speed }: Facts): string {
  const list = [
    ...(speed === 'slow' ? ['too slow for longer answers'] : []),
    ...(!fitsGpu ? [`needs about ${Math.round(sizeGb)} GB of memory, so close other programs`] : []),
    ...(defaultContext <= SHORT_CONTEXT ? ['remembers less of long chats'] : []),
    ...(sizeGb < SMALL_GB ? ['makes more mistakes on hard tasks'] : []),
  ];
  const text = (list.length > 0 ? list : ['less capable than the largest models']).join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** The quickest installed model, and the most capable one that is not slow. Only worth saying if there is a choice. */
export function bestOf(models: Facts[]): { quickest?: string; best?: string } {
  if (models.length < 2) return {};
  const quickest = models.toSorted((a, b) => b.tokensPerSecond - a.tokensPerSecond)[0]?.id;
  const best = models.filter((m) => m.speed !== 'slow').toSorted((a, b) => b.sizeGb - a.sizeGb)[0]?.id;
  return { ...(quickest ? { quickest } : {}), ...(best && best !== quickest ? { best } : {}) };
}

/** A default model should keep up with reading, and remember a long chat. */
const COMFORTABLE_TOKENS = 50;
const LARGE_CONTEXT = 65_536;
/** Slower than that is no default, and this slow only with a very large context in return. */
const LEAST_TOKENS = 40;
const VERY_LARGE_CONTEXT = 131_072;

interface Candidate {
  id: string;
  sizeGb: number;
  context: number;
  tokensPerSecond: number;
}

/**
 * The model to start with until the user picks one: the most capable that is quick and has a large context, or else one that is
 * a bit slower and remembers even more. If there is none, the quickest.
 */
export function defaultModel<T extends Candidate>(models: T[]): T | undefined {
  const byPower = models.toSorted((a, b) => b.sizeGb - a.sizeGb);
  return byPower.find((m) => m.tokensPerSecond >= COMFORTABLE_TOKENS && m.context >= LARGE_CONTEXT)
    ?? byPower.find((m) => m.tokensPerSecond >= LEAST_TOKENS && m.context >= VERY_LARGE_CONTEXT)
    ?? models.toSorted((a, b) => b.tokensPerSecond - a.tokensPerSecond)[0];
}

/**
 * A more capable installed model for the agents, if the current one is small. Measured with the same job for the whole team: Qwen 4
 * finished in 169 seconds at the first try, and Qwen 3.5 4B had not finished after 260, although it writes six times as much.
 */
export function betterForAgents(models: Facts[], current?: string): string | undefined {
  const now = models.find((m) => m.id === current);
  if (now && now.sizeGb >= SMALL_GB) return undefined;
  const best = models.filter((m) => m.speed !== 'slow' && m.sizeGb > SMALL_GB && m.tokensPerSecond >= LEAST_TOKENS / 2 && m.defaultContext > SHORT_CONTEXT);
  // Among the capable ones, the quicker one wins. More size alone does not help.
  return best.toSorted((a, b) => b.tokensPerSecond - a.tokensPerSecond)[0]?.id;
}
