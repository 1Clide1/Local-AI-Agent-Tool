const QUIET = 0.008;
const FADE_S = 0.008;
/**
 * Cuts the silence at both ends, because the app adds the pauses itself, and fades the ends, so that no sentence begins or ends with a click.
 */
export function trimSilence(samples: Float32Array, rate: number): Float32Array {
  const isLoud = (x: number) => Math.abs(x) > QUIET;
  const first = samples.findIndex(isLoud);
  if (first < 0) return samples.slice(0, 1);
  const room = Math.round(rate * 0.03);
  const part = samples.slice(Math.max(0, first - room), Math.min(samples.length, samples.findLastIndex(isLoud) + room * 2));
  const fade = Math.min(Math.floor(part.length / 2), Math.round(rate * FADE_S));
  for (let i = 0; i < fade; i++) {
    part[i] = (part[i] ?? 0) * (i / fade);
    part[part.length - 1 - i] = (part[part.length - 1 - i] ?? 0) * (i / fade);
  }
  return part;
}
