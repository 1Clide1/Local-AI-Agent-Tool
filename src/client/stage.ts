import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { isBackgroundStill } from './effects.js';
import { limiter, slownessCheck } from './frameRate.js';

export interface Stage {
  scene: Scene;
  camera: PerspectiveCamera;
  /** Calls `draw` at most `fps` times per second and never faster than the monitor. Pauses while the window is hidden. */
  play: (fps: number, draw: (seconds: number) => void, onSlow?: () => void) => void;
  dispose: () => void;
}

/**
 * A small 3D scene. It shares the graphics card with the model, so it asks for the low-power mode,
 * draws at most one pixel per screen point, and gives its memory back when it is done. A background scene also
 * pauses while a model works or another program is in front.
 */
export function createStage(canvas: HTMLCanvasElement, distance: number, isBackground = true): Stage {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.z = distance;
  const fit = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  fit();
  return {
    scene,
    camera,
    play: (fps, draw, onSlow = () => undefined) => {
      const isTime = limiter(fps);
      const check = slownessCheck(fps, onSlow);
      let last = 0;
      let seconds = 0;
      // Browsers do not call this for hidden tabs and minimized windows.
      renderer.setAnimationLoop((now) => {
        // The first picture is always drawn, so that a paused animation is not just empty.
        if ((isBackground && last > 0 && isBackgroundStill()) || !isTime(now)) return;
        check(now);
        // A long pause must not make everything jump.
        seconds += Math.min(now - last, 100) / 1000;
        last = now;
        draw(seconds);
        renderer.render(scene, camera);
      });
    },
    dispose: () => {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
