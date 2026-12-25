import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { HotCache } from '../src/server/library/hotCache.js';
import { LIBRARY_FOLDER, Library } from '../src/server/library/library.js';
import { must } from '../src/shared/must.js';

let root: string;
let library: Library;
before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'library-'));
  library = new Library(async () => [root]);
});
after(() => rm(root, { recursive: true, force: true }));

test('hot cache evicts the least used entry, not the oldest', () => {
  const cache = new HotCache(10);
  cache.set('popular', '12345');
  cache.get('popular');
  cache.set('rare', '12345');
  cache.set('new', '12345');
  assert.equal(cache.peek('popular'), '12345');
  assert.equal(cache.peek('rare'), undefined);
});

test('hot cache skips values larger than itself', () => {
  const cache = new HotCache(3);
  cache.set('big', '12345');
  assert.equal(cache.peek('big'), undefined);
});

test('saves, searches and reads pages, and counts reads', async () => {
  await library.save(root, { url: 'https://a.test/cats', title: 'Cats', markdown: 'Cats sleep a lot.' });
  await library.save(root, { url: 'https://a.test/dogs', title: 'Dogs', markdown: 'Dogs bark at cats.' });
  const hits = await library.search('cats');
  assert.equal(hits[0]?.title, 'Cats');
  assert.equal(hits.length, 2);
  assert.equal((await library.search('cats', 5, root)).length, 2);
  assert.equal((await library.search('cats', 5, 'Q')).length, 0);
  assert.match((await library.read(must(hits[0], 'hit').id))?.text ?? '', /sleep a lot/);
  assert.equal((await library.search('cats'))[0]?.hits, 1);
});

test('concurrent saves keep every entry, and saving again replaces', async () => {
  await Promise.all(
    [1, 2, 3, 4, 5].map((n) => library.save(root, { url: `https://b.test/${n}`, title: `Zebra ${n}`, markdown: 'x' })),
  );
  await library.save(root, { url: 'https://b.test/1', title: 'Zebra 1', markdown: 'changed' });
  assert.equal((await library.search('zebra', 20)).length, 5);
});

test('a damaged index does not break the other drives', async () => {
  const other = await mkdtemp(path.join(os.tmpdir(), 'damaged-'));
  await mkdir(path.join(other, LIBRARY_FOLDER));
  await writeFile(path.join(other, LIBRARY_FOLDER, 'index.json'), '{oops');
  assert.equal((await new Library(async () => [other, root]).search('cats'))[0]?.title, 'Cats');
  await rm(other, { recursive: true });
});

test('ignores index entries that point outside the library', async () => {
  const other = await mkdtemp(path.join(os.tmpdir(), 'evil-'));
  await writeFile(path.join(other, 'secret.txt'), 'secret');
  await mkdir(path.join(other, LIBRARY_FOLDER));
  const entry = { id: 'x', url: 'https://x.test', title: 'x', file: '../secret.txt', savedAt: '', hits: 0 };
  await writeFile(path.join(other, LIBRARY_FOLDER, 'index.json'), JSON.stringify([entry]));
  assert.equal(await new Library(async () => [other]).read('x'), undefined);
  assert.equal(await readFile(path.join(other, 'secret.txt'), 'utf8'), 'secret');
  await rm(other, { recursive: true });
});

test('saving only media later keeps the text that was saved before', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lib-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const library = new Library(async () => [root]);
  const page = { url: 'https://site.test/a', title: 'A page' };
  await library.save(root, { ...page, markdown: 'First part.\n\nSecond part.', media: ['a.jpg'] });
  const file = await library.save(root, { ...page, media: ['b.png'] });
  const text = await readFile(file, 'utf8');
  assert.match(text, /First part\.\n\nSecond part\./);
  assert.match(text, /a\.jpg\nSaved file: b\.png/);
});
