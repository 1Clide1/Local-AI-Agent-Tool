import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cursorLook, cursorsOf } from '../src/client/cursors.js';
import { TRAILS, drawRing, trailKind } from '../src/client/trails.js';

const paint = { accent: '#83d7ea', ink: '#f0efe0', shine: '#d7f4fb', text: '#f0efe0' };

test('each look has its own cursor, and the colour scheme paints it', () => {
  const neo = cursorsOf('neo', paint);
  const y2k = cursorsOf('y2k', paint);
  const terminal = cursorsOf('terminal', paint);
  assert.notEqual(neo.cursor, y2k.cursor);
  assert.notEqual(y2k.cursor, terminal.cursor);
  assert.notEqual(neo.hand, y2k.hand);
  for (const set of [neo, y2k, terminal]) {
    assert.match(set.cursor, /83d7ea|%2383d7ea/i);
    assert.match(set.hand, /83d7ea|%2383d7ea/i);
    assert.match(set.text, /83d7ea|f0efe0|d7f4fb|%2383d7ea|%23f0efe0|%23d7f4fb/i);
  }
});

test('the look of the cursor and the trail follows the design', () => {
  const of = (...names: string[]) => ({ contains: (name: string) => names.includes(name) });
  assert.equal(cursorLook(of('neo')), 'neo');
  assert.equal(cursorLook(of('y2k')), 'y2k');
  assert.equal(cursorLook(of('neo', 'terminal')), 'terminal');
  assert.equal(trailKind(of('y2k')), 'y2k');
  assert.equal(trailKind(of('y2k', 'terminal')), 'terminal');
  assert.deepEqual(Object.keys(TRAILS), ['neo', 'y2k', 'terminal']);
});

test('a click draws a mark that belongs to the look', () => {
  const marks: string[] = [];
  const pen = {
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    strokeStyle: '',
    lineWidth: 1,
    beginPath() { marks.push('begin'); },
    rect() { marks.push('rect'); },
    moveTo() { marks.push('star'); },
    lineTo() { marks.push('star'); },
    closePath() { marks.push('star'); },
    stroke() { marks.push('stroke'); },
    arc() { marks.push('arc'); },
  } as unknown as CanvasRenderingContext2D;
  drawRing(pen, { x: 10, y: 10, at: 0 }, 100, 'neo', '#83d7ea');
  assert.ok(marks.includes('rect'));
  marks.length = 0;
  drawRing(pen, { x: 10, y: 10, at: 0 }, 100, 'y2k', '#83d7ea');
  assert.ok(marks.includes('star'));
  assert.equal(marks.includes('rect'), false);
});
