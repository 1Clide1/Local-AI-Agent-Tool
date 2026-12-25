import http from 'node:http';
import https from 'node:https';
import { warmUp } from './agent/agent.js';
import { createApp } from './app.js';
import { ChatStore } from './chats/chatStore.js';
import { removeUploads } from './chats/uploads.js';
import { isTrusted, readCertificate } from './certificate.js';
import { APP_PORT, CHATS_DIR, TLS_DIR, loadSettings } from './config.js';
import { Library } from './library/library.js';
import { LlamaServer } from './llama/llamaServer.js';
import { openBrowser } from './openWith.js';

const llama = new LlamaServer();
const library = new Library();
const chats = new ChatStore(CHATS_DIR);
llama.warmUp = () => warmUp({ llama, library, chats, settings: loadSettings() });
const app = createApp({ chats, library, llama });

/** Chats that were in the recycle bin for too long, with their uploaded files. */
async function emptyRecycleBin(): Promise<void> {
  await Promise.all((await chats.removeExpired()).map(removeUploads));
}
const reportCleanup = (error: Error) => console.error(`Could not empty the recycle bin: ${error.message}`);
void emptyRecycleBin().catch(reportCleanup);
setInterval(() => void emptyRecycleBin().catch(reportCleanup), 60 * 60_000).unref();
// HTTPS only without a browser warning: until the certificate is trusted, plain HTTP on this computer is used.
const certificate = readCertificate(TLS_DIR);
const secure = certificate && isTrusted(certificate) ? certificate : undefined;
const url = `${secure ? 'https' : 'http'}://localhost:${APP_PORT}`;

const server = secure ? https.createServer({ key: secure.key, cert: secure.cert }, app) : http.createServer(app);
server.on('error', (error) => {
  console.error(`Could not start on ${url}: ${error.message}`);
  process.exit(1);
});
server.listen(APP_PORT, '127.0.0.1', () => {
  console.log(`Local AI Agent is running at ${url}`);
  if (!process.env.NO_OPEN) openBrowser(url);
});

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  server.close();
  await llama.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGBREAK', shutdown);
