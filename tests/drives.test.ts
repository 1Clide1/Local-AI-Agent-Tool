import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readKinds } from '../src/server/driveKinds.js';
import { drivesInWords, placeInWords } from '../src/shared/drives.js';

test('reads which drives are SSDs, and leaves out what Windows does not know', () => {
  const answer = JSON.stringify([{ letter: 'C', type: 'SSD' }, { letter: 'd', type: 'HDD' }, { letter: 'E', type: 'Unspecified' }, { letter: 'F', type: '' }]);
  assert.deepEqual(readKinds(`${answer}\r\n`), { 'C:\\': 'ssd', 'D:\\': 'hdd' });
  for (const nothing of ['', '[]', '{"letter":"C"}']) assert.deepEqual(readKinds(nothing), {});
});

test('says in words what the drives are', () => {
  assert.equal(drivesInWords({ 'G:\\': 'ssd', 'C:\\': 'ssd', 'E:\\': 'hdd', 'D:\\': 'hdd', 'F:\\': 'hdd' }), 'C: and G: are SSDs. D:, E: and F: are hard disks.');
  assert.equal(drivesInWords({ 'C:\\': 'ssd' }), 'C: is an SSD.');
  assert.equal(drivesInWords({}), '');
  assert.deepEqual([placeInWords('C:\\', 'ssd'), placeInWords('D:\\', 'hdd'), placeInWords('E:\\', undefined)], ['C: SSD', 'D: hard disk', 'Drive E:']);
});
