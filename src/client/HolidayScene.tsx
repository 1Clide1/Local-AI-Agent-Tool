import { useEffect, useRef } from 'react';
import { CanvasTexture, Sprite, SpriteMaterial } from 'three';
import type { Holiday } from '../shared/greeting.js';
import { refreshRate } from './frameRate.js';
import { createStage } from './stage.js';

const PIECES = 42;
const DEPTH = 14;
/** Half the height that pieces travel, a bit more than what is visible. */
const REACH = 11;
const PICTURE_PIXELS = 64;

/** Draws an emoji on a small canvas, because 3D scenes cannot show text. */
function drawPicture(text: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PICTURE_PIXELS;
  const pen = canvas.getContext('2d')!;
  pen.font = `${PICTURE_PIXELS * 0.72}px "Segoe UI Emoji", "Segoe UI Symbol", sans-serif`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = color;
  pen.fillText(text, PICTURE_PIXELS / 2, PICTURE_PIXELS / 2);
  return new CanvasTexture(canvas);
}

interface Props {
  /** 0 follows the monitor. */
  fps: number;
  onSlow: () => void;
  onProblem: () => void;
}

/** Holiday pictures that drift past at different depths, behind the welcome text. */
export default function HolidayScene({ pictures, motion, fps, onSlow, onProblem }: Holiday & Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = pictures.join(' ');
  useEffect(() => {
    let stage: ReturnType<typeof createStage>;
    try {
      stage = createStage(canvas.current!, 12);
    } catch {
      return onProblem(); // no 3D graphics here
    }
    const color = getComputedStyle(canvas.current!).color;
    const textures = names.split(' ').map((picture) => drawPicture(picture, color));
    const pieces = Array.from({ length: PIECES }, (_, i) => {
      const depth = Math.random();
      const material = new SpriteMaterial({ map: textures[i % textures.length]!, transparent: true, depthWrite: false, opacity: 0.75 - depth * 0.5 });
      const sprite = new Sprite(material);
      const place = { x: (Math.random() - 0.5) * 34, start: Math.random() * 2 * REACH, speed: 0.5 + Math.random() * 0.7, sway: Math.random() * Math.PI * 2 };
      sprite.position.z = -depth * DEPTH;
      sprite.scale.setScalar(0.55 + Math.random() * 0.4);
      stage.scene.add(sprite);
      return { sprite, material, ...place };
    });
    let isGone = false;
    const draw = (seconds: number) => {
      for (const { sprite, material, x, start, speed, sway } of pieces) {
        const way = ((start + seconds * speed) % (2 * REACH)) - REACH;
        sprite.position.y = motion === 'fall' ? -way : way;
        sprite.position.x = x + Math.sin(seconds * 0.6 + sway) * 0.8;
        material.rotation = Math.sin(seconds * 0.5 + sway) * 0.6;
      }
    };
    void refreshRate().then((monitor) => {
      if (!isGone) stage.play(fps === 0 ? monitor : Math.min(fps, monitor), draw, onSlow);
    });
    return () => {
      isGone = true;
      pieces.forEach(({ material }) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      stage.dispose();
    };
  }, [names, motion, fps, onSlow, onProblem]);
  return <canvas className="holiday-scene" ref={canvas} aria-hidden="true" />;
}
