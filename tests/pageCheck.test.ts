import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { pageOf, wrongWithPage } from '../src/server/agents/pageCheck.js';
import { hasBrowser } from '../src/server/platform.js';

test('finds the page that a goal names', () => {
  assert.equal(pageOf('npm start serves the app at http://localhost:3000.'), 'http://localhost:3000');
  assert.equal(pageOf('Read https://example.com:8080/a'), undefined);
});

test('looks at the page of an app, as a person would', { skip: !hasBrowser() }, async () => {
  let html = '';
  const server = http.createServer((req, res) => {
    if (req.url === '/') return void res.setHeader('content-type', 'text/html').end(html);
    res.writeHead(500).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const goal = `Show graphs at http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { signal } = new AbortController();
  try {
    html = '<h1>Prices of today and more</h1><canvas></canvas><script>const c = document.querySelector("canvas").getContext("2d"); c.fillRect(0, 0, 50, 50);</script>';
    assert.deepEqual(await wrongWithPage(goal, signal), []);
    html = '<h1>Prices of today and more</h1><p>Loading...</p><canvas></canvas><script>console.error("category is not a registered scale"); fetch("/api/prices"); missing();</script>';
    const wrong = (await wrongWithPage(goal, signal)).join('\n');
    for (const part of [/missing is not defined/, /not a registered scale/, /\/api\/prices answers with 500/, /still says that it is loading/, /no graph/]) assert.match(wrong, part);
  } finally {
    server.closeAllConnections();
    server.close();
  }
  assert.match((await wrongWithPage(goal, signal)).join(), /nothing answers/);
});
