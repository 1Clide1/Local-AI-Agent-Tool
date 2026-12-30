import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { isBackgroundStill, pieces, sceneFps } from './effects.js';
import { limiter, refreshRate, slownessCheck } from './frameRate.js';
import { COLUMN, Snow, type Ball, type Block, type Hand, type Pile, type Surface } from './snow.js';

const FLAKES = 130;
/** What snow stays on: the box for messages and goals, and the buttons with ideas. */
const EDGES = '.composer .box, form.goal textarea, .welcome .ideas button, .welcome .examples button';
/** Model cards on the start screen. Snow that comes close to them breaks and leaves. */
const CARDS = '.models button';
const MOST_EDGES = 8;
const MOST_CARDS = 24;
/** Quick enough that the snow never lies in the wrong place for long when the page changes. */
const LOOK_MS = 90;
/** Drawn finer on sharp screens, but not finer than anyone can see. */
const MOST_PIXELS = 1.5;

interface Props {
  fps: number;
  onSlow: () => void;
}

function drawPile(pen: CanvasRenderingContext2D, { at, heights }: Pile, shade: string): void {
  if (heights.every((h) => h < 0.3)) return;
  pen.beginPath();
  pen.moveTo(at.left, at.top + 1);
  pen.lineTo(at.left, at.top - (heights[0] ?? 0));
  // Curves through the middle between two columns look soft without more columns.
  for (let i = 1; i < heights.length; i++) {
    const x = at.left + i * COLUMN;
    const y = at.top - (heights[i] ?? 0);
    const before = at.top - (heights[i - 1] ?? 0);
    pen.quadraticCurveTo(x - COLUMN, before, x - COLUMN / 2, (before + y) / 2);
  }
  pen.lineTo(at.left + at.width, at.top - (heights.at(-1) ?? 0));
  pen.lineTo(at.left + at.width, at.top + 1);
  pen.closePath();
  const light = pen.createLinearGradient(0, at.top - 34, 0, at.top + 1);
  light.addColorStop(0, '#ffffff');
  light.addColorStop(1, '#c9dafa');
  pen.fillStyle = light;
  pen.fill();
  pen.strokeStyle = shade;
  pen.lineWidth = 1;
  pen.stroke();
}

function drawBall(pen: CanvasRenderingContext2D, { x, y, r, angle }: Ball, shade: string): void {
  const light = pen.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  light.addColorStop(0, '#ffffff');
  light.addColorStop(1, '#b9cdf3');
  pen.fillStyle = light;
  pen.beginPath();
  pen.arc(x, y, r, 0, 7);
  pen.fill();
  pen.strokeStyle = shade;
  pen.stroke();
  // Two small dents show that it rolls.
  pen.fillStyle = '#a9c0ea';
  for (const [turn, far] of [[0, 0.55], [2.4, 0.35]] as const) {
    pen.beginPath();
    pen.arc(x + Math.cos(angle + turn) * r * far, y + Math.sin(angle + turn) * r * far, Math.max(0.8, r * 0.13), 0, 7);
    pen.fill();
  }
}

/**
 * Snow that falls behind the text, stays on the message box, breaks on the model cards, and can be rolled into balls or thrown with the mouse. It is drawn in two
 * flat layers inside the main area, so the graphics card has next to nothing to do, and nothing of it can reach the sidebar.
 */
