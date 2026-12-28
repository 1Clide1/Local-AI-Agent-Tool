// Builds the page. Every file has its fingerprint in its name, so browsers can keep it for good and still never show an old version.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync } from 'node:zlib';

const DONE = 'public/build';
/** Built here first, so that an app that runs keeps its page, and two builds at once cannot take files from each other. */
const OUT = `public/.build-${process.pid}`;
/** Smaller files do not get to the phone any sooner when they are packed. */
const PACK_FROM_BYTES = 1000;

rmSync(OUT, { recursive: true, force: true });
const { metafile } = await build({
  entryPoints: ['src/client/main.tsx', 'public/styles.css'],
  bundle: true,
  splitting: true,
  minify: true,
  target: 'es2022',
  format: 'esm',
  jsx: 'automatic',
  outdir: OUT,
  entryNames: '[name]-[hash]',
  metafile: true,
  // Only the tools for developers load them.
  sourcemap: true,
});
const builtFrom = (source) => {
  const file = Object.entries(metafile.outputs).find(([, output]) => output.entryPoint === source)?.[0];
  if (!file) throw new Error(`${source} was not built`);
  return `build/${path.basename(file)}`;
};
const page = readFileSync('public/index.html', 'utf8').replace('build/main.js', builtFrom('src/client/main.tsx')).replace('styles.css', builtFrom('public/styles.css'));

const files = readdirSync(OUT).filter((file) => !file.endsWith('.map'));
for (const file of files) {
  const content = readFileSync(path.join(OUT, file));
  if (content.length > PACK_FROM_BYTES) writeFileSync(path.join(OUT, `${file}.br`), brotliCompressSync(content));
}
writeFileSync(path.join(OUT, 'index.html'), page);
// The service worker reads this list. A changed list is how browsers notice a new version.
const startPage = ['offline.html', 'offline.js', 'service-worker.js'].map((file) => readFileSync(`public/${file}`, 'utf8'));
const version = createHash('sha256').update([...files, ...startPage].join()).digest('hex').slice(0, 12);
writeFileSync(path.join(OUT, 'files.js'), `self.BUILD = ${JSON.stringify({ version, files: files.map((file) => `build/${file}`) })};\n`);

rmSync(DONE, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
try {
  renameSync(OUT, DONE);
} catch {
  // Another build was a moment quicker, or a program still reads a file of the old one.
  cpSync(OUT, DONE, { recursive: true, force: true });
  rmSync(OUT, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
