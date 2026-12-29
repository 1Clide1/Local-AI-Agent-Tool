import { chanceOf, type Reliability } from './reliability.js';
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

/** A default model should remember a long chat. */
const LARGE_CONTEXT = 65_536;
/** Slower than that is no default. */
const LEAST_TOKENS = 40;
/** Quicker than that makes no difference for somebody who reads along. */
const QUICK_TOKENS = 80;

/** The most capable model that reaches a speed. */
function modelForSpeed<T extends Pick<ModelInfo, 'sizeGb' | 'tokensPerSecond'>>(models: T[], wish: number): T | undefined {
  return models.filter((m) => m.tokensPerSecond >= wish).toSorted((a, b) => b.sizeGb - a.sizeGb)[0];
}

interface Candidate {
  id: string;
  sizeGb: number;
  context: number;
  tokensPerSecond: number;
}

/** Models that did best in the whole test on a computer like the one that the app is made for, although others write faster. */
const BEST_IN_TEST = /^Qwen4-35B-A3B/i;
/** The default for the chat on the computer that the app is made for. */
export const bestInTest = <T extends { id: string }>(models: T[], { gpuGb, ramGb }: { gpuGb: number; ramGb: number }): T | undefined =>
  gpuGb >= 7.5 && ramGb >= 30 ? models.find(({ id }) => BEST_IN_TEST.test(id)) : undefined;

/**
 * The model to start with until the user picks one: the quickest that remembers a long chat. Where several are quick enough, the most
 * capable of them.
 */
export function defaultModel<T extends Candidate>(models: T[]): T | undefined {
  const large = models.filter((m) => m.context >= LARGE_CONTEXT && m.tokensPerSecond >= LEAST_TOKENS);
  const quick = modelForSpeed(large, QUICK_TOKENS);
  return quick ?? (large.length > 0 ? large : models).toSorted((a, b) => b.tokensPerSecond - a.tokensPerSecond)[0];
}

const BIG_GB = 10;
/** How a model performs on this computer: numbers, what it is good for, and what speaks against it. */
export function performanceOf(model: Facts & Pick<ModelInfo, 'isMeasured'>): { facts: string[]; goodFor: string; drawback: string } {
  const { sizeGb, fitsGpu, defaultContext, tokensPerSecond, isMeasured, speed } = model;
  const goodFor = sizeGb >= BIG_GB
    ? speed === 'slow' || tokensPerSecond < LEAST_CODING ? 'For hard tasks when time does not matter.' : 'The best results, and the choice for building software and long work.'
    : fitsGpu && defaultContext >= LARGE_CONTEXT ? 'Quick answers, websites, and several agents at the same time.'
      : /coder/i.test(model.id) ? 'Short coding tasks.' : 'Quick answers in short chats.';
  return { facts: [`${isMeasured ? '' : 'about '}${tokensPerSecond} tokens per second`, `remembers ${defaultContext / 1024}K`, `${sizeGb.toFixed(1)} GB`], goodFor, drawback: drawbacksOf(model) };
}
/** Slower than that, a long session takes forever. */
const LEAST_CODING = 30;

/** All models, with the one that the app would choose first and the quickest next. */
export function byDefault<T extends Omit<Candidate, 'context'> & { defaultContext: number }>(models: T[]): T[] {
  const first = defaultModel(models.map((m) => ({ id: m.id, sizeGb: m.sizeGb, tokensPerSecond: m.tokensPerSecond, context: m.defaultContext })))?.id;
  return models.toSorted((a, b) => Number(b.id === first) - Number(a.id === first) || b.tokensPerSecond - a.tokensPerSecond);
}

/** At this speed, a model gets half of the points for speed. Above 80, more makes little difference for somebody who reads along. */
const HALF_SPEED = 20;
/**
 * How well a model suits a computer: how often it is right, and how quickly it writes there. Being right counts double, because a quick
 * mistake costs more time than a slow answer. A model that nobody tested counts as a coin toss.
 */
export const scoreOf = ({ reliability, tokensPerSecond }: { reliability: Reliability; tokensPerSecond: number }): number =>
  (chanceOf(reliability) ** 2 * tokensPerSecond) / (tokensPerSecond + HALF_SPEED);

/** The best models for a computer first. The one that did best in long work on a strong computer leads there. */
export function bestFirst<T extends { modelId: string; reliability: Reliability; tokensPerSecond: number }>(models: T[], computer: { gpuGb: number; ramGb: number }): T[] {
  const leader = bestInTest(models.map(({ modelId }) => ({ id: modelId })), computer)?.id;
  return models.toSorted((a, b) => Number(b.modelId === leader) - Number(a.modelId === leader) || scoreOf(b) - scoreOf(a));
}
