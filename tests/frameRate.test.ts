import assert from 'node:assert/strict';
import { test } from 'node:test';
import { limiter, slownessCheck } from '../src/client/frameRate.js';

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

test('notices a computer that cannot keep up, once', () => {
  const play = (real: number, seconds = 12) => {
    let warnings = 0;
    const check = slownessCheck(60, () => void warnings++);
    for (let i = 0; i < real * seconds; i++) check(1000 + (i * 1000) / real);
    return warnings;
  };
  assert.equal(play(60), 0);
  assert.equal(play(50), 0);
  assert.equal(play(30), 1);

  let warnings = 0;
  const check = slownessCheck(60, () => void warnings++);
  for (let i = 0; i < 240; i++) check(1000 + (i * 1000) / 60);
  for (let i = 0; i < 240; i++) check(90_000 + (i * 1000) / 60);
  assert.equal(warnings, 0, 'a hidden window is not a slow one');
});
