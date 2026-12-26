import { useEffect, useRef } from 'react';
import { AmbientLight, BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, MeshLambertMaterial, Object3D, PointLight, Vector3 } from 'three';
import { MOTIONS } from './calmMotions.js';
import { pieces, sceneFps } from './effects.js';
import { refreshRate } from './frameRate.js';
import { createStage } from './stage.js';
import { must } from '../shared/must.js';

const CUBE_SIZE = 0.2;
/** The light floats in front of the cubes and follows the mouse, a bit later than it. */
const LIGHT_DISTANCE = 4;
const FOLLOW = 0.07;
/** The dark side of a cube still shows, so that no cube disappears. */
const DIM = { dark: 0.55, light: 1.5 };
const BRIGHT = { dark: 90, light: 60 };

interface Props {
  /** Number of the animation in the list. */
  motion: number;
  /** 0 follows the monitor. */
  fps: number;
  onSlow: () => void;
  onProblem: () => void;
}

/**
 * One of ten quiet animations behind the greeting: small cubes like the ones of the logo, lit by a lamp that follows the mouse. All
 * cubes are drawn in one go, so it costs less than the holiday pictures.
 */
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
    const style = getComputedStyle(screen);
    const isLight = document.documentElement.dataset.theme === 'light';
    const geometry = new BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
    const material = new MeshLambertMaterial({ color: new Color(style.color), transparent: true, opacity: isLight ? 0.5 : 0.75 });
    const cubes = new InstancedMesh(geometry, material, dots);
    cubes.instanceMatrix.setUsage(DynamicDrawUsage);
    // The cubes move all the time, so checking whether they are on screen would use old places.
    cubes.frustumCulled = false;
    const lamp = new PointLight(new Color(style.getPropertyValue('--shine').trim()), isLight ? BRIGHT.light : BRIGHT.dark);
    lamp.position.set(0, 3, LIGHT_DISTANCE);
    stage.scene.add(cubes, lamp, new AmbientLight(0xffffff, isLight ? DIM.light : DIM.dark));
    const cube = new Object3D();
    const goal = new Vector3(0, 3, LIGHT_DISTANCE);
    const onMove = (e: PointerEvent) => {
      // Where the mouse is, in the units of the scene at the depth of the cubes.
      const half = Math.tan((stage.camera.fov * Math.PI) / 360) * stage.camera.position.z;
      const { left, top, width, height } = screen.getBoundingClientRect();
      goal.set((((e.clientX - left) / width) * 2 - 1) * half * stage.camera.aspect, (1 - ((e.clientY - top) / height) * 2) * half, LIGHT_DISTANCE);
    };
    addEventListener('pointermove', onMove, { passive: true });
    let isGone = false;
    const draw = (seconds: number) => {
      for (let i = 0; i < dots; i++) {
        const chance = chances[i] ?? 0;
        cube.position.set(...place(i, i / dots, chance, seconds));
        cube.rotation.set(seconds * (0.15 + chance * 0.25) + i, seconds * 0.2 + chance * 6, 0);
        cube.scale.setScalar(0.6 + chance * 0.8);
        cube.updateMatrix();
        cubes.setMatrixAt(i, cube.matrix);
      }
      cubes.instanceMatrix.needsUpdate = true;
      lamp.position.lerp(goal, FOLLOW);
    };
    void refreshRate().then((monitor) => {
      if (!isGone) stage.play(sceneFps(fps, monitor), draw, onSlow);
    });
    return () => {
      isGone = true;
      removeEventListener('pointermove', onMove);
      cubes.dispose();
      geometry.dispose();
      material.dispose();
      stage.dispose();
    };
  }, [motion, fps, onSlow, onProblem]);
  return <canvas className="holiday-scene" ref={canvas} aria-hidden="true" />;
}
