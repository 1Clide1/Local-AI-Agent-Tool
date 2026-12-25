import type { Computer, FoundModel } from '../shared/types.js';

const GB = 1024 ** 3;

/** What a speed means on this computer. */
function speedText(speed: FoundModel['speed'], { gpuGb }: Pick<Computer, 'gpuGb'>): string {
  if (speed === 'fast') return gpuGb > 0 ? 'Fast, fits on your graphics card' : 'Fast on this processor';
  if (speed === 'medium') return gpuGb > 0 ? 'Medium speed, shares the work with RAM' : 'Medium speed on this processor';
  return 'Slow, mostly runs from RAM';
}

export const modelName = (repo: string): string => (repo.split('/')[1] ?? repo).replace(/-GGUF$/i, '');

/** Size, speed and, above all, who made the smaller version, with a link to its page on Hugging Face. */
export function ModelFacts({ model, computer }: { model: FoundModel; computer: Pick<Computer, 'gpuGb'> }) {
  const { bytes, speed, quantizedBy, original, page, license, matches } = model;
  return (
    <span className="small muted">
      {(bytes / GB).toFixed(1)} GB. {speedText(speed, computer)}. Quantized by <b>{quantizedBy}</b>{original && ` from ${original}`}.{' '}
      {matches && matches.length > 0 && `Fits “${matches.join(', ')}”. `}
      {license && license !== 'other' && `Licence: ${license}. `}
      <a href={page} target="_blank" rel="noreferrer">See it on Hugging Face</a>
    </span>
  );
}
