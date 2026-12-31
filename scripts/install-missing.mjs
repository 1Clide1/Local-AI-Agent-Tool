// Installs the packages before the first start, so that "npm start" works right after "git clone".
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** npm writes this file last, so it is missing after an install that was stopped halfway. */
if (!existsSync('node_modules/.package-lock.json')) {
  console.log('First start: installing the packages that the app needs. This takes about a minute.');
  const { status } = spawnSync('npm install --no-fund --no-audit', { stdio: 'inherit', shell: true });
  if (status !== 0) {
    console.error('The packages could not be installed. Check the internet connection, then run "npm install" and "npm start" again.');
    process.exit(1);
  }
}
