import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fullTime, groupChats, shortTime, startsOpen } from '../src/shared/chatGroups.js';

const now = new Date(2026, 11, 29, 14, 30);
const at = (month: number, day: number, hour = 12, year = 2026) => new Date(year, month - 1, day, hour).getTime();

test('groups chats by the day when they last changed, with the pinned ones on top', () => {
  const chats = [
    { id: 'old', updatedAt: at(3, 5) }, { id: 'today', updatedAt: at(12, 29, 0) }, { id: 'later', updatedAt: at(12, 29, 13) }, { id: 'yesterday', updatedAt: at(12, 28, 23) },
    { id: 'week', updatedAt: at(12, 22, 1) }, { id: 'month', updatedAt: at(12, 1) }, { id: 'pin-old', updatedAt: at(1, 2), isPinned: true as const }, { id: 'pin-new', updatedAt: at(12, 29), isPinned: true as const },
  ];
  assert.deepEqual(groupChats(chats, now).map((g) => [g.name, ...g.chats.map((c) => c.id)]), [
    ['Pinned', 'pin-new', 'pin-old'], ['Today', 'later', 'today'], ['Yesterday', 'yesterday'], ['Last 7 days', 'week'], ['Last 30 days', 'month'], ['March 2026', 'old'],
  ]);
  assert.deepEqual(groupChats([], now), []);
  assert.deepEqual(['Pinned', 'Today', 'Last 30 days', 'March 2026'].map(startsOpen), [true, true, false, false]);
});

test('shows only the time for today, and the day for everything before', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  assert.equal(plain(shortTime(at(12, 29, 13), now)), '1:00 PM');
  assert.match(plain(shortTime(at(12, 28), now)), /^Dec 28.*12:00 PM$/);
  assert.match(plain(shortTime(at(12, 28, 12, 2025), now)), /Dec 28, 2025/);
  assert.match(plain(fullTime(at(12, 29, 13))), /^Tuesday, December 29, 2026.*1:00 PM$/);
});
