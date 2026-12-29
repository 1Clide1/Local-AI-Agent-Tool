import type { ChatMessage } from '../../shared/types.js';
import { isCodingSession } from '../agents/handover.js';
import { runCheck } from '../agents/judge.js';
import { QUIET_MS, fixTests, hasOwnTests, lacksTests, testedProof, testedText, tryTests, writeTests } from '../agents/ownTests.js';
import { filesOf } from '../agents/talk.js';
import type { Run } from './run.js';

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|json)$/i;

/**
 * After an answer in the chat that changed a project: the app runs its tests itself, once, because the user waits. Returns what is still
 * missing, or the proof for the second look. Only tests that the model ran already, so the user has allowed that.
 */
export async function testProject(run: Run, request: string, folder: string, messages: ChatMessage[], env: Record<string, string>): Promise<{ missing?: string; proof?: string }> {
  const changed = filesOf(messages.slice(-1), folder).filter((file) => CODE.test(file));
  if (changed.length === 0) return {};
  if (await hasOwnTests(folder, messages)) {
    run.emit({ type: 'progress', text: 'Running the tests of the project' });
    const tested = await tryTests(() => runCheck('npm test', folder, env, run.abort.signal, QUIET_MS), 1);
    if (run.abort.signal.aborted) return {};
    run.emit({ type: 'notice', text: testedText(tested), ...(tested.output ? { details: tested.output } : {}) });
    return tested.failed > 0 ? { missing: fixTests(tested) } : { proof: testedProof(tested) };
  }
  return isCodingSession(changed) && (await lacksTests(request, folder, messages)) ? { missing: writeTests } : {};
}
