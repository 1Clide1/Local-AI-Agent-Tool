/**
 * Turns an ordinary voice into an original cartoon character: a tiny villain with a gravelly throat and a very small body. It is made only
 * with sound effects, and is nobody's real voice.
 */

/** A small body makes every sound of the mouth higher. The voice model speaks slower to make up for it. */
export const SMALLER = 1.16;
export const VILLAIN_SPEED = 0.9;
/** The rattle of the throat, in times per second. A little unsteady, or it would sound like a machine. */
const GROWL_HZ = 58;
const GROWL = 0.42;
const DRIVE = 2.4;
const LOUDNESS = 0.16;

/** Reads the sound faster, which makes it higher and shorter. */
function shrink(samples: Float32Array, factor: number): Float32Array {
  return Float32Array.from({ length: Math.floor(samples.length / factor) }, (_, i) => {
    const at = i * factor;
    const low = Math.floor(at);
    const a = samples[low] ?? 0;
    return a + ((samples[low + 1] ?? a) - a) * (at - low);
  });
}

/** A filter with two poles (Robert Bristow-Johnson's formulas): lifts what lies around a pitch, or cuts everything below it. */
function filter(samples: Float32Array, rate: number, kind: 'peak' | 'highpass', hz: number, q: number, gainDb = 0): Float32Array {
  const w = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const gain = 10 ** (gainDb / 40);
  const [b0, b1, b2, a0, a1, a2] = kind === 'peak'
    ? [1 + alpha * gain, -2 * cos, 1 - alpha * gain, 1 + alpha / gain, -2 * cos, 1 - alpha / gain] as const
    : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha] as const;
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return samples.map((x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  });
}

export function toVillain(samples: Float32Array, rate: number): Float32Array {
  // Pinched and nasal: less chest, more nose and teeth.
  const small = filter(filter(filter(shrink(samples, SMALLER), rate, 'highpass', 190, 0.8), rate, 'peak', 1_250, 1.4, 7), rate, 'peak', 2_900, 1.6, 4);
  let phase = 0;
  const rough = small.map((x, i) => {
    const wobble = 1 + 0.12 * Math.sin((2 * Math.PI * 3.1 * i) / rate) + 0.07 * Math.sin((2 * Math.PI * 7.7 * i) / rate);
    phase += (2 * Math.PI * GROWL_HZ * wobble) / rate;
    // A sharp pulse sounds like a throat, and a soft wave only like an old radio.
    const rattle = 1 - GROWL * (0.5 + 0.5 * Math.sin(phase)) ** 2.2;
    return Math.tanh(x * rattle * DRIVE);
  });
  const strength = Math.sqrt(rough.reduce((sum, x) => sum + x * x, 0) / Math.max(1, rough.length));
  const louder = strength > 0 ? Math.min(3, LOUDNESS / strength) : 1;
  return rough.map((x) => Math.max(-0.97, Math.min(0.97, x * louder)));
}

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
