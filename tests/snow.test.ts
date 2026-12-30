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

const card = { left: 220, top: 140, width: 280, height: 72 };

test('snow that comes close to a model card breaks into pieces', () => {
  const snow = new Snow(800, 500, 40, random());
  snow.setBlocks([card]);
  for (const flake of snow.flakes) Object.assign(flake, { x: 360, y: 128, speed: 80 });
  snow.step(1 / 30);
  assert.ok(snow.crumbs.length > 0, 'the flakes broke');
  assert.ok(snow.flakes.every((flake) => flake.y < 0 || flake.x < card.left - 12 || flake.x > card.left + card.width + 12 || flake.y > card.top + card.height + 12));
});

test('broken snow does not stay on the model card, and it leaves the screen', () => {
  const snow = new Snow(800, 500, 40, random());
  snow.setSurfaces([box]);
  snow.setBlocks([card]);
  for (const flake of snow.flakes) Object.assign(flake, { x: 360, y: 150, speed: 40 });
  snow.step(1 / 30);
  const pieces = snow.crumbs.length;
  assert.ok(pieces > 0);
  fall(snow, 4);
  assert.equal(snow.crumbs.length, 0, 'the pieces faded or left');
  assert.equal(snow.piles.length, 1, 'the card did not keep a pile of its own');
});
