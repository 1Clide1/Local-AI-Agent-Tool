import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evenRate, limiter, slownessCheck } from '../src/client/frameRate.js';

/** Counts the pictures per second that are drawn on a monitor with the given refresh rate. */
function drawn(fps: number, monitor: number): number {
  const isTime = limiter(fps);
  let count = 0;
  for (let i = 0; i < monitor * 10; i++) if (isTime(1000 + (i * 1000) / monitor)) count++;
  return count / 10;
}

test('draws at the chosen rate on any monitor', () => {
  for (const [fps, monitor] of [[60, 60], [60, 144], [60, 165], [30, 60], [30, 144], [144, 144]] as const) {
    assert.ok(Math.abs(drawn(fps, monitor) - fps) <= 2, `${fps} on ${monitor} Hz: ${drawn(fps, monitor)}`);
  }
  assert.ok(drawn(60, 50) <= 50, 'never faster than the monitor');
});

test('every picture stays equally long, also on fast screens', () => {
  assert.deepEqual([60, 120, 144, 240, 165, 75].map((monitor) => evenRate(60, monitor)), [60, 60, 72, 60, 55, 75]);
  assert.deepEqual([60, 120, 90].map((monitor) => evenRate(30, monitor)), [30, 30, 30]);
  for (const monitor of [60, 75, 120, 144, 165, 240]) {
    const isTime = limiter(evenRate(60, monitor));
    const drawnAt = Array.from({ length: monitor * 5 }, (_, i) => i).filter((i) => isTime(1000 + (i * 1000) / monitor));
    const gaps = new Set(drawnAt.slice(5).map((at, i) => at - (drawnAt[i + 4] ?? 0)));
    assert.equal(gaps.size, 1, `${monitor} Hz`);
  }
});

test('notices a computer that cannot keep up, once', () => {
  const play = (real: number, seconds = 12) => {
    let warnings = 0;
    const check = slownessCheck(60, () => { warnings++; });
    for (let i = 0; i < real * seconds; i++) check(1000 + (i * 1000) / real);
    return warnings;
  };
  assert.equal(play(60), 0);
  assert.equal(play(50), 0);
  assert.equal(play(30), 1);

  let warnings = 0;
  const check = slownessCheck(60, () => { warnings++; });
  for (let i = 0; i < 240; i++) check(1000 + (i * 1000) / 60);
  for (let i = 0; i < 240; i++) check(90_000 + (i * 1000) / 60);
  assert.equal(warnings, 0, 'a hidden window is not a slow one');
});
