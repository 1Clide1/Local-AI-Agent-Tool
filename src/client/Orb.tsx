import { useEffect, useRef } from 'react';
import {
  Color, IcosahedronGeometry, LineBasicMaterial, LineSegments, PerspectiveCamera, Scene, WebGLRenderer, WireframeGeometry,
} from 'three';
import type { ModelState } from '../shared/types.js';

const COLORS: Record<ModelState, string> = { ready: '#4fae93', starting: '#d59b2d', stopped: '#8a918e', error: '#d0564a' };
const SPEED: Record<ModelState, number> = { ready: 0.25, starting: 1.6, stopped: 0.05, error: 0 };
const SIZE = 180;

/** 3D model-state indicator. Only on the welcome screen, so it never competes with the model for the GPU. */
export function Orb({ state }: { state: ModelState }) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef(state);
  useEffect(() => {
    current.current = state;
  }, [state]);

  useEffect(() => {
    const element = host.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      return; // no WebGL: the status text in the header says the same thing
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(SIZE, SIZE);
    element.append(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(40, 1, 0.1, 10);
    camera.position.z = 4;
    const solid = new IcosahedronGeometry(1.15, 1);
    const lines = new WireframeGeometry(solid);
    const material = new LineBasicMaterial({ color: COLORS[current.current] });
    const shape = new LineSegments(lines, material);
    scene.add(shape);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = new Color();
    let last = performance.now();
    renderer.setAnimationLoop((now) => {
      const seconds = Math.min((now - last) / 1000, 0.1);
      last = now;
      material.color.lerp(target.set(COLORS[current.current]), 0.08);
      if (!still) {
        shape.rotation.y += SPEED[current.current] * seconds;
        shape.rotation.x += SPEED[current.current] * seconds * 0.4;
      }
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null);
      solid.dispose();
      lines.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} aria-hidden="true" style={{ width: SIZE, height: SIZE, margin: '0 auto 12px' }} />;
}
