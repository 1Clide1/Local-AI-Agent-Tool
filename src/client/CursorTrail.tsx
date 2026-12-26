import { useEffect, useRef } from 'react';
import { effects } from './effects.js';
import { limiter } from './frameRate.js';
import { TRAILS, drawRing, keepVisible, type Ring, type Spot, type TrailKind } from './trails.js';

const FPS = 60;
/** Sharper would cost four times the work on some screens, and nobody sees it on something that moves. */
const MOST_PIXELS = 1.5;
const MOST_SPOTS = 90;

function kindNow(): TrailKind {
  const { classList, dataset } = document.documentElement;
  return classList.contains('terminal') ? 'terminal' : dataset.theme === 'light' ? 'light' : 'dark';
}

/** The colors of the current theme, so that the trail always fits. */
function colorsNow(): string[] {
  const style = getComputedStyle(document.documentElement);
  return ['--accent', '--trail', '--soft'].map((name) => style.getPropertyValue(name).trim());
}

/**
 * The trail behind the mouse, the ring at a click, and the light on buttons under the mouse. It only draws while something is
 * visible, so a resting mouse costs nothing. The cursor itself is drawn by the system, so it never lags behind.
 */
export function CursorTrail({ isOn }: { isOn: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    document.documentElement.classList.toggle('own-cursor', isOn);
    const screen = canvas.current;
    const pen = screen?.getContext('2d');
    if (!isOn || !screen || !pen || !matchMedia('(pointer: fine)').matches) return;
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)');
    const spots: Spot[] = [];
    const rings: Ring[] = [];
    const isTime = limiter(FPS);
    let kind = kindNow();
    let colors = colorsNow();
    let frame = 0;
    const fit = () => {
      const scale = Math.min(devicePixelRatio, MOST_PIXELS);
      screen.width = Math.round(innerWidth * scale);
      screen.height = Math.round(innerHeight * scale);
      pen.setTransform(scale, 0, 0, scale, 0, 0);
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!isTime(now)) return;
      pen.globalCompositeOperation = 'source-over';
      pen.clearRect(0, 0, innerWidth, innerHeight);
      if (!keepVisible(spots, rings, now, TRAILS[kind].lifeMs)) {
        cancelAnimationFrame(frame);
        frame = 0;
        return;
      }
      TRAILS[kind].draw(pen, spots, now, colors);
      for (const ring of rings) drawRing(pen, ring, now, kind, colors[0] ?? '#a884f3');
      pen.globalAlpha = 1;
    };
    const wake = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const LIT = 'button, .field, .found a, .box, textarea, input, select';
      // A field can lie in a box that lights up too.
      for (let target = e.target instanceof Element ? e.target.closest<HTMLElement>(LIT) : null; target; target = target.parentElement?.closest<HTMLElement>(LIT) ?? null) {
        const { left, top } = target.getBoundingClientRect();
        target.style.setProperty('--mx', `${Math.round(e.clientX - left)}px`);
        target.style.setProperty('--my', `${Math.round(e.clientY - top)}px`);
      }
      if (isCalm.matches || effects.isLight) return;
      const last = spots.at(-1);
      if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < TRAILS[kind].step) return;
      spots.push({ x: e.clientX, y: e.clientY, at: e.timeStamp, chance: Math.random() });
      if (spots.length > MOST_SPOTS) spots.shift();
      wake();
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || isCalm.matches) return;
      rings.push({ x: e.clientX, y: e.clientY, at: e.timeStamp });
      wake();
    };
    // Another theme changes the kind of the trail at once.
    const themes = new MutationObserver(() => {
      kind = kindNow();
      colors = colorsNow();
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    fit();
    addEventListener('resize', fit);
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      themes.disconnect();
      removeEventListener('resize', fit);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onDown);
      pen.clearRect(0, 0, innerWidth, innerHeight);
    };
  }, [isOn]);
  return <canvas className="trail" ref={canvas} aria-hidden="true" />;
}
