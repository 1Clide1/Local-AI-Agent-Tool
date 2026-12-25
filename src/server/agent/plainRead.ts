import { z } from 'zod';
import { hook } from './hook.js';

const readResult = z.object({
  type: z.literal('text'),
  file: z.object({ filePath: z.string(), content: z.string(), startLine: z.number(), numLines: z.number(), totalLines: z.number() }),
});

/**
 * The Read tool puts a number in front of every line, and small models take it for a part of the file: they add the
 * numbers up or copy them into edits. The Agent SDK always writes them for text, but not for the cells of a notebook,
 * so the text is handed over as one cell. If it is only a part of the file, a second cell says so.
 */
export const plainRead = hook((input) => {
  const result = input.hook_event_name === 'PostToolUse' ? readResult.safeParse(input.tool_response).data : undefined;
  if (!result?.file.content) return {}; // a picture, for example, or an empty file
  const { filePath, content, startLine, numLines, totalLines } = result.file;
  const end = startLine + numLines - 1;
  const isPart = startLine > 1 || end < totalLines;
  const note = `Only lines ${startLine} to ${end} of ${totalLines} are shown. To see others, use Read with offset and limit.`;
  const cells = [{ cellType: 'code', source: content, cell_id: 'file' }, ...(isPart ? [{ cellType: 'code', source: note, cell_id: 'note' }] : [])];
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: { type: 'notebook', file: { filePath, cells } } } };
});
