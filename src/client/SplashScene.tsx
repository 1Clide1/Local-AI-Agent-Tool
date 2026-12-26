import { useEffect, useRef } from 'react';
import { AmbientLight, BoxGeometry, Color, DirectionalLight, InstancedMesh, MeshLambertMaterial, Object3D, Vector3 } from 'three';
import { knock, passes, type Flight, type Point } from './knock.js';
import { createStage } from './stage.js';
import { must } from '../shared/must.js';

const SIZE = 25;
const FLY_SECONDS = 1;
/** The last cube starts this much later than the first. */
const SPREAD_SECONDS = 0.7;

/** How close the mouse has to come to a cube, in cube sizes. */
const REACH = 1.1;

/** Slows down towards the end. */
const settle = (share: number) => 1 - (1 - share) ** 3;

/** Reads the logo's pixels from the app icon, so that both always match. */
async function readPixels(): Promise<{ x: number; y: number; color: string }[]> {
  const svg = new DOMParser().parseFromString(await (await fetch('icon.svg')).text(), 'image/svg+xml');
  return [...svg.querySelectorAll('rect')].map((r) => ({
    x: Number(r.getAttribute('x')) - SIZE / 2 + 0.5,
    y: SIZE / 2 - Number(r.getAttribute('y')) - 0.5,
    color: r.getAttribute('fill') ?? '#fff',
  }));
}

/** The logo's pixels fly in as cubes and build the logo. Cubes that the mouse touches fly off the screen. */
export default function SplashScene({ onProblem }: { onProblem: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const screen = canvas.current;
    if (!screen) return;
    let isGone = false;
    let end: (() => void) | undefined;
    const build = async () => {
      const pixels = await readPixels();
      if (isGone) return;
      // Far enough away that the whole logo fits, also on a narrow phone.
      const width = SIZE * 1.12;
      const distance = Math.max(34, (width * screen.clientHeight) / (2 * Math.tan(Math.PI * (25 / 180)) * Math.max(1, screen.clientWidth)));
      const stage = createStage(screen, distance, false);
      const cubes = new InstancedMesh(new BoxGeometry(0.94, 0.94, 0.94), new MeshLambertMaterial(), pixels.length);
      const light = new DirectionalLight('#ffffff', 2.4);
      light.position.set(-6, 10, 14);
      stage.scene.add(new AmbientLight('#b9a5ff', 1.4), light, cubes);
      const starts = pixels.map(() => ({ x: (Math.random() - 0.5) * 50, y: (Math.random() - 0.5) * 36, z: 10 + Math.random() * 20, spin: (Math.random() - 0.5) * 12 }));
      pixels.forEach(({ color }, i) => cubes.setColorAt(i, new Color(color)));
      const place = new Object3D();
      const hits: (Flight & { at: number })[] = [];
      /** Where the mouse went since the last picture, in pixels. */
      let trail: Point[] = [];
      const follow = (e: PointerEvent) => void trail.push({ x: e.clientX, y: e.clientY });
      window.addEventListener('pointermove', follow);
      const spot = new Vector3();
      let lastDraw = 0;
      const hitCubes = (seconds: number) => {
        const { width, height, left, top } = screen.getBoundingClientRect();
        // Pixels per cube size in the middle of the scene.
        const scale = (stage.camera.projectionMatrix.elements[5] * height) / 2 / stage.camera.position.z;
        cubes.updateMatrixWorld();
        const passed = seconds - lastDraw;
        const way = trail.map(({ x, y }) => ({ x: (x - left - width / 2) / scale, y: (height / 2 - (y - top)) / scale }));
        for (let i = 0; i < pixels.length; i++) {
          if (hits[i]) continue;
          cubes.getMatrixAt(i, place.matrix);
          spot.setFromMatrixPosition(place.matrix).applyMatrix4(cubes.matrixWorld).project(stage.camera);
          const at = { x: (spot.x * width) / 2 / scale, y: (spot.y * height) / 2 / scale };
          for (const [step, to] of way.entries()) {
            const from = way[step - 1];
            if (!from || !passes(at, from, to, REACH)) continue;
            hits[i] = { ...knock(from, to, passed / (way.length - 1), Math.random()), at: seconds };
            break;
          }
        }
        trail = trail.slice(-1); // the next way starts where this one ended
      };
      end = () => {
        window.removeEventListener('pointermove', follow);
        cubes.geometry.dispose();
        cubes.material.dispose();
        cubes.dispose();
        stage.dispose();
      };
      stage.play(60, (seconds) => {
        if (trail.length > 1) hitCubes(seconds);
        lastDraw = seconds;
        pixels.forEach(({ x, y }, i) => {
          const delay = ((x - y + SIZE) / (2 * SIZE)) * SPREAD_SECONDS;
          const share = settle(Math.min(1, Math.max(0, (seconds - delay) / FLY_SECONDS)));
          const from = must(starts[i], 'start of a cube');
          place.position.set(from.x + (x - from.x) * share, from.y + (y - from.y) * share, from.z * (1 - share));
          place.rotation.set(from.spin * (1 - share), from.spin * (1 - share), 0);
          place.scale.setScalar(share || 0.0001);
          const hit = hits[i];
          if (hit) {
            const flown = seconds - hit.at;
            place.position.x += hit.x * flown;
            place.position.y += hit.y * flown;
            place.position.z += hit.z * flown;
            place.rotation.set(hit.spin * flown, hit.spin * 0.7 * flown, 0);
          }
          place.updateMatrix();
          cubes.setMatrixAt(i, place.matrix);
        });
        cubes.instanceMatrix.needsUpdate = true;
        // A slow turn shows that the logo has depth.
        cubes.rotation.y = Math.sin(seconds * 1.3) * 0.35;
        cubes.rotation.x = Math.cos(seconds * 1.1) * 0.12;
      });
    };
    build().catch(() => !isGone && onProblem());
    return () => {
      isGone = true;
      end?.();
    };
  }, [onProblem]);
  return <canvas ref={canvas} />;
}
