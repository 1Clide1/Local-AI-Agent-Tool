import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pile, Snow } from '../src/client/snow.js';

const random = () => {
  let seed = 7;
  return () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
};
const box = { left: 100, top: 300, width: 400 };
const fall = (snow: Snow, seconds: number, hand?: Parameters<Snow['step']>[1]) => {
  for (let i = 0; i < seconds * 30; i++) snow.step(1 / 30, hand);
};

test('snow piles up on the message box, and never without end', () => {
  const snow = new Snow(800, 500, 130, random());
  snow.setSurfaces([box]);
  fall(snow, 20);
  const after = snow.piles[0]?.amount ?? 0;
  assert.ok(after > 100, `only ${after}`);
  fall(snow, 1_200);
  assert.ok(Math.max(...(snow.piles[0]?.heights ?? [])) <= 34);
});

test('a mouse that moves through it rolls a ball, and the pile gets smaller', () => {
  const snow = new Snow(800, 500, 130, random());
  snow.setSurfaces([box]);
  fall(snow, 90);
  const before = snow.piles[0]?.amount ?? 0;
  for (let x = 150; x < 400; x += 10) snow.step(1 / 30, { x, y: 292, vx: 300, vy: 0 });
  assert.ok((snow.held?.r ?? 0) > 5, `a ball of ${snow.held?.r}`);
  assert.ok((snow.piles[0]?.amount ?? 0) < before);
  // Lifting the mouse lets go of it.
  snow.step(1 / 30, { x: 410, y: 100, vx: 300, vy: -400 });
  assert.equal(snow.held, undefined);
  assert.equal(snow.balls.length, 1);
  fall(snow, 20);
  assert.equal(snow.balls.length, 0, 'it melts or falls');
});

test('the snow stays on the box when it moves or gets wider', () => {
  const pile = new Pile(box);
  for (let x = 100; x < 500; x += 4) pile.add(x, 5);
  pile.move({ left: 50, top: 200, width: 600 });
  assert.ok(pile.topAt(300) < 197);
  assert.equal(pile.isAbove(40), false);
});
