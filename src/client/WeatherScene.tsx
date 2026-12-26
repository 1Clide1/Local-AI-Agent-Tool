import { useEffect, useRef } from 'react';
import { AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, LineBasicMaterial, LineSegments, NormalBlending, Points, ShaderMaterial, Sprite, SpriteMaterial, type PerspectiveCamera, type Scene } from 'three';
import type { Weather } from '../shared/weather.js';
import { must } from '../shared/must.js';
import { pieces, sceneFps } from './effects.js';
import { refreshRate } from './frameRate.js';
import { moonPhase } from './moon.js';
import { createStage } from './stage.js';

const DROPS = 260;
const STARS = 240;
const CLOUDS = 13;
/** Half of the visible height at the middle of the scene, and a bit more. */
const HALF = 6.5;
/** Lightning is one soft flash with a long pause. Quick or repeated flashes can harm people with epilepsy. */
const FLASH_PAUSE_S = 9;
const FLASH_S = 0.9;

interface Props {
  weather: Weather;
  fps: number;
  onSlow: () => void;
  onProblem: () => void;
}
type Draw = (seconds: number, flash: number) => void;
interface Part { draw: Draw; dispose: () => void }

function picture(size: number, paint: (pen: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(must(canvas.getContext('2d'), '2D graphics'), size);
  return new CanvasTexture(canvas);
}
/** A round spot that fades out. */
const glow = (inner: string, outer: string, core = 0.05) => picture(256, (pen, size) => {
  const light = pen.createRadialGradient(size / 2, size / 2, size * core, size / 2, size / 2, size / 2);
  light.addColorStop(0, inner);
  light.addColorStop(0.35, outer);
  light.addColorStop(1, 'transparent');
  pen.fillStyle = light;
  pen.fillRect(0, 0, size, size);
});

/** The upper right corner at the depth of the sun and the moon, whatever shape the window has, so that they stay beside the text. */
function corner(camera: PerspectiveCamera, body: Sprite, inset: number): void {
  const high = Math.tan((camera.fov * Math.PI) / 360) * (camera.position.z - body.position.z);
  body.position.set(high * camera.aspect - inset, high - inset * 0.85, body.position.z);
}

function sprite(scene: Scene, map: CanvasTexture, options: { x: number; y: number; z?: number; size: number; opacity?: number; adds?: boolean }): Sprite {
  const made = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: options.opacity ?? 1, blending: options.adds ? AdditiveBlending : NormalBlending }));
  made.position.set(options.x, options.y, options.z ?? -4);
  made.scale.setScalar(options.size);
  scene.add(made);
  return made;
}

/** The sun with turning rays, and bright dust in its light. */
function sun(scene: Scene, camera: PerspectiveCamera, isLight: boolean, strength: number): Part {
  const warm = isLight ? '#ffb52e' : '#ffd27a';
  const core = glow('#fff6d8', `${warm}cc`, 0.12);
  const rays = picture(512, (pen, size) => {
    pen.translate(size / 2, size / 2);
    for (let i = 0; i < 14; i++) {
      pen.rotate((Math.PI * 2) / 14);
      const light = pen.createLinearGradient(0, 0, 0, size / 2);
      light.addColorStop(0, `${warm}88`);
      light.addColorStop(1, 'transparent');
      pen.fillStyle = light;
      pen.beginPath();
      pen.moveTo(0, 0);
      pen.lineTo(-size * (i % 2 ? 0.03 : 0.055), size / 2);
      pen.lineTo(size * (i % 2 ? 0.03 : 0.055), size / 2);
      pen.fill();
    }
  });
  const star = sprite(scene, rays, { x: 7.5, y: 4.6, size: 17, opacity: 0.55 * strength, adds: !isLight });
  const body = sprite(scene, core, { x: 7.5, y: 4.6, size: 6, opacity: strength, adds: !isLight });
  return {
    draw: (seconds) => {
      corner(camera, star, 1.6);
      corner(camera, body, 1.6);
      star.material.rotation = seconds * 0.04;
      body.scale.setScalar(6 + Math.sin(seconds * 0.7) * 0.18);
    },
    dispose: () => [core, rays].forEach((t) => t.dispose()),
  };
}

