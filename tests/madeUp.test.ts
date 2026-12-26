import assert from 'node:assert/strict';
import { test } from 'node:test';
import { madeUpIn, needsRealData } from '../src/server/agents/madeUp.js';

test('notices data that an agent made up although the goal needs real data', () => {
  assert.equal(madeUpIn('src/server.ts', 'const cached = generateMockCrypto();'), 'generateMockCrypto');
  assert.equal(madeUpIn('app.py', 'fake_prices = 1\nfakePrices = []'), 'fakePrices');
  // Without a telling name: lists of prices, random prices, and comments that admit it.
  const list = ['AAPL', 'MSFT', 'V'].map((s, i) => `{ symbol: '${s}', price: ${170 + i}.5, changePercent: 1.4${i} }`).join(',\n');
  assert.match(madeUpIn('src/server.ts', list) ?? '', /^6 numbers/);
  assert.ok(madeUpIn('src/server.ts', 'let currentPrice = 150 + Math.random() * 100;'));
  assert.ok(madeUpIn('src/server.ts', '// In production, this would fetch from an API'));
  // Real code has a few defaults, and reads the rest.
  assert.equal(madeUpIn('src/server.ts', 'return { price: coin.current_price, change: coin.price_change_percentage_24h ?? 0 }; const least = { price: 0.01 };'), undefined);
  // Tests may do that, and other words are fine.
  assert.equal(madeUpIn('tests/a.test.ts', 'const mockData = []'), undefined);
  assert.equal(madeUpIn('src/a.ts', '<input placeholder="Search">'), undefined);
});

test('only goals that need facts from the world are checked for it', () => {
  assert.equal(needsRealData('Show the top 10 crypto coins right now with a free API'), true);
  assert.equal(needsRealData('Build a page with mock data for prices'), false);
  assert.equal(needsRealData('Write a function that adds two numbers'), false);
});
