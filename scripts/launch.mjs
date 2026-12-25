// Starts the app without a terminal window. Used by the desktop shortcut and the "Start the harness" button.
// With --open it also opens the app in its own window, except for the button, whose page is already open.
// Anything else on the command line is ignored, because websites can trigger the button's link.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT ?? 4317);
const SERVER = path.join(ROOT, 'dist/server/index.js');
const ADDRESS = path.join(ROOT, '.harness/address');
const WAIT_MS = 60_000;

const isRunning = () =>
  new Promise((resolve) => {
    const socket = net.connect(PORT, '127.0.0.1');
    const finish = (answer) => {
      socket.destroy();
      resolve(answer);
    };
    socket.once('connect', () => finish(true)).once('error', () => finish(false));
  });

const changedAt = (file) => (existsSync(file) ? statSync(file).mtimeMs : 0);
const newestIn = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((file) => changedAt(path.join(dir, file))));

/** Chrome or Edge, which can show a page as an app window. */
function findBrowser() {
  const { env } = process;
  const places = {
    win32: ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
      .flatMap((file) => [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map((folder) => path.join(folder, file))),
    darwin: ['Google Chrome', 'Microsoft Edge'].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`),
    linux: ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].map((name) => `/usr/bin/${name}`),
  };
  return places[process.platform]?.find((file) => existsSync(file));
}

mkdirSync(path.dirname(ADDRESS), { recursive: true });
const log = openSync(path.join(ROOT, '.harness/app.log'), 'w');
const npm = (...args) => {
  const { status } = spawnSync('npm', args, { cwd: ROOT, shell: true, windowsHide: true, stdio: ['ignore', log, log] });
  if (status !== 0) process.exit(1); // the log says why
};

if (!(await isRunning())) {
  rmSync(ADDRESS, { force: true });
  if (!existsSync(path.join(ROOT, 'node_modules'))) npm('install');
  if (changedAt(SERVER) < Math.max(newestIn(path.join(ROOT, 'src')), changedAt(path.join(ROOT, 'package.json')))) npm('run', 'build');
  spawn(process.execPath, [SERVER], {
    cwd: ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, NO_OPEN: '1', LOAD_MODEL: '1' },
  }).unref();
  const deadline = Date.now() + WAIT_MS;
  while (!(await isRunning()) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 200));
}

const isButton = process.argv.some((argument) => argument.startsWith('local-ai-agent:'));
if (process.argv.includes('--open') && !isButton) {
  const url = existsSync(ADDRESS) ? readFileSync(ADDRESS, 'utf8') : `http://localhost:${PORT}`;
  const browser = findBrowser();
  // An app window has no tabs or address bar. Other browsers cannot open one.
  if (browser) spawn(browser, [`--app=${url}`], { detached: true, stdio: 'ignore' }).unref();
  else if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { windowsHide: true, stdio: 'ignore' });
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}
