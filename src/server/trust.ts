// Run with `npm run trust`: makes the app's certificate and asks Windows to trust it.
import { spawnSync } from 'node:child_process';
import { loadCertificate } from './certificate.js';
import { TLS_DIR } from './config.js';

const { caFile } = loadCertificate(TLS_DIR);
const { status } = spawnSync('certutil', ['-user', '-addstore', 'Root', caFile], { stdio: 'inherit' });
console.log(
  status === 0
    ? '\nDone. Restart the app and your browser. The app now runs on HTTPS.'
    : '\nThe certificate was not added. The app keeps running on HTTP.',
);
process.exitCode = status === 0 ? 0 : 1;
