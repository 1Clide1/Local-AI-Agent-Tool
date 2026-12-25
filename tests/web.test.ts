import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchPage, robotsAllows } from '../src/server/web/fetcher.js';
import { assertPublicUrl, isPrivateAddress } from '../src/server/web/guard.js';
import { htmlToPage } from '../src/server/web/page.js';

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
     <p>Some <b>bold</b> <a href="/next#top">link</a></p><script>evil()</script></main></body></html>`,
    'https://site.test/a',
  );
  assert.equal(page.title, 'My page');
  assert.equal(page.markdown, '# Hello\n\nSome **bold** link');
  assert.deepEqual(page.links, ['https://site.test/next']);
});

test('robots.txt: longest match wins and other agents are ignored', () => {
  const robots = 'User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.pdf$';
  assert.equal(robotsAllows(robots, '/'), true);
  assert.equal(robotsAllows(robots, '/private/x'), false);
  assert.equal(robotsAllows(robots, '/private/ok'), true);
  assert.equal(robotsAllows(robots, '/a.pdf'), false);
  assert.equal(robotsAllows(robots, '/a.pdf?x'), true);
  assert.equal(robotsAllows('', '/x'), true);
});
