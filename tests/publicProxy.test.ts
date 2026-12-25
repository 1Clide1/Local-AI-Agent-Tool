import assert from 'node:assert/strict';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { startPublicProxy } from '../src/server/web/publicProxy.js';

test('the snapshot proxy refuses addresses on this computer and network', async (t) => {
  let reached = false;
  const local = http.createServer((_req, res) => {
    reached = true;
    res.end('secret');
  });
  await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', resolve));
  const { port } = local.address() as AddressInfo;
  const proxy = await startPublicProxy();
  t.after(() => {
    proxy.close();
    local.close();
  });
  const proxyPort = Number(new URL(proxy.url).port);

  for (const host of ['127.0.0.1', 'localhost']) {
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: proxyPort, path: `http://${host}:${port}/`, agent: false }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject);
    });
    assert.equal(status, 403);
    const tunnel = await new Promise<string>((resolve) => {
      let reply = '';
      const socket = net.connect(proxyPort, '127.0.0.1', () => socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\n\r\n`));
      socket.on('data', (d: Buffer) => (reply += d.toString())).on('close', () => resolve(reply)).on('error', () => undefined);
    });
    assert.doesNotMatch(tunnel, /200/);
  }
  assert.equal(reached, false);
});
