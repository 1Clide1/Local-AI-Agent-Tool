import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAboutTrading } from '../src/shared/finance.js';

test('notices when a goal, a message or a command is about trading', () => {
  for (const text of ['Buy bitcoin when it drops 5%', 'write a trading bot', 'invest my savings', 'python order.py --exchange kraken', 'curl https://api.binance.com/api/v3/order', 'Sell the shares of my portfolio', 'curl "https://api.example.com/order?side=buy&coins=2&order=desc"']) assert.equal(isAboutTrading(text), true, text);
});

test('ordinary work is not mistaken for trading', () => {
  for (const text of ['Build a page for my shop where people buy shoes', 'sort these orders by date', 'share this file with me', 'count the tokens in this text', 'what are the trade-offs of Preact?', 'explain the options of git log', 'curl "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc"']) assert.equal(isAboutTrading(text), false, text);
});