export default function SnowScene({ fps, onSlow }: Props) {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const main = document.querySelector<HTMLElement>('.main');
  useEffect(() => {
    const layers = [back.current, front.current].flatMap((canvas) => (canvas ? [canvas] : []));
    const [far, near] = layers.map((canvas) => canvas.getContext('2d'));
    if (!main || !far || !near) return;
    const snow = new Snow(main.clientWidth, main.clientHeight, pieces(FLAKES));
    const isLight = document.documentElement.dataset.theme === 'light';
    const flakeColor = isLight ? '#9db6e6' : '#f4f8ff';
    const shade = isLight ? '#9fb7e4' : '#e3ecff';
    let place = main.getBoundingClientRect();
    const look = () => {
      place = main.getBoundingClientRect();
      const scale = Math.min(devicePixelRatio, MOST_PIXELS);
      if (snow.width !== place.width || snow.height !== place.height || layers[0]?.width !== Math.round(place.width * scale)) {
        Object.assign(snow, { width: place.width, height: place.height });
        for (const canvas of layers) {
          canvas.width = Math.round(place.width * scale);
          canvas.height = Math.round(place.height * scale);
          canvas.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0);
        }
      }
      const edges = [...main.querySelectorAll<HTMLElement>(EDGES)].slice(0, MOST_EDGES).map((element): Surface => {
        const { left, top, width } = element.getBoundingClientRect();
        // Not on the round corners.
        return { left: left - place.left + 6, top: top - place.top, width: width - 12 };
      });
      snow.setSurfaces(edges.filter(({ width }) => width > 30));
      const cards = [...main.querySelectorAll<HTMLElement>(CARDS)].slice(0, MOST_CARDS).map((element): Block => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return { left: left - place.left, top: top - place.top, width, height };
      });
      snow.setBlocks(cards.filter(({ width, height }) => width > 30 && height > 20));
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    let hand: Hand | undefined;
    let movedAt = 0;
    const onMove = (e: PointerEvent) => {
      const x = e.clientX - place.left;
      const y = e.clientY - place.top;
      const seconds = Math.max(0.004, (e.timeStamp - movedAt) / 1000);
      movedAt = e.timeStamp;
      // Over the sidebar there is no snow to touch.
      if (x < 0 || y < 0 || x > place.width) hand = undefined;
      else hand = { x, y, vx: hand && seconds < 0.2 ? hand.vx * 0.5 + ((x - hand.x) / seconds) * 0.5 : 0, vy: hand && seconds < 0.2 ? hand.vy * 0.5 + ((y - hand.y) / seconds) * 0.5 : 0 };
    };
    addEventListener('pointermove', onMove, { passive: true });
    let frame = 0;
    let isGone = false;
    let last = 0;
    const start = (rate: number) => {
      const isTime = limiter(rate);
      const check = slownessCheck(rate, onSlow);
      const draw = (now: number) => {
        frame = requestAnimationFrame(draw);
        if ((last > 0 && isBackgroundStill()) || !isTime(now)) return;
        check(now);
        const seconds = Math.min(now - last, 60) / 1000;
        last = now;
        // A mouse that stands still has no speed, although no event says so.
        if (hand && now - movedAt > 60) hand = { ...hand, vx: hand.vx * 0.7, vy: hand.vy * 0.7 };
        snow.step(seconds, hand);
        far.clearRect(0, 0, snow.width, snow.height);
        far.fillStyle = flakeColor;
        for (const { x, y, size } of snow.flakes) {
          far.globalAlpha = 0.3 + size * 0.14;
          far.beginPath();
          far.arc(x, y, size, 0, 7);
          far.fill();
        }
        near.clearRect(0, 0, snow.width, snow.height);
        for (const pile of snow.piles) drawPile(near, pile, shade);
        near.fillStyle = isLight ? '#dfe9ff' : '#ffffff';
        for (const { x, y, size, left } of snow.crumbs) {
          near.globalAlpha = Math.min(1, left * 2);
          near.beginPath();
          near.arc(x, y, size, 0, 7);
          near.fill();
        }
        near.globalAlpha = 1;
        for (const ball of snow.held ? [...snow.balls, snow.held] : snow.balls) drawBall(near, ball, shade);
      };
      frame = requestAnimationFrame(draw);
    };
    void refreshRate().then((monitor) => {
      if (!isGone) start(sceneFps(fps, monitor));
    });
    return () => {
      isGone = true;
      cancelAnimationFrame(frame);
      clearInterval(timer);
      removeEventListener('pointermove', onMove);
    };
  }, [main, fps, onSlow]);
  if (!main) return null;
  return createPortal(<><canvas className="snow back" ref={back} aria-hidden="true" /><canvas className="snow front" ref={front} aria-hidden="true" /></>, main);
}
