import type { Helper } from '../shared/agents.js';
import { textOf } from '../shared/textOf.js';
import type { ToolCall } from '../shared/types.js';
import { Details, Summary } from './ui/index.js';
import { Pre } from './Pre.js';
import { EngineNames, FoundPages, SearchElsewhere } from './SearchedWith.js';

export const TOOL_LABELS: Record<string, string> = {
  Read: 'Read', Write: 'Write', Edit: 'Edit', Glob: 'Find files', Grep: 'Search in files', Bash: 'Run', Skill: 'Use skill',
  mcp__harness__web_search: 'Search the web',
  mcp__harness__image_search: 'Search for images',
  mcp__harness__image_save: 'Save image',
  mcp__harness__web_fetch: 'Open web page',
  mcp__harness__web_scrape: 'Save website',
  mcp__harness__create_media: 'Make a picture or video',
  mcp__harness__model_delete: 'Delete AI model',
  mcp__harness__model_search: 'Search for AI models',
  mcp__harness__model_download: 'Download AI model',
  mcp__harness__chat_search: 'Search earlier chats',
  mcp__harness__change_feature: 'Change feature',
  mcp__harness__library_search: 'Search saved pages',
  mcp__harness__library_read: 'Read saved page',
  mcp__harness__browser: 'Browser',
  mcp__harness__remember: 'Remember',
  mcp__harness__change_voice: 'Change the voice',
  mcp__harness__delegate: 'Hand out work',
  mcp__harness__team: 'Lead the team',
  mcp__harness__ask_user: 'Ask you',
  mcp__harness__find_folder: 'Find a folder',
  mcp__harness__go_to_folder: 'Go to a folder',
  mcp__harness__coins: 'Look up coins',
  mcp__harness__web_collect: 'Collect from the web',
  mcp__harness__report: 'Report',
  mcp__harness__make_media: 'Make a picture or video',
};
const MAX_CHARS = 110;

/** What a tool works on, such as the file or the command, for its one-line summary. Long folders are left out. */
export function toolTarget(input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  if (typeof i.file_path === 'string') return i.file_path.split(/[\\/]/).slice(-2).join('/');
  if (Array.isArray(i.tasks)) return `${i.tasks.length} ${i.tasks.length === 1 ? 'task' : 'tasks'}`;
  return textOf(i.command ?? i.url ?? i.pattern ?? i.query ?? i.note ?? i.description ?? i.skill ?? i.prompt ?? i.action ?? i.summary ?? i.id).replace(/\s+/g, ' ').slice(0, MAX_CHARS);
}

/** What came out, in a few words. The whole result opens with a click. */
export function shortResult({ name, result, isError }: ToolCall): string {
  if (result === undefined) return 'Running…';
  const lines = result.split('\n').map((line) => line.trim()).filter(Boolean);
  if (isError) return (lines.find((line) => !line.startsWith('Exit code')) ?? 'Failed').slice(0, MAX_CHARS);
  if (name === 'Read') return `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`;
  if (name === 'Write') return 'Written';
  if (name === 'Edit') return 'Changed';
  if (name === 'mcp__harness__web_search' || name === 'mcp__harness__delegate' || name === 'mcp__harness__team' || name === 'mcp__harness__browser') return 'Done';
  const first = lines[0]?.replace(/^<outside[^>]*>$/, '') ?? '';
  return ((first === '' ? lines[1] : first) ?? 'Done').slice(0, MAX_CHARS) + (lines.length > 1 ? ` … ${lines.length - 1} more` : '');
}

/** One action as a small tree: what was done, and below it what came out. A click opens everything. */
export function ToolLine({ call }: { call: ToolCall }) {
  const search = call.name === 'mcp__harness__web_search' ? (call.input as { query?: string; engines?: unknown; site?: unknown }) : undefined;
  const state = call.result === undefined ? 'running' : call.isError ? 'failed' : 'done';
  return (
    <>
      <Details className={`step ${state}`}>
        <Summary>
          <span className="line"><span className="dot" aria-label={state} role="img" /> <b>{TOOL_LABELS[call.name] ?? call.name}</b> {search && <EngineNames search={search} />} <span className="target">{toolTarget(call.input)}</span></span>
          <span className="branch">{shortResult(call)}</span>
        </Summary>
        <Pre label="Details of the step">{JSON.stringify(call.input, null, 2)}</Pre>
        {call.result !== undefined && <Pre label="Details of the step" className={call.isError ? 'error' : ''}>{call.result}</Pre>}
      </Details>
      {search && call.result && <FoundPages result={call.result} />}
      {search?.query && call.result && <SearchElsewhere query={search.query} />}
    </>
  );
}

const STATES: Record<Helper['state'], string> = { waiting: 'Waiting for its turn', working: 'Starting', done: 'Done', failed: 'Did not finish' };

/** The sub-agents that got work together, as branches of the main agent. */
export function HelperTree({ helpers }: { helpers: Helper[] }) {
  const finished = helpers.filter((h) => h.state === 'done' || h.state === 'failed').length;
  return (
    <section className="helpers" aria-label="Sub-agents">
      <p className="small muted">{helpers.length} {helpers.length === 1 ? 'sub-agent' : 'sub-agents'}{finished < helpers.length ? `, ${finished} finished` : ''}</p>
      <ul>
        {helpers.map((helper) => (
          <li key={helper.id}>
            <Details className={`step helper ${helper.state === 'working' ? 'running' : helper.state}`}>
              <Summary>
                <span className="line"><span className="dot" aria-label={STATES[helper.state]} role="img" /> <b>{helper.title}</b> <span className="tag">{helper.kind === 'research' ? 'Web' : 'Code'}</span> <span className="target">{helper.steps > 0 && `${helper.steps} ${helper.steps === 1 ? 'step' : 'steps'}`}</span></span>
                <span className="branch" key={helper.activity}>{helper.activity ?? STATES[helper.state]}</span>
              </Summary>
              <Pre label="Details of the step">{helper.result ?? 'No report yet.'}</Pre>
            </Details>
          </li>
        ))}
      </ul>
    </section>
  );
}
