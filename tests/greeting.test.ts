import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayPart, easterSunday, holidayOn, timeLine } from '../src/shared/greeting.js';

const on = (year: number, month: number, day: number) => holidayOn(new Date(year, month - 1, day, 12))?.greeting;

test('knows the time of day', () => {
  const at = (hour: number) => dayPart(new Date(2026, 0, 1, hour));
  assert.deepEqual([4, 5, 11, 12, 17, 18, 21, 22].map(at), ['night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night']);
});

test('mentions the time and the day', () => {
  const line = (hour: number, minute: number) => timeLine(new Date(2026, 11, 25, hour, minute), 'en-US');
  assert.match(line(8, 5), /^It is 8:05\sAM on Friday, December 25\. \S/);
  assert.match(line(0, 31), /^It is 12:31\sAM on Friday/);
  assert.equal(line(8, 5).split('. ')[1], line(9, 40).split('. ')[1], 'the same all morning');
  assert.notEqual(line(8, 5).split('. ')[1], line(20, 0).split('. ')[1]);
});

test('knows holidays, also the ones that move', () => {
  assert.equal(on(2026, 12, 24), 'Merry Christmas');
  assert.equal(on(2026, 12, 31), 'Happy New Year');
  assert.equal(on(2027, 1, 1), 'Happy New Year');
  assert.equal(on(2026, 11, 26), 'Happy Thanksgiving');
  assert.equal(on(2026, 11, 19), undefined);
  assert.equal(easterSunday(2026).toDateString(), 'Sun Apr 05 2026');
  assert.equal(easterSunday(2027).toDateString(), 'Sun Mar 28 2027');
  assert.equal(on(2027, 3, 29), 'Happy Easter');
  assert.equal(on(2026, 2, 17), 'Happy Lunar New Year');
  assert.equal(on(2026, 3, 20), 'Eid Mubarak');
  assert.equal(on(2026, 12, 5), 'Happy Hanukkah');
  assert.equal(on(2026, 12, 12), 'Happy Hanukkah');
  assert.equal(on(2026, 12, 13), undefined);
  assert.equal(on(2026, 8, 12), undefined);
});
