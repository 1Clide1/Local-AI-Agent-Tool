import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceName, isInstalled, lookOf } from '../src/client/device.js';
import { keepInside } from '../src/client/keepInside.js';

test('something that is dragged never leaves the screen', () => {
  const home = { left: 100, top: 600, width: 280, height: 60 };
  const screen = { width: 390, height: 844 };
  assert.deepEqual(keepInside({ x: -50, y: -200 }, home, screen), { x: -50, y: -200 });
  assert.deepEqual(keepInside({ x: -900, y: -900 }, home, screen), { x: -94, y: -594 });
  assert.deepEqual(keepInside({ x: 900, y: 900 }, home, screen), { x: 4, y: 178 });
});

test('tells Apple and Android devices and computers apart', () => {
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5), 'iPhone');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'iPad');
  assert.equal(deviceName('Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari', 5), 'Android phone');
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10), undefined);
});

test('glass is only for Apple, Android looks like a Galaxy phone, and computers have the main look', () => {
  assert.deepEqual(['iPhone', 'iPad', 'Android phone', 'Android tablet', undefined].map(lookOf), ['glass', 'glass', 'galaxy', 'galaxy', 'neo']);
});

test('knows when it is open in its own window, so that nothing offers to install it', () => {
  const shownAs = (mode: string) => isInstalled((query) => query === `(display-mode: ${mode})`);
  assert.deepEqual(['standalone', 'minimal-ui', 'window-controls-overlay'].map(shownAs), [true, true, true]);
  // A tab can also fill the whole screen, and is still a tab.
  assert.deepEqual(['browser', 'fullscreen'].map(shownAs), [false, false]);
});
