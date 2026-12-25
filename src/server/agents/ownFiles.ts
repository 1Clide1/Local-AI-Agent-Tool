import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { textOf } from '../../shared/textOf.js';

const fingerprint = (content: string) => createHash('sha256').update(content).digest('hex');
/** The same file can be named in several ways. */
const keyOf = (file: string) => path.resolve(file).toLowerCase();

/**
 * Remembers which files the agents created in a mission, and what they wrote into them. Such a file can be replaced without a
 * question, as long as nobody else changed it. Everything that was there before, or that the user touched, still asks.
 */
export class OwnFiles {
  private readonly files = new Map<string, string>();

  /** The file holds exactly what the agents wrote. */
  isUntouched(file: string): boolean {
    const known = this.files.get(keyOf(file));
    return known !== undefined && existsSync(file) && fingerprint(readFileSync(file, 'utf8')) === known;
  }

  /** Called right before an allowed change, while the file still is as it was. */
  note(tool: string, file: string, input: Record<string, unknown>): void {
    if (tool === 'Write') {
      if (!existsSync(file) || this.isUntouched(file)) this.files.set(keyOf(file), fingerprint(textOf(input.content)));
      else this.files.delete(keyOf(file));
    }
    if (tool === 'Edit' && this.isUntouched(file)) {
      const content = readFileSync(file, 'utf8');
      const [before, after] = [textOf(input.old_string), textOf(input.new_string)];
      this.files.set(keyOf(file), fingerprint(input.replace_all === true ? content.split(before).join(after) : content.replace(before, () => after)));
    }
  }
}
