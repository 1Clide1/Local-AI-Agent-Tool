import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moonPhase } from '../src/client/moon.js';
import { degrees, roughly, skyOf, weatherLine } from '../src/shared/weather.js';

test('understands the numbers for the weather', () => {
  assert.deepEqual([0, 2, 3, 45, 61, 80, 71, 86, 95, 99].map(skyOf), ['clear', 'clouds', 'overcast', 'fog', 'rain', 'rain', 'snow', 'snow', 'thunder', 'thunder']);
});

test('says the weather in the units of the country', () => {
  assert.deepEqual([degrees(0, 'en-US'), degrees(21.6, 'de-DE')], ['32°F', '22°C']);
  const line = weatherLine({ sky: 'snow', isDay: true, temperature: 1, wind: 5, cover: 1, place: 'Oslo' }, new Date(2026, 11, 26), 'en-GB');
  assert.match(line, /^It is 1°C and snowing in Oslo\. \S/);
});

test('a place is only kept roughly', () => assert.equal(roughly(40.71278), 40.7));

test('knows the phase of the moon', () => {
  assert.ok(Math.abs(moonPhase(new Date('2026-01-03T10:00Z')) - 0.5) < 0.04, 'full moon');
  const fresh = moonPhase(new Date('2026-01-18T20:00Z'));
  assert.ok(Math.min(fresh, 1 - fresh) < 0.04, 'new moon');
});
