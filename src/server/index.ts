import { rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { warmUp } from './agent/agent.js';
import { createApp } from './app.js';
import { ChatStore } from './chats/chatStore.js';
import { removeChatFiles } from './chats/chatFiles.js';
import { isTrusted, readCertificate } from './certificate.js';
import { ADDRESS_FILE, APP_PORT, CHATS_DIR, TLS_DIR, loadSettings } from './config.js';
import { Engines } from './engines.js';
import { Library } from './library/library.js';
import { LlamaServer } from './llama/llamaServer.js';
import { installedModels } from './llama/models.js';
import { MediaServer } from './media/mediaServer.js';
import { waitForOldEngines } from './oldEngines.js';
import { readComputer } from './setup/setup.js';
import { openBrowser } from './openWith.js';
import { errorText } from '../shared/errors.js';

const llama = new LlamaServer();
const library = new Library();
const chats = new ChatStore(CHATS_DIR);
llama.warmUp = () => warmUp({ llama, library, chats, settings: loadSettings() });
const engines = new Engines(llama, new MediaServer(), installedModels, loadSettings);
const app = createApp({ chats, library, llama, engines, shutDown: () => void shutdown() });

/** Chats that were in the recycle bin for too long, with their files. */
async function emptyRecycleBin(): Promise<void> {
  await Promise.all((await chats.removeExpired()).map(removeChatFiles));
}
const reportCleanup = (error: Error) => console.error(`Could not empty the recycle bin: ${error.message}`);
void emptyRecycleBin().catch(reportCleanup);
setInterval(() => void emptyRecycleBin().catch(reportCleanup), 60 * 60_000).unref();
// HTTPS only without a browser warning: until the certificate is trusted, plain HTTP on this computer is used.
const certificate = readCertificate(TLS_DIR);
const secure = certificate && isTrusted(certificate) ? certificate : undefined;
const url = `${secure ? 'https' : 'http'}://localhost:${APP_PORT}`;

const server = secure ? https.createServer({ key: secure.key, cert: secure.cert }, app) : http.createServer(app);
/** Whether the program that already uses the port is this app. */
const isThisApp = () => fetch(`${url}/api/status`, { headers: { 'x-harness': '1' } }).then((r) => r.ok, () => false);
/** Another copy of the app may be running already. Then its page is opened. */
async function explainFailedStart(error: NodeJS.ErrnoException): Promise<void> {
  if (error.code === 'EADDRINUSE' && (await isThisApp())) {
    console.log(`Local AI Agent is already running at ${url}`);
    if (!process.env.NO_OPEN) openBrowser(url);
    process.exit(0);
  }
  console.error(`Could not start on ${url}: ${error.message}`);
  process.exit(1);
}
server.on('error', (error) => void explainFailedStart(error));
// Without the first, a quick restart could talk to the engine of the run before. The second finds out whether this is a weak computer.
await Promise.all([waitForOldEngines(), readComputer()]);
server.listen(APP_PORT, '127.0.0.1', () => {
  console.log(`Local AI Agent is running at ${url}`);
  writeFileSync(ADDRESS_FILE, url);
  if (!process.env.NO_OPEN) openBrowser(url);
  // Set by the start button and the desktop shortcut, so that one click makes everything ready.
  if (process.env.LOAD_MODEL) engines.switchTo('chat').catch((error: unknown) => console.error(`Could not load the last model: ${errorText(error)}`));
});

let closing = false;
/** Stops the model, which first saves the open conversation, and then the app. */
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  server.close();
  rmSync(ADDRESS_FILE, { force: true });
  await engines.stop();
  process.exit(0);
}
// The last one means that the terminal window was closed.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, () => void shutdown());
