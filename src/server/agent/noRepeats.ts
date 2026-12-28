import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isInside } from './guardrails.js';
import { hook } from './hook.js';
import { PREFIX, realCall } from './moreTools.js';
import { textOf } from '../../shared/textOf.js';

const LOOK = 'You already made exactly this call, and its result is above. Do not repeat it. Answer the user now with what you have.';
const CHANGE = 'You just did exactly this, and nothing changed since then. Doing it again does not help. Go on with the next step: run or check the result, or change something else.';

/** So many useless calls in one round, and the model will not find a way out by itself. */
const MOST_REFUSALS = 4;
const MAX_RUNS = 2;
const CIRCLE = 'You are going in circles: you ran this command twice already, and no file was changed since then. Commands already start in the chosen folder, so use file names without a path, such as "node name.js". If the goal is reached, report it.';
const WEB = `Do not use commands for the web. Use the tool ${PREFIX}web_search with a query, or ${PREFIX}web_fetch with a url.`;
const OTHER_WEBSITE = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b(?![\s\S]*(localhost|127\.0\.0\.1))/i;

const refuse = (permissionDecisionReason: string) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse' as const, permissionDecision: 'deny' as const, permissionDecisionReason } });

/** Work can be handed out twice, and reports can be corrected. */
const ALWAYS_NEW = new Set([`${PREFIX}delegate`, `${PREFIX}team`, `${PREFIX}report`]);
/** After these, the same call can have another result. */
const CHANGES_THINGS = new Set(['Write', 'Edit', 'Bash']);

/**
 * Small models sometimes make the same call again and again. The result is still in the chat, so a repeat is refused. Use one per answer. With
 * `folder`, files outside it are refused as well, because small models mix up long paths.
 */
export function noRepeats(folder?: string, onStuck?: () => void): HookCallback {
  let refusals = 0;
  const refuseRepeat = (reason: string) => {
    if (++refusals >= MOST_REFUSALS) onStuck?.();
    return refuse(reason);
  };
  const done = new Set<string>();
  /** The latest change, if nothing else was changed after it. */
  let lastChange: string | undefined;
  /** How often each command ran since a file was changed, to notice someone going in circles. */
  const runs = new Map<string, number>();
  return hook((input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const call = realCall(input.tool_name, input.tool_input);
    if (ALWAYS_NEW.has(call.tool)) return {};
    const key = JSON.stringify(call.tool === 'Bash' ? { tool: call.tool, command: call.input.command } : call);
    if (CHANGES_THINGS.has(call.tool)) {
      // Small models fetch websites with commands and then fight with the raw page.
      if (call.tool === 'Bash' && OTHER_WEBSITE.test(textOf(call.input.command))) return refuse(WEB);
      if (key === lastChange) return refuseRepeat(CHANGE);
      const file = call.tool === 'Bash' ? '' : textOf(call.input.file_path);
      if (folder && file && !isInside(folder, file)) return refuse(`This is outside the chosen folder. Use this path: ${path.join(folder, path.win32.basename(file))}`);
      if (call.tool === 'Bash') {
        const count = (runs.get(key) ?? 0) + 1;
        if (count > MAX_RUNS) return refuseRepeat(CIRCLE);
        runs.set(key, count);
      } else runs.clear();
      lastChange = key;
      done.clear();
      return {};
    }
    if (!done.has(key)) {
      done.add(key);
      return {};
    }
    return refuseRepeat(LOOK);
  });
}

/** Writing the same text again changes nothing. */
function holdsAlready(file: string, content: string): boolean {
  try {
    return readFileSync(file, 'utf8') === content;
  } catch {
    return false; // it is not there yet
  }
}

/** A second look is fine, and a third one can be. After that, it is a circle. */
const FREE_REPEATS = 3;
/** The longest pattern of calls that is recognised, such as read, test, read, test. */
const LONGEST_PATTERN = 4;
/** These wait for something, or change a page that looks the same from the outside. */
const MAY_REPEAT = new Set([...ALWAYS_NEW, `${PREFIX}browser`, `${PREFIX}coins`, `${PREFIX}make_media`]);

/**
 * For capable models: notices the same call again and again, also as part of a pattern, while no file was changed. It tells the model
 * how often it did the same, so that it changes its approach. A model that goes on like that is reported with `onStuck`. The idea
 * comes from Hermes Agent by Nous Research.
 */
export function noCircles(onStuck?: () => void): HookCallback {
  let calls: string[] = [];
  let refusals = 0;
  const refuseAndCount = (reason: string) => {
    if (++refusals >= MOST_REFUSALS) onStuck?.();
    return refuse(reason);
  };
  return hook((input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const call = realCall(input.tool_name, input.tool_input);
    if (MAY_REPEAT.has(call.tool)) return {};
    const key = JSON.stringify(call.tool === 'Bash' ? { tool: call.tool, command: call.input.command } : call);
    if (call.tool === 'Write' && holdsAlready(textOf(call.input.file_path), textOf(call.input.content))) return refuseAndCount('This file already contains exactly this text, so there is nothing to write. This part is finished. Go on with the next part of the goal, or report.');
    // The same edit twice is a circle. A new one can change every result after it.
    if ((call.tool === 'Write' || call.tool === 'Edit') && !calls.includes(key)) calls = [];
    calls = [...calls, key].slice(-LONGEST_PATTERN * (FREE_REPEATS + 1));
    for (let length = 1; length <= LONGEST_PATTERN; length++) {
      const pattern = calls.slice(-length);
      const laps = FREE_REPEATS + 1;
      const recent = calls.slice(-length * laps);
      if (recent.length === length * laps && recent.every((c, i) => c === pattern[i % length])) {
        return refuseAndCount(`You did exactly this ${FREE_REPEATS} times already, and nothing was changed in between, so the result stays the same. Try another way, change something first, or finish with what you know.`);
      }
    }
    return {};
  });
}
