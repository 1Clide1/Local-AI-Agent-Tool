import type { HookCallback, HookInput } from '@anthropic-ai/claude-agent-sdk';
import { textOf } from '../../shared/textOf.js';

const ERROR_LINE = /^.*(?:\berror\b|\bError:|exception|\bnot ok\b|\bfailed\b|not found|cannot find|\bEADDRINUSE\b).*$/im;
const NOT_THERE = /string to replace not found|old_string/i;
const AGAIN = 2;
const STUBBORN = 4;

const METHOD = `Do not try the same again, and do not guess. Find the cause first:
1. Read the first error, not the last one, and the file at the line that it names.
2. Say in one sentence what you expected there and what really happens.
3. Test this with the smallest command or a single log line, for example what a variable or a reply from the internet really holds.
4. If a package is involved, look at its version and its types in node_modules, not at what you remember.
5. Change only the cause, one thing at a time, run the same command again, and remove your log lines.`;
const OTHER_WAY = 'This error has come back several times, so your idea of the cause is wrong. Take back your last changes for it. Search the web for the exact message, or solve this part in a simpler way. Then go on.';
const EDIT_AGAIN = 'The text in the file is not what you think. Read exactly these lines again and copy them, or write the whole function new with one larger piece that you have just read.';

/** So many failed test runs or builds in a row, each perhaps with another error, mean that patching leads nowhere. */
const START_OVER = 6;
/** After this, the model does not find the way out. */
export const GIVES_UP = 14;
const startOver = (times: number): string => `${times} test runs or builds failed one after another, each time after another small change. Patching does not help here, so start this part over, and make it simpler:
1. Read the file of the program and the file of the test once, from the first to the last line.
2. Take only the first failing test. Say in one sentence which of the two files is wrong, and why.
3. Write that file completely new with Write, in the simplest form: one job for each function, no variables at the top that change, and nothing that connects or listens just because the file is imported. For a server, createApp() only returns the app. The test itself connects the database and starts app.listen(0) in before(), and closes both in after().
4. Begin with a single test, and run only this one. Add the next one when it passes.`;
const CHECKS = /\b(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:test|t|build)\b|\b(?:vitest|jest|mocha|tsc)\b|\s--test\b|\b(?:vite|next)\s+build\b/i;
/** Also behind "| tail", which hides that the command failed. */
const FAILS = /^\s*(?:✖|✗|×|not ok\b)|\bfail(?:ed|ing|ures?)?:?\s+[1-9]|\b[1-9]\d* (?:failed|failing)\b|\berror TS\d|Build failed/im;

/** An error without what changes every time, such as numbers, times, paths and colors, so that the same one is recognised. */
export function sameError(output: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const line = ERROR_LINE.exec(output.replace(/\u001b\[[\d;]*m/g, ''))?.[0];
  const short = line?.replace(/(?:[\w.:-]*[\\/])+[^\s:'"()]+/g, '').replace(/\d+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  return short === '' ? undefined : short;
}

function outputOf(input: HookInput): { output: string; hasFailed: boolean } | undefined {
  if (input.hook_event_name === 'PostToolUseFailure') return { output: input.error, hasFailed: true };
  if (input.hook_event_name !== 'PostToolUse') return undefined;
  const answer = (input.tool_response ?? {}) as { stdout?: unknown; stderr?: unknown };
  return { output: `${textOf(answer.stdout)}\n${textOf(answer.stderr)}`, hasFailed: false };
}

/** Commands that try something out. Others, such as reading a log, may show old errors without anything being wrong. */
const TRIES = /\b(?:build|test|tsc|start|lint|eslint|vite|node|npx|python3?|pytest|cargo|go|dotnet|mvn|gradle|make)\b/i;

/**
 * Notices when an agent meets the same error again, and tells it how to look for the cause. Small models otherwise change random things
 * until their memory is full. Give every agent its own. `onLost` is called when nothing helped.
 */
export function bugHunt(onLost?: () => void): HookCallback {
  const seen = new Map<string, number>();
  let failures = 0;
  return (input) => {
    const result = outputOf(input);
    if (!result || !('tool_name' in input) || (input.hook_event_name !== 'PostToolUse' && input.hook_event_name !== 'PostToolUseFailure')) return Promise.resolve({});
    const tell = (additionalContext: string) => Promise.resolve({ hookSpecificOutput: { hookEventName: input.hook_event_name as 'PostToolUse', additionalContext } });
    const given = input.tool_input as { command?: unknown; file_path?: unknown };
    const isEdit = input.tool_name === 'Edit' && NOT_THERE.test(result.output);
    if (!isEdit && (input.tool_name !== 'Bash' || !TRIES.test(textOf(given.command)))) return Promise.resolve({});
    if (!isEdit && CHECKS.test(textOf(given.command))) {
      failures = result.hasFailed || FAILS.test(result.output) ? failures + 1 : 0;
      if (failures >= GIVES_UP) onLost?.();
      if (failures > 0 && failures % START_OVER === 0) return tell(startOver(failures));
    }
    const error = isEdit ? `edit ${textOf(given.file_path)}` : sameError(result.output);
    if (error === undefined) {
      // It works now, so the next error is a new one.
      if (!result.hasFailed) seen.clear();
      return Promise.resolve({});
    }
    const times = (seen.get(error) ?? 0) + 1;
    seen.set(error, times);
    if (times < AGAIN) return Promise.resolve({});
    if (isEdit) return tell(EDIT_AGAIN);
    if (times === AGAIN) return tell(`The same error for the second time: ${error}\n${METHOD}`);
    return times % STUBBORN === 0 ? tell(OTHER_WAY) : Promise.resolve({});
  };
}
