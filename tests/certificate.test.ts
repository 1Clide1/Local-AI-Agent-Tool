import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isTrusted, loadCertificate, readCertificate } from '../src/server/certificate.js';

test('a client that trusts the authority can connect, others cannot', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tls-'));
  assert.equal(readCertificate(dir), undefined);
  const made = loadCertificate(dir);
  const { key, cert, caFile } = made;
  const server = https.createServer({ key, cert }, (_req, res) => res.end('ok')).listen(0, '127.0.0.1');
  t.after(async () => {
    server.close();
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const get = (host: string, ca?: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      https.get({ host, port, ca, agent: false, family: 4 }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject);
    });

  assert.equal(isTrusted(made), false);
  const ca = await readFile(caFile, 'utf8');
  assert.equal(await get('127.0.0.1', ca), 200);
  assert.equal(await get('localhost', ca), 200);
  await assert.rejects(get('127.0.0.1'));

  assert.equal(loadCertificate(dir).cert, cert);
  // The authority's private key must not be kept.
  assert.deepEqual((await readdir(dir)).sort(), ['ca.crt', 'server.crt', 'server.key']);

  // A key that does not belong to the certificate must not be used.
  await writeFile(path.join(dir, 'server.key'), 'broken');
  assert.equal(readCertificate(dir), undefined);
  assert.notEqual(loadCertificate(dir).cert, cert);
});
