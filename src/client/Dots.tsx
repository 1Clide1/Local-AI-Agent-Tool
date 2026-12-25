import { useEffect, useRef } from 'react';
import { effects } from './effects.js';
import { must } from '../shared/must.js';

const COUNT = 5;
/** How long each motion lasts, and how much of that is spent gliding into the next one. */
const MOTION_MS = 3200;
const GLIDE_MS = 700;
/** The model is using the graphics card, so draw no more often than needed. */
const frameMs = () => 1000 / (effects.isLight ? 12 : 30);

interface Dot {
  x: number;
  y: number;
  r: number;
}
/** Where dot `i` is at `t` seconds. The drawing area runs from -20 to 20 both ways. */
type Motion = (i: number, t: number) => Dot;

const turn = (i: number) => (i / COUNT) * Math.PI * 2;

const MOTIONS: Motion[] = [
  // circling
  (i, t) => ({ x: 12 * Math.cos(turn(i) + t * 2.6), y: 12 * Math.sin(turn(i) + t * 2.6), r: 3 }),
  // a wave running through a row
  (i, t) => ({ x: (i - 2) * 8, y: 8 * Math.sin(t * 5 - i * 0.8), r: 2.8 }),
  // breathing in and out while turning slowly
  (i, t) => {
    const reach = 9 + 5 * Math.sin(t * 3.2);
    return { x: reach * Math.cos(turn(i) - t * 0.8), y: reach * Math.sin(turn(i) - t * 0.8), r: 2.2 + reach / 9 };
  },
  // following each other through a figure eight
  (i, t) => {
    const a = t * 2.4 - i * 0.42;
    return { x: 15 * Math.sin(a), y: 8 * Math.sin(2 * a), r: 3.6 - i * 0.4 };
  },
  // one large dot with the others orbiting at different speeds
  (i, t) => {
    if (i === 0) return { x: 0, y: 0, r: 4.5 + 0.8 * Math.sin(t * 4) };
    const a = t * (1.4 + i * 0.5) + i;
    return { x: (8 + i * 2) * Math.cos(a), y: (8 + i * 2) * Math.sin(a), r: 2 };
  },
];

const motionAt = (step: number): Motion => must(MOTIONS[step % MOTIONS.length], 'movement');
const mix = (a: number, b: number, share: number) => a + (b - a) * share;
const ease = (share: number) => share * share * (3 - 2 * share);

/** Position of a dot after `ms`, gliding from one motion into the next. */
export function dotAt(i: number, ms: number): Dot {
  const step = Math.floor(ms / MOTION_MS);
  const current = motionAt(step)(i, ms / 1000);
  const gliding = (ms % MOTION_MS) - (MOTION_MS - GLIDE_MS);
  if (gliding <= 0) return current;
  const next = motionAt(step + 1)(i, ms / 1000);
  const share = ease(gliding / GLIDE_MS);
  return { x: mix(current.x, next.x, share), y: mix(current.y, next.y, share), r: mix(current.r, next.r, share) };
}

/** A few circles that move together and change their motion every few seconds. */
export function Dots({ size }: { size: number }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const circles = [...(svg.current?.querySelectorAll('circle') ?? [])];
    const place = (ms: number) => {
      circles.forEach((circle, i) => {
        const { x, y, r } = dotAt(i, ms);
        circle.setAttribute('cx', x.toFixed(2));
        circle.setAttribute('cy', y.toFixed(2));
        circle.setAttribute('r', r.toFixed(2));
      });
    };
    place(0);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let drawn = 0;
    const started = performance.now();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - drawn < frameMs()) return;
      drawn = now;
      // The time of a frame can lie slightly before the moment this effect ran.
      place(Math.max(0, now - started));
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <svg ref={svg} className="dots" viewBox="-20 -20 40 40" width={size} height={size} aria-hidden="true">
      {Array.from({ length: COUNT }, (_, i) => (
        <circle key={i} />
      ))}
    </svg>
  );
}
