import { useEffect, useRef } from 'react';
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Points, ShaderMaterial } from 'three';
import { sceneFps } from './effects.js';
import { refreshRate } from './frameRate.js';
import { createStage } from './stage.js';
import { GLYPHS, TERMINAL_MOTIONS } from './terminalMotions.js';
import { must } from '../shared/must.js';

const PER_ROW = 8;
const GLYPH_PIXELS = 48;
const ROWS = Math.ceil(GLYPHS.length / PER_ROW);

/** All characters on one picture, so that everything is drawn in one go. */
function drawGlyphs(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PER_ROW * GLYPH_PIXELS;
  canvas.height = ROWS * GLYPH_PIXELS;
  const pen = must(canvas.getContext('2d'), '2D graphics');
  pen.font = `bold ${GLYPH_PIXELS * 0.8}px Consolas, Menlo, 'DejaVu Sans Mono', monospace`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = 'white';
  Array.from(GLYPHS).forEach((glyph, n) => pen.fillText(glyph, ((n % PER_ROW) + 0.5) * GLYPH_PIXELS, (Math.floor(n / PER_ROW) + 0.5) * GLYPH_PIXELS));
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

const PLACE_SIGNS = `
attribute float glyph;
attribute float light;
uniform float viewHeight;
varying float vGlyph;
varying float vLight;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = 0.46 * projectionMatrix[1][1] * viewHeight * 0.5 / gl_Position.w;
  // Darker in the middle, where the greeting is.
  vec2 screen = gl_Position.xy / gl_Position.w;
  vLight = light * mix(0.16, 0.75, smoothstep(0.35, 0.95, length(screen * vec2(1.1, 1.25))));
  vGlyph = glyph;
}`;

const DRAW_SIGNS = `
uniform sampler2D glyphs;
uniform vec3 color;
varying float vGlyph;
varying float vLight;
void main() {
  float n = floor(vGlyph + 0.5);
  vec2 cell = vec2(mod(n, ${PER_ROW}.0), floor(n / ${PER_ROW}.0));
  float ink = texture2D(glyphs, (cell + gl_PointCoord) / vec2(${PER_ROW}.0, ${ROWS}.0)).a * vLight;
  if (ink < 0.01) discard;
  gl_FragColor = vec4(color, ink);
}`;

interface Props {
  /** Number of the animation in the list. */
  motion: number;
  /** 0 follows the monitor. */
  fps: number;
  onSlow: () => void;
  onProblem: () => void;
}

/** One of the animations made of text, behind the greeting in terminal style. */
export default function TerminalScene({ motion, fps, onSlow, onProblem }: Props) {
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
    const { signs, place } = must(TERMINAL_MOTIONS[motion], 'animation');
    const chances = Float32Array.from({ length: signs }, () => Math.random());
    const places = new BufferAttribute(new Float32Array(signs * 3), 3);
    const glyphs = new BufferAttribute(new Float32Array(signs), 1);
    const lights = new BufferAttribute(new Float32Array(signs), 1);
    const geometry = new BufferGeometry().setAttribute('position', places).setAttribute('glyph', glyphs).setAttribute('light', lights);
    const texture = drawGlyphs();
    // The page mixes colors as they are, so three.js must not convert this one.
    const color = new Color().setStyle(getComputedStyle(screen).color, 'srgb-linear');
    const uniforms = { glyphs: { value: texture }, color: { value: color }, viewHeight: { value: 1 } };
    const material = new ShaderMaterial({ uniforms, vertexShader: PLACE_SIGNS, fragmentShader: DRAW_SIGNS, transparent: true, depthWrite: false });
    const points = new Points(geometry, material);
    points.frustumCulled = false; // the places change all the time
    stage.scene.add(points);
    let isGone = false;
    const draw = (seconds: number) => {
      uniforms.viewHeight.value = canvas.current?.height ?? 1;
      for (let i = 0; i < signs; i++) {
        const [x, y, z, glyph, light] = place(i, chances[i] ?? 0, seconds);
        places.setXYZ(i, x, y, z);
        glyphs.setX(i, glyph);
        lights.setX(i, light);
      }
      places.needsUpdate = glyphs.needsUpdate = lights.needsUpdate = true;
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