/** Stars that twinkle one by one, a moon in its real phase, and now and then a shooting star. */
function night(scene: Scene, camera: PerspectiveCamera, isLight: boolean, stars: number, moon: number): Part {
  const count = pieces(Math.round(STARS * stars));
  const spots = new BufferGeometry();
  spots.setAttribute('position', new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => (i % 3 === 0 ? (Math.random() - 0.5) * 34 : i % 3 === 1 ? Math.random() * 15 - 6 : -6)), 3));
  spots.setAttribute('chance', new BufferAttribute(Float32Array.from({ length: count }, () => Math.random()), 1));
  const twinkle = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, color: { value: new Color(isLight ? '#5b6fb5' : '#eef2ff') } },
    vertexShader: 'attribute float chance; uniform float time; varying float glow; void main() { glow = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * (0.4 + chance * 1.6) + chance * 40.0), 2.0); gl_PointSize = 1.2 + chance * chance * 3.2; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; varying float glow; void main() { float far = length(gl_PointCoord - 0.5); gl_FragColor = vec4(color, glow * smoothstep(0.5, 0.1, far)); }',
  });
  const sky = new Points(spots, twinkle);
  scene.add(sky);
  const phase = moonPhase(new Date());
  const face = picture(256, (pen, size) => {
    const r = size * 0.36;
    pen.translate(size / 2, size / 2);
    pen.shadowColor = '#dfe6ff';
    pen.shadowBlur = size * 0.1;
    pen.fillStyle = isLight ? '#8f9cc9' : '#f3f0df';
    // The bright part lies between the edge of the moon and a flat ellipse.
    const isGrowing = phase < 0.5;
    const width = Math.cos(phase * Math.PI * 2);
    pen.scale(isGrowing ? 1 : -1, 1);
    pen.beginPath();
    pen.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    pen.ellipse(0, 0, Math.abs(width) * r, r, 0, Math.PI / 2, -Math.PI / 2, width > 0);
    pen.fill();
  });
  const halo = glow('#cfd9ff55', '#9fb0ff22');
  const bodies: Sprite[] = [];
  if (moon > 0) {
    bodies.push(sprite(scene, halo, { x: 7.8, y: 4.4, size: 9, opacity: moon, adds: !isLight }), sprite(scene, face, { x: 7.8, y: 4.4, size: 3, opacity: moon }));
  }
  const ends = new BufferAttribute(new Float32Array(6), 3).setUsage(DynamicDrawUsage);
  const streak = new BufferGeometry().setAttribute('position', ends);
  const line = new LineSegments(streak, new LineBasicMaterial({ color: isLight ? '#5b6fb5' : '#ffffff', transparent: true, opacity: 0 }));
  line.frustumCulled = false;
  if (stars > 0.5) scene.add(line);
  let from = { x: 0, y: 5 };
  return {
    draw: (seconds) => {
      for (const body of bodies) corner(camera, body, 1.9);
      must(twinkle.uniforms.time, 'time').value = seconds;
      const at = (seconds % 14) / 0.9;
      line.material.opacity = at < 1 ? Math.sin(at * Math.PI) * 0.9 : 0;
      if (at >= 1) from = { x: Math.sin(seconds * 7) * 8, y: 5.4 };
      const x = from.x - at * 5;
      const y = from.y - at * 2.6;
      ends.copyArray([x, y, -5, x + 1.5, y + 0.78, -5]).needsUpdate = true;
    },
    dispose: () => { [face, halo].forEach((t) => t.dispose()); [spots, streak].forEach((g) => g.dispose()); twinkle.dispose(); line.material.dispose(); },
  };
}

/** Soft clouds that drift at different depths. Lightning lights them up from the inside. */
function clouds(scene: Scene, color: string, count: number, opacity: number, wind: number, isLow: boolean): Part {
  const puff = picture(256, (pen, size) => {
    for (let i = 0; i < 16; i++) {
      const x = size * (0.22 + Math.random() * 0.56);
      const y = size * (0.42 + Math.random() * 0.2);
      const r = size * (0.1 + Math.random() * 0.1);
      const light = pen.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, `${color}66`);
      light.addColorStop(1, 'transparent');
      pen.fillStyle = light;
      pen.fillRect(0, 0, size, size);
    }
  });
  const all = Array.from({ length: pieces(count) }, (_, i) => {
    const depth = Math.random();
    return { depth, speed: (0.12 + wind * 0.012) * (1.2 - depth * 0.7), body: sprite(scene, puff, { x: (i / count) * 34 - 17, y: isLow ? Math.random() * 11 - 6 : 2.4 + Math.random() * 3.6, z: -depth * 5, size: isLow ? 12 + depth * 7 : 7 + depth * 5, opacity: opacity * (1 - depth * 0.4) }) };
  });
  let before = 0;
  return {
    draw: (seconds, flash) => {
      for (const { body, depth, speed } of all) {
        body.position.x += (seconds - before) * speed;
        if (body.position.x > 19) body.position.x = -19;
        body.material.opacity = opacity * (1 - depth * 0.4) * (1 + flash * 0.9);
      }
      before = seconds;
    },
    dispose: () => puff.dispose(),
  };
}

/** Rain as thin lines in one draw, slanted by the wind. */
function rain(scene: Scene, isLight: boolean, share: number, wind: number): Part {
  const count = pieces(Math.round(DROPS * share));
  const slant = Math.min(0.35, wind * 0.008);
  const drops = Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 34, start: Math.random() * 2 * HALF, speed: 11 + Math.random() * 7, long: 0.35 + Math.random() * 0.5, z: -Math.random() * 6 }));
  const places = new Float32Array(count * 6);
  const lines = new BufferGeometry();
  const attribute = new BufferAttribute(places, 3).setUsage(DynamicDrawUsage);
  lines.setAttribute('position', attribute);
  const paint = new LineBasicMaterial({ color: isLight ? '#4a7fc4' : '#9cc4ff', transparent: true, opacity: isLight ? 0.45 : 0.4 });
  const all = new LineSegments(lines, paint);
  all.frustumCulled = false;
  scene.add(all);
  return {
    draw: (seconds) => {
      drops.forEach(({ x, start, speed, long, z }, i) => {
        const y = HALF - ((start + seconds * speed) % (2 * HALF));
        const at = x - (HALF - y) * -slant;
        places.set([at, y, z, at - long * slant, y + long, z], i * 6);
      });
      attribute.needsUpdate = true;
    },
    dispose: () => { lines.dispose(); paint.dispose(); },
  };
}

