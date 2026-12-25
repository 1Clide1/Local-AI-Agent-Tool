import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GLYPHS, TERMINAL_MOTIONS } from '../src/client/terminalMotions.js';

test('every terminal animation shows moving characters for hours', () => {
  assert.equal(new Set(TERMINAL_MOTIONS.map((m) => m.name)).size, 6);
  for (const { name, signs, place } of TERMINAL_MOTIONS) {
    const at = (seconds: number) => Array.from({ length: signs }, (_, i) => place(i, (i * 0.618) % 1, seconds));
    for (const seconds of [0, 1, 60, 3600, 86_400]) {
      const all = at(seconds);
      for (const [x, y, z, glyph, light] of all) {
        assert.ok(Math.abs(x) < 24 && Math.abs(y) < 14 && z > -24 && z < 8, `${name} leaves the screen: ${x} ${y} ${z}`);
        assert.ok(Number.isInteger(glyph) && glyph >= 0 && glyph < GLYPHS.length, `${name} uses character ${glyph}`);
        assert.ok(light >= 0 && light <= 1, `${name} has brightness ${light}`);
      }
      assert.ok(all.some((sign) => sign[4] > 0.3), `${name} is empty`);
      assert.notDeepEqual(all, at(seconds + 1), `${name} stands still`);
    }
  }
});
