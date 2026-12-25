import { rmSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { LOGIN_FILE } from '../config.js';
import { errorText } from '../../shared/errors.js';
import { Login, MIN_PASSWORD } from './login.js';

/** `npm run password`: sets the password and the address of a server that has no screen. */
const line = createInterface({ input: process.stdin, output: process.stdout });
// Read as a stream, so that a script can also send both answers at once.
const answers = line[Symbol.asyncIterator]();
async function ask(question: string): Promise<string> {
  process.stdout.write(question);
  const answer = await answers.next();
  return answer.done ? '' : answer.value;
}
try {
  const password = await ask(`New password, at least ${MIN_PASSWORD} characters (it is shown while you type): `);
  const host = await ask('Address of the private tunnel or proxy, such as my-server.example.ts.net (empty for none): ');
  let login: Login;
  try {
    login = new Login(LOGIN_FILE);
  } catch {
    rmSync(LOGIN_FILE); // damaged
    login = new Login(LOGIN_FILE);
  }
  await login.setPassword(password);
  if (host.trim()) login.setHosts([host]);
  console.log('Saved. Restart the app if it is running.');
} catch (error) {
  console.error(errorText(error));
  process.exitCode = 1;
} finally {
  line.close();
}