/** A bolt from the clouds, drawn anew for every flash. */
function bolt(scene: Scene, isLight: boolean): Part {
  const POINTS = 14;
  const places = new Float32Array((POINTS - 1) * 6);
  const line = new BufferGeometry();
  const attribute = new BufferAttribute(places, 3).setUsage(DynamicDrawUsage);
  line.setAttribute('position', attribute);
  const paint = new LineBasicMaterial({ color: isLight ? '#6a5acd' : '#e9e6ff', transparent: true, opacity: 0 });
  const zigzag = new LineSegments(line, paint);
  zigzag.frustumCulled = false;
  scene.add(zigzag);
  const light = glow('#dcd6ffaa', '#8f86ff33');
  const shine = sprite(scene, light, { x: 0, y: 4, size: 22, opacity: 0, adds: !isLight });
  let isDrawn = false;
  return {
    draw: (_seconds, flash) => {
      if (flash > 0 && !isDrawn) {
        let x = (Math.random() - 0.5) * 18;
        let y = 5;
        shine.position.x = x;
        for (let i = 0; i < POINTS - 1; i++) {
          const nextX = x + (Math.random() - 0.5) * 1.5;
          const nextY = y - 0.45 - Math.random() * 0.4;
          places.set([x, y, -3, nextX, nextY, -3], i * 6);
          [x, y] = [nextX, nextY];
        }
        attribute.needsUpdate = true;
      }
      isDrawn = flash > 0;
      paint.opacity = flash;
      shine.material.opacity = flash * 0.55;
    },
    dispose: () => { line.dispose(); paint.dispose(); light.dispose(); },
  };
}

function build(scene: Scene, camera: PerspectiveCamera, { sky, isDay, wind, cover }: Weather, isLight: boolean): Part[] {
  const grey = isLight ? '#8a97b5' : isDay ? '#aab4d0' : '#5f6a92';
  const parts: Part[] = [];
  if (isDay && (sky === 'clear' || sky === 'clouds')) parts.push(sun(scene, camera, isLight, sky === 'clear' ? 1 : 0.75));
  // Without stars if clouds cover the sky.
  if (!isDay && sky !== 'rain' && sky !== 'thunder' && sky !== 'fog') parts.push(night(scene, camera, isLight, sky === 'overcast' ? 0.06 : 1 - cover * 0.6, sky === 'overcast' ? 0 : 1));
  if (sky === 'clouds') parts.push(clouds(scene, isLight ? '#b9c3da' : grey, 7, 0.45, wind, false));
  if (sky === 'overcast') parts.push(clouds(scene, grey, CLOUDS, 0.55, wind, false));
  if (sky === 'fog') parts.push(clouds(scene, grey, CLOUDS, 0.36, wind * 0.4, true));
  if (sky === 'rain' || sky === 'thunder') parts.push(clouds(scene, isLight ? '#75819f' : '#6b7494', CLOUDS, 0.55, wind, false), rain(scene, isLight, sky === 'thunder' ? 1 : 0.8, wind));
  if (sky === 'thunder') parts.push(bolt(scene, isLight));
  return parts;
}

/** The weather outside, behind the greeting: sun, moon and stars, clouds, fog, rain and thunderstorms. */
export default function WeatherScene({ weather, fps, onSlow, onProblem }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { sky, isDay, wind, cover } = weather;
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
    const isLight = document.documentElement.dataset.theme === 'light';
    stage.scene.add(new AmbientLight(0xffffff, 1));
    const parts = build(stage.scene, stage.camera, { sky, isDay, wind, cover, temperature: 0 }, isLight);
    let isGone = false;
    const draw = (seconds: number) => {
      const since = (seconds + FLASH_PAUSE_S - 3) % FLASH_PAUSE_S;
      // Up quickly but softly, and slowly down again.
      const flash = sky === 'thunder' && since < FLASH_S ? Math.min(1, since / 0.12) * (1 - since / FLASH_S) : 0;
      for (const part of parts) part.draw(seconds, flash);
    };
    void refreshRate().then((monitor) => {
      if (!isGone) stage.play(sceneFps(fps, monitor), draw, onSlow);
    });
    return () => {
      isGone = true;
      stage.scene.traverse((thing) => { if (thing instanceof Sprite) thing.material.dispose(); });
      parts.forEach((part) => part.dispose());
      stage.dispose();
    };
  }, [sky, isDay, wind, cover, fps, onSlow, onProblem]);
  return <canvas className="holiday-scene" ref={canvas} aria-hidden="true" />;
}
