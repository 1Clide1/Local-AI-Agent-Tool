import { useEffect, useRef } from 'react';
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Points, PointsMaterial } from 'three';
import { MOTIONS } from './calmMotions.js';
import { pieces, sceneFps } from './effects.js';
import { refreshRate } from './frameRate.js';
import { createStage } from './stage.js';
import { must } from '../shared/must.js';

const DOT_PIXELS = 32;

/** A soft round dot. Without it, 3D points are squares. */
function drawDot(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DOT_PIXELS;
  const pen = must(canvas.getContext('2d'), '2D graphics');
  const half = DOT_PIXELS / 2;
  const glow = pen.createRadialGradient(half, half, 0, half, half, half);
  glow.addColorStop(0, 'white');
  glow.addColorStop(0.35, 'rgb(255 255 255 / 70%)');
  glow.addColorStop(1, 'transparent');
  pen.fillStyle = glow;
  pen.fillRect(0, 0, DOT_PIXELS, DOT_PIXELS);
  return new CanvasTexture(canvas);
}

interface Props {
  /** Number of the animation in the list. */
  motion: number;
  /** 0 follows the monitor. */
  fps: number;
  onSlow: () => void;
  onProblem: () => void;
}

/** One of ten quiet animations behind the greeting. All dots are drawn in one go, so it costs less than the holiday pictures. */
export default function CalmScene({ motion, fps, onSlow, onProblem }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const screen = canvas.current;
    if (!screen) return;
    let stage: ReturnType<typeof createStage>;
    try {
      stage = createStage(screen, 12);
    } catch {
      onProblem(); // no 3D graphics here
      return;
    }
    const { dots: most, place } = must(MOTIONS[motion], 'animation');
    const dots = pieces(most);
    const chances = Float32Array.from({ length: dots }, () => Math.random());
    const places = new BufferAttribute(new Float32Array(dots * 3), 3);
    const geometry = new BufferGeometry().setAttribute('position', places);
    const texture = drawDot();
    const color = new Color(getComputedStyle(screen).color);
    const material = new PointsMaterial({ map: texture, color, size: 0.34, transparent: true, opacity: 0.55, depthWrite: false });
    const points = new Points(geometry, material);
    // The dots move all the time, so checking whether they are on screen would use old places.
    points.frustumCulled = false;
    stage.scene.add(points);
    let isGone = false;
    const draw = (seconds: number) => {
      for (let i = 0; i < dots; i++) places.setXYZ(i, ...place(i, i / dots, chances[i] ?? 0, seconds));
      places.needsUpdate = true;
    };
    void refreshRate().then((monitor) => {
      if (!isGone) stage.play(sceneFps(fps, monitor), draw, onSlow);
    });
    return () => {
      isGone = true;
      geometry.dispose();
      material.dispose();
      texture.dispose();
      stage.dispose();
    };
  }, [motion, fps, onSlow, onProblem]);
  return <canvas className="holiday-scene" ref={canvas} aria-hidden="true" />;
}
