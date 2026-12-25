import { useEffect, useRef } from 'react';
import { AmbientLight, BoxGeometry, Color, DirectionalLight, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { createStage } from './stage.js';

const SIZE = 25;
const FLY_SECONDS = 1.1;
/** The last cube starts this much later than the first. */
const SPREAD_SECONDS = 1;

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

/** The logo's pixels fly in as cubes and build the logo. */
export default function SplashScene({ onProblem }: { onProblem: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let isGone = false;
    let end: (() => void) | undefined;
    const build = async () => {
      const pixels = await readPixels();
      if (isGone) return;
      const stage = createStage(canvas.current!, 34);
      const cubes = new InstancedMesh(new BoxGeometry(0.94, 0.94, 0.94), new MeshLambertMaterial(), pixels.length);
      const light = new DirectionalLight('#ffffff', 2.4);
      light.position.set(-6, 10, 14);
      stage.scene.add(new AmbientLight('#b9a5ff', 1.4), light, cubes);
      const starts = pixels.map(() => ({ x: (Math.random() - 0.5) * 50, y: (Math.random() - 0.5) * 36, z: 10 + Math.random() * 20, spin: (Math.random() - 0.5) * 12 }));
      pixels.forEach(({ color }, i) => cubes.setColorAt(i, new Color(color)));
      const place = new Object3D();
      end = () => {
        cubes.geometry.dispose();
        cubes.material.dispose();
        cubes.dispose();
        stage.dispose();
      };
      stage.play(60, (seconds) => {
        pixels.forEach(({ x, y }, i) => {
          const delay = ((x - y + SIZE) / (2 * SIZE)) * SPREAD_SECONDS;
          const share = settle(Math.min(1, Math.max(0, (seconds - delay) / FLY_SECONDS)));
          const from = starts[i]!;
          place.position.set(from.x + (x - from.x) * share, from.y + (y - from.y) * share, from.z * (1 - share));
          place.rotation.set(from.spin * (1 - share), from.spin * (1 - share), 0);
          place.scale.setScalar(share || 0.0001);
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
