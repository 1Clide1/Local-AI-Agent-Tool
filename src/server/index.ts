import { spawn } from 'node:child_process';
import { createApp } from './app.js';
import { ChatStore } from './chats/chatStore.js';
import { APP_PORT, CHATS_DIR } from './config.js';
import { Library } from './library/library.js';
import { LlamaServer } from './llama/llamaServer.js';

const llama = new LlamaServer();
const app = createApp({ chats: new ChatStore(CHATS_DIR), library: new Library(), llama });
const url = `http://127.0.0.1:${APP_PORT}`;

const server = app.listen(APP_PORT, '127.0.0.1', (error?: Error) => {
  if (error) {
    console.error(`Could not start on ${url}: ${error.message}`);
    process.exit(1);
  }
  console.log(`Qwen Harness is running at ${url}`);
  llama.start().catch((e: Error) => console.error(`The model did not start: ${e.message}`));
  if (process.platform === 'win32' && !process.env.NO_OPEN) {
    // Edge's app mode gives a plain window without tabs or an address bar.
    spawn('cmd', ['/c', 'start', '', 'msedge', `--app=${url}`], { windowsHide: true, stdio: 'ignore' });
  }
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
