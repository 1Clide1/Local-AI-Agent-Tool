import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { placeFor, proofOf } from '../src/server/agents/goTo.js';

let dir: string;
let coding: string;
let shop: string;
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'goto-'));
  coding = path.join(dir, 'Coding');
  shop = path.join(coding, 'my-shop');
  for (const folder of [path.join(shop, 'src'), path.join(coding, 'notes'), path.join(dir, 'Other', 'notes')]) await mkdir(folder, { recursive: true });
  await writeFile(path.join(shop, 'prices.txt'), 'apple 2');
});
after(() => rm(dir, { recursive: true, force: true }));
const at = (text: string, isFirst = false, current = path.join(dir, 'Other')) => placeFor(text, current, isFirst, [coding, path.join(dir, 'Other')], () => true); // the folder for temporary files is a protected place

test('"go to the folder" is a whole request, and needs no question', async () => {
  for (const text of ['go to the coding folder', 'Go to my Coding folder.', 'please navigate to the coding folder', 'now go to the coding folder and tell me what is in it', 'Go to the coding folder, prove that you did', `cd ${coding}`, `go to ${coding}`]) {
    assert.deepEqual(await at(text), { kind: 'go', folder: coding, isAll: true }, text);
  }
});

test('goes there first when there is more to do', async () => {
  for (const text of ['Go to my shop and add a file total.txt', `In the folder ${shop}, fix the tests`, 'work in the folder my shop. Then build a page']) assert.deepEqual(await at(text), { kind: 'go', folder: shop, isAll: false }, text);
  // A new goal that only names its folder.
  assert.deepEqual(await at('there is a folder in my coding folder called my shop. rewrite the app', true), { kind: 'go', folder: shop, isAll: false });
});

test('asks when several folders have the name, and says when there is none', async () => {
  const place = await at('go to the notes folder', false, shop);
  assert.equal(place?.kind, 'choose');
  assert.deepEqual(place.kind === 'choose' && place.folders.toSorted(), [path.join(coding, 'notes'), path.join(dir, 'Other', 'notes')]);
  assert.deepEqual(await at('go to the folder invoices'), { kind: 'missing', isAll: true });
  assert.deepEqual(await at(`go to ${path.join(dir, 'nothing')}`), { kind: 'missing', isAll: true });
});

test('stays where it is when a folder is only mentioned', async () => {
  for (const text of ['Move prices.txt to the folder src', 'Compare the result with the notes', 'Go to https://example.com and read the news', 'Make it blue']) assert.equal(await at(text), undefined, text);
});

test('never works in folders of the system', async () => {
  assert.deepEqual(await placeFor(`go to ${os.homedir()}`, coding, false), { kind: 'forbidden', folder: os.homedir(), isAll: true });
});

test('proves where it is with what is there', async () => {
  const text = await proofOf(shop);
  assert.ok(text.includes(shop));
  assert.match(text, /1 folder: src\. 1 file: prices\.txt\./);
  assert.match(await proofOf(path.join(coding, 'notes')), /It is empty/);
});

test('a folder that only belongs to the program is no place to go to', async () => {
  // Both once led to the question which of several folders is meant.
  assert.equal(await at('Build an expense tracker. Every command adds one line to the file changes.log in the Coding folder.'), undefined);
  assert.equal(await at('Build a tracker in this folder, and open the Coding folder for the entries.', true), undefined);
  assert.equal((await at('In the Coding folder, add a button to the page.'))?.kind, 'go');
});
