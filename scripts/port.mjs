// The port of the app, from the terminal or the .env file, for the scripts that run without the app.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import util from 'node:util';

const FILE = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), '.env');
const saved = existsSync(FILE) ? util.parseEnv(readFileSync(FILE, 'utf8')).PORT : undefined;

export const PORT = Number(process.env.PORT ?? (saved || 4317));
