import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchPage, robotsAllows } from '../src/server/web/fetcher.js';
import { foundPages, usedEngines } from '../src/shared/searchEngines.js';
import { blocksReaders, buildQuery, compareResults, parseResults, parseWikipedia } from '../src/server/web/search.js';
import { assertPublicUrl, isPrivateAddress } from '../src/server/web/guard.js';
import { explain } from '../src/server/web/fetcher.js';
import { htmlToPage } from '../src/server/web/page.js';

test('reads search results and skips ads', () => {
  const html = `<div class="result result--ad"><a class="result__a" href="https://ad.test">Ad</a></div>
    <div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.test%2Fx&rut=1"> A <b>site</b></a>
    <a class="result__snippet">Some text</a></div>`;
  assert.deepEqual(parseResults(html), [{ title: 'A site', url: 'https://a.test/x', snippet: 'Some text' }]);
});

test('recognises private addresses', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(a), true, a);
  }
  for (const a of ['1.1.1.1', '172.32.0.1', '2606:4700::1111']) assert.equal(isPrivateAddress(a), false, a);
});

test('rejects private and non-web URLs, including names that resolve locally', async () => {
  for (const u of ['http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/', 'file:///c:/x']) {
    assert.throws(() => assertPublicUrl(u), Error, u);
  }
  await assert.rejects(fetchPage('http://localhost:4317/'));
});

test('extracts readable content and absolute links', () => {
  const page = htmlToPage(
    `<html><head><title> My  page </title></head><body><nav>Menu</nav><main><h1>Hello</h1>
     <p>Some <b>bold</b> <a href="/next#top">link</a></p><video src="/v.mp4"></video><img src="/a.png"><img src="/dot.gif" width="1"><script>evil()</script></main></body></html>`,
    'https://site.test/a',
  );
  assert.equal(page.title, 'My page');
  assert.equal(page.markdown, '# Hello\n\nSome **bold** link');
  assert.deepEqual(page.links, ['https://site.test/next']);
  assert.deepEqual(page.images, ['https://site.test/a.png']);
  assert.deepEqual(page.videos, ['https://site.test/v.mp4']);
});

test('robots.txt: longest match wins and other agents are ignored', () => {
  const robots = 'User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.pdf$';
  assert.equal(robotsAllows(robots, '/'), true);
  assert.equal(robotsAllows(robots, '/private/x'), false);
  assert.equal(robotsAllows(robots, '/private/ok'), true);
  assert.equal(robotsAllows(robots, '/a.pdf'), false);
  assert.equal(robotsAllows(robots, '/a.pdf?x'), true);
  assert.equal(robotsAllows('', '/x'), true);
  assert.equal(robotsAllows(`${robots}\n\nUser-agent: local-ai-agent\nDisallow: /`, '/'), false);
});

test('knows which sites turn programs away', () => {
  assert.equal(blocksReaders('https://old.reddit.com/r/x'), true);
  assert.equal(blocksReaders('https://www.google.com/search?q=x'), true);
  assert.equal(blocksReaders('https://developers.google.com/maps'), false);
  assert.equal(blocksReaders('https://notreddit.com/'), false);
});

test('limits a search to one site', () => {
  assert.equal(buildQuery('best model', 'reddit.com'), 'site:reddit.com best model');
  assert.equal(buildQuery('best model'), 'best model');
});

test('uses every search engine unless the model limits it', () => {
  assert.deepEqual(usedEngines({}), ['duckduckgo', 'wikipedia', 'reddit']);
  assert.deepEqual(usedEngines({ engines: ['reddit'] }), ['reddit']);
  assert.deepEqual(usedEngines({ engines: ['google'] }), ['duckduckgo', 'wikipedia', 'reddit']);
  assert.deepEqual(usedEngines({ site: 'reddit.com' }), ['reddit']);
  assert.deepEqual(usedEngines({ site: 'nodejs.org', engines: ['wikipedia'] }), ['duckduckgo']);
});

test('compares engines: shared pages come once, and a failing engine is named', () => {
  const page = (url: string) => ({ title: url, url, snippet: '' });
  const text = compareResults([
    { engine: 'duckduckgo', results: [page('https://www.a.org/x/'), page('https://b.org')] },
    { engine: 'wikipedia', results: [page('http://a.org/x#top')] },
    { engine: 'reddit', results: [], error: 'Failed: busy' },
  ]);
  assert.match(text, /a\.org\/x\/ \(also found by Wikipedia\)/);
  assert.match(text, /## Wikipedia\nNothing new/);
  assert.match(text, /## Reddit\nFailed: busy/);
  assert.deepEqual(foundPages(text).map((p) => [p.engine, p.url]), [['duckduckgo', 'https://www.a.org/x/'], ['duckduckgo', 'https://b.org']]);
});

test('reads Wikipedia results', () => {
  const json = { query: { search: [{ title: 'Node.js', snippet: 'A <span class="searchmatch">runtime</span> &amp; more' }] } };
  assert.deepEqual(parseWikipedia(json), [{ title: 'Node.js', url: 'https://en.wikipedia.org/wiki/Node.js', snippet: 'A runtime & more' }]);
});

test('a missing internet connection is explained', () => {
  const offline = new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) });
  assert.match(explain(offline, 'example.com').message, /Could not reach example\.com\. Check the internet connection/);
  const other = new TypeError('fetch failed', { cause: Object.assign(new Error('reset'), { code: 'ECONNRESET' }) });
  assert.equal(explain(other, 'example.com'), other);
});
