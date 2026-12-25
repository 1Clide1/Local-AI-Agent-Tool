import { formatBytes } from './formatBytes.js';
import { TOO_SLOW } from '../shared/modelAdvice.js';
import type { Computer, FoundModel } from '../shared/types.js';

/** What a speed means on this computer. */
function speedText({ speed, tokensPerSecond }: FoundModel, { gpuGb }: Pick<Computer, 'gpuGb'>): string {
  const place = gpuGb > 0 ? { fast: 'fits on your graphics card', medium: 'quick enough to read along', slow: 'mostly runs from RAM' }[speed] : 'runs on the processor';
  return `${{ fast: 'Fast', medium: 'Medium speed', slow: 'Slow' }[speed]}: about ${tokensPerSecond} tokens per second, ${place}`;
}

export const modelName = (repo: string): string => (repo.split('/')[1] ?? repo).replace(/-GGUF$/i, '');

/** Size, speed and, above all, who made the smaller version, with its ID and a link to its page on Hugging Face. */
export function ModelFacts({ model, computer }: { model: FoundModel; computer: Pick<Computer, 'gpuGb'> }) {
  const { bytes, repo, speed, context, isUntested, quantizedBy, original, page, license, matches } = model;
  return (
    <span className="small muted">
      <span className={`speed ${speed}`}>{speedText(model, computer)}.</span>{speed === 'slow' && <b className="error"> {TOO_SLOW}</b>} {formatBytes(bytes)}. Quantized by <b>{quantizedBy}</b>{original && ` from ${original}`}.{' '}
      {context !== undefined && context > 0 && `Made for up to ${context >= 1024 ** 2 ? `${Math.round(context / 1024 ** 2)}M` : `${Math.round(context / 1024)}K`} tokens of context. `}
      {isUntested && 'This type of model was not tested in the app. '}
      {matches && matches.length > 0 && `Fits “${matches.join(', ')}”. `}
      {license && license !== 'other' && `Licence: ${license}. `}
      Model ID: <a href={page} target="_blank" rel="noreferrer">{repo}</a>
    </span>
  );
}
