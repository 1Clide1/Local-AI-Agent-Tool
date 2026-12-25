import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { z } from 'zod';
import type { HubFile } from '../src/server/hub/huggingFace.js';
import { ModelLinks } from '../src/server/hub/modelLinks.js';
import { HttpStatusError } from '../src/server/web/fetcher.js';

let dir: string;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'links-')); });
after(() => rm(dir, { recursive: true, force: true }));

const DAY = 24 * 60 * 60_000;
const link = (version: string): HubFile => ({ path: 'm.gguf', bytes: 5, sha256: version, url: `https://huggingface.co/o/m/resolve/${version}/m.gguf` });

/** A pretend Hugging Face that holds one version of a file. */
function site(name: string) {
  const state = { version: 'v1', listed: 0, checked: 0, now: 0, isDown: false, isGone: false };
  const reach = () => { if (state.isDown) throw new Error('no connection'); };
  const open = () => new ModelLinks(path.join(dir, name), {
    listFiles: async () => { reach(); state.listed++; if (state.isGone) throw new HttpStatusError(404, 'x'); return [link(state.version)]; },
    isCorrectLink: async (file) => { reach(); state.checked++; return !state.isGone && file.sha256 === state.version; },
  }, () => state.now);
  return { state, open };
}

test('checks a link once, keeps it for a day, and also after a restart', async () => {
  const { state, open } = site('day.json');
  const links = open();
  assert.deepEqual(await links.resolve('o/m', 'm.gguf'), [link('v1')]);
  await links.resolve('o/m', 'm.gguf');
  assert.deepEqual(await open().resolve('o/m', 'm.gguf'), [link('v1')]);
  assert.deepEqual([state.listed, state.checked], [1, 1]);
  state.now = 2 * DAY;
  await links.resolve('o/m', 'm.gguf');
  assert.deepEqual([state.listed, state.checked], [1, 2]);
  assert.match(await readFile(path.join(dir, 'day.json'), 'utf8'), /resolve\/v1/);
});

test('checks again right before a download, and replaces a link whose file was changed', async () => {
  const { state, open } = site('changed.json');
  const links = open();
  await links.resolve('o/m', 'm.gguf');
  state.version = 'v2';
  assert.deepEqual(await links.resolve('o/m', 'm.gguf', { isStrict: true }), [link('v2')]);
});

test('never gives out a link to a file that is gone or wrong', async () => {
  const { state, open } = site('gone.json');
  const links = open();
  await links.resolve('o/m', 'm.gguf');
  state.isGone = true;
  await assert.rejects(links.resolve('o/m', 'm.gguf', { isStrict: true }), /not on Hugging Face any more/);
  await assert.rejects(links.resolve('o/m', 'm.gguf'), /not on Hugging Face any more/);
  await assert.rejects(links.resolve('o/m', 'other.gguf'), /not on Hugging Face any more/);
});

test('a connection problem is not mistaken for a missing file', async () => {
  const { state, open } = site('down.json');
  const links = open();
  await links.resolve('o/m', 'm.gguf');
  state.isDown = true;
  await assert.rejects(links.resolve('o/m', 'm.gguf', { isStrict: true }), /no connection/);
  state.isDown = false;
  assert.deepEqual(await links.resolve('o/m', 'm.gguf'), [link('v1')]);
});

test('searches are kept for a day, and an old result helps while the site is down', async () => {
  const { state, open } = site('search.json');
  const links = open();
  const names = z.array(z.string());
  let calls = 0;
  const load = async () => { if (state.isDown) throw new Error('no connection'); return [`result ${++calls}`]; };
  assert.deepEqual(await links.search('q', names, load), ['result 1']);
  assert.deepEqual(await links.search('q', names, load), ['result 1']);
  state.now = 2 * DAY;
  state.isDown = true;
  assert.deepEqual(await links.search('q', names, load), ['result 1']);
  await assert.rejects(links.search('new', names, load), /no connection/);
  state.isDown = false;
  assert.deepEqual(await links.search('q', names, load), ['result 2']);
});
