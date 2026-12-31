import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Attachment } from '../../shared/types.js';
import { VIDEO_FILE } from '../../shared/media.js';
import { UPLOADS_DIR } from '../config.js';

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

/** Windows gives these names to devices, with any ending. A file called nul.txt would be written into nothing. */
const DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i;

/** Makes a file name safe to use on Windows, which also drops dots and spaces at the end. */
export function safeName(name: string): string {
  const base = path.basename(name.replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex
  const plain = base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').slice(-120).replace(/^[. ]+|[. ]+$/g, '').replace(DEVICE, '_$&');
  return plain || 'file';
}

/** Reads the text of PDF and Word files, which the model cannot open itself. */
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

/** Saves an attached file. PDF and Word files are saved as text, and files that the model cannot read are refused. */
export async function saveUpload(chatId: string, originalName: string, data: Buffer, canSeeImages: boolean): Promise<Attachment> {
  const name = safeName(originalName);
  const image = IMAGE.test(name);
  if (image && !canSeeImages) {
    throw new Error('The current model cannot see images. Start one that can, or add its vision file (see the README).');
  }
  const isVideo = VIDEO_FILE.test(name);
  if (isVideo && !canSeeImages) throw new Error('Videos only help to make pictures and videos, and no model for that is installed.');
  const text = image || isVideo ? undefined : await extractText(name, data);
  if (!image && !isVideo && text === undefined && data.subarray(0, 8192).includes(0)) {
    throw new Error('Only text, code, PDF, Word, pictures and videos can be read.');
  }
  const dir = path.join(UPLOADS_DIR, chatId);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, text === undefined ? name : `${name}.txt`);
  await writeFile(file, text ?? data);
  return { name, path: file, size: data.length };
}
