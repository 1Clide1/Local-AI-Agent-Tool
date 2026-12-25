import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Attachment } from '../../shared/types.js';
import { UPLOADS_DIR } from '../config.js';

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

export function safeName(name: string): string {
  const base = path.basename(name.replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex
  return base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(-120) || 'file';
}

async function extractText(name: string, data: Buffer): Promise<string | undefined> {
  if (/\.pdf$/i.test(name)) {
    const { extractText: pdfText } = await import('unpdf');
    const { text } = await pdfText(new Uint8Array(data), { mergePages: true });
    if (!text.trim()) throw new Error('This PDF has no text in it. It may be a scan.');
    return text;
  }
  if (/\.docx$/i.test(name)) {
    const { default: mammoth } = await import('mammoth');
    return (await mammoth.extractRawText({ buffer: data })).value;
  }
  return undefined;
}

export async function removeUploads(chatId: string): Promise<void> {
  await rm(path.join(UPLOADS_DIR, chatId), { recursive: true, force: true });
}

export async function uploadedBytes(chatId: string): Promise<number> {
  const dir = path.join(UPLOADS_DIR, chatId);
  const names = await readdir(dir).catch(() => []);
  const sizes = await Promise.all(names.map((n) => stat(path.join(dir, n)).then((s) => s.size, () => 0)));
  return sizes.reduce((a, b) => a + b, 0);
}

export async function saveUpload(chatId: string, originalName: string, data: Buffer, canSeeImages: boolean): Promise<Attachment> {
  const name = safeName(originalName);
  const image = IMAGE.test(name);
  if (image && !canSeeImages) {
    throw new Error('The current model cannot see images. Start one that can, or add its vision file (see the README).');
  }
  const text = image ? undefined : await extractText(name, data);
  if (!image && text === undefined && data.subarray(0, 8192).includes(0)) {
    throw new Error('Only text, code, PDF and Word files can be read.');
  }
  const dir = path.join(UPLOADS_DIR, chatId);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, text === undefined ? name : `${name}.txt`);
  await writeFile(file, text ?? data);
  return { name, path: file, size: data.length };
}
