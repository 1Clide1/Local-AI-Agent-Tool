import { useEffect, useState } from 'react';

const SAMPLES = 40;
const COMMON_RATES = [60, 75, 90, 100, 120, 144, 165, 180, 240, 360];
/** Below this share of the wished rate, an animation visibly stutters. */
const TOO_SLOW = 0.7;
const CHECK_MS = 3000;
/** The first moments are slow on every computer, because pictures and shaders are prepared. */
const WARM_UP_MS = 1500;

let measured: Promise<number> | undefined;

/** The monitor's refresh rate. Browsers do not tell it, but they draw exactly once per refresh. */
export function refreshRate(): Promise<number> {
  measured ??= new Promise((resolve) => {
    const times: number[] = [];
    const sample = (now: number) => {
      times.push(now);
      if (times.length <= SAMPLES) return void requestAnimationFrame(sample);
      const gaps = times.slice(1).map((t, i) => t - (times[i] ?? t)).sort((a, b) => a - b);
      const rate = 1000 / (gaps[SAMPLES / 2] ?? 1000 / 60); // the median ignores hiccups
      resolve(COMMON_RATES.reduce((best, r) => (Math.abs(r - rate) < Math.abs(best - rate) ? r : best)));
    };
    requestAnimationFrame(sample);
  });
  return measured;
}

export function useRefreshRate(): number | undefined {
  const [rate, setRate] = useState<number>();
  useEffect(() => void refreshRate().then(setRate), []);
  return rate;
}

/**
 * The rate closest to `fps` at which every picture stays for the same number of refreshes. Uneven steps look like stutter: 60 on a
 * screen with 144 Hz would alternate between 2 and 3 refreshes, and 72 does not.
 */
export const evenRate = (fps: number, monitor: number): number => monitor / Math.max(1, Math.round(monitor / fps));

/** Decides for each screen refresh whether it is time for the next picture. */
export function limiter(fps: number): (now: number) => boolean {
  const gap = 1000 / fps;
  let next = 0;
  return (now) => {
    if (now < next - 1) return false;
    // Keeps the rhythm, but does not try to catch up after a pause.
    next = Math.max(next + gap, now);
    return true;
  };
}

/** Watches the pictures that were really drawn, and reports once if they come much too slowly. */
export function slownessCheck(fps: number, onSlow: () => void): (now: number) => void {
  let start: number | undefined;
  let last = 0;
  let frames = 0;
  let isDone = false;
  return (now) => {
    if (isDone) return;
    // The window was hidden, so the time does not count.
    if (start === undefined || now - last > 1000) {
      start = now + WARM_UP_MS;
      frames = 0;
    }
    last = now;
    if (now < start) return;
    frames++;
    if (now - start < CHECK_MS) return;
    if ((frames - 1) / ((now - start) / 1000) < fps * TOO_SLOW) {
      isDone = true;
      onSlow();
    }
    start = now;
    frames = 1;
  };
}
