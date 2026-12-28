import { isLowSpec, isSmallEnough } from '../../shared/lowSpec.js';
import { bestInTest, defaultModel } from '../../shared/modelAdvice.js';
import type { ModelInfo, Settings } from '../../shared/types.js';
import { estimateTokens, speedFor } from '../hub/speed.js';
import type { Model } from './models.js';
import { reliabilityOf } from '../statistics.js';
import { measuredSpeed } from './speeds.js';

type Machine = Pick<Settings, 'computer' | 'lowSpec'>;

/** A model for the page, with its speed on this computer. */
export function describeModel({ id, sizeGb, fitsGpu, maxContext, defaultContext, isShared, canUseTools, architecture }: Model, settings: Machine): ModelInfo {
  const measured = measuredSpeed(id);
  const computer = settings.computer ?? { gpuGb: 0, ramGb: 0 };
  const tokensPerSecond = measured ?? estimateTokens({ id, parameters: 0, ...(architecture ? { architecture } : {}) }, sizeGb * 1024 ** 3, { ...computer, isLowSpec: isLowSpec(settings) });
  return { id, sizeGb, fitsGpu, maxContext, defaultContext, isShared, canUseTools, tokensPerSecond, isMeasured: measured !== undefined, reliability: reliabilityOf(id), speed: speedFor(tokensPerSecond) };
}

/** The model for a new message: the one that the user used last, or else the best default for this computer. */
export function modelToUse(all: Model[], settings: Machine & Pick<Settings, 'lastModel' | 'speedWish'>): Model | undefined {
  const last = all.find((m) => m.id === settings.lastModel);
  if (last) return last;
  const small = all.filter((m) => isSmallEnough(m, settings));
  // If there is nothing small, the user decides about the large ones.
  const models = small.length > 0 ? small : all;
  const tested = isLowSpec(settings) ? undefined : bestInTest(models, settings.computer ?? { gpuGb: 0, ramGb: 0 }, settings.speedWish);
  if (tested) return tested;
  const best = defaultModel(models.map((m) => ({ ...describeModel(m, settings), context: m.defaultContext })), settings.speedWish);
  return models.find((m) => m.id === best?.id);
}
