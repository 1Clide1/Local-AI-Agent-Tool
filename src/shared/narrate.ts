import { changeOf, risers } from './market.js';
import type { MissionEvent, ToolCall } from './types.js';
import { questionAloud } from './warning.js';

const SENTENCE_CHARS = 160;
const PREFIX = 'mcp__harness__';

const list = (names: string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`);
const siteOf = (url: unknown): string => (typeof url === 'string' && URL.canParse(url) ? new URL(url).host : 'a page');

/** The first sentence of a report without signs for formatting and headings. */
function gist(report: string): string {
  const lines = report.replace(/[*_#`|>]+/g, '').split('\n').map((line) => line.trim()).filter((line) => line.length > 20 && !line.endsWith(':'));
  const sentence = /^.*?[.!?](?=\s|$)/.exec(lines[0] ?? '')?.[0] ?? lines[0] ?? '';
  return sentence.length > SENTENCE_CHARS ? `${sentence.slice(0, SENTENCE_CHARS).replace(/\s+\S*$/, '')}…` : sentence;
}

const fileOf = (value: unknown): string => (typeof value === 'string' ? value.split(/[\\/]/).at(-1) ?? 'a file' : 'a file');

function describeCall({ name, input }: ToolCall): string | undefined {
  const values = input as Record<string, unknown>;
  switch (name.replace(PREFIX, '')) {
    case 'Write':
      return `The main agent writes ${fileOf(values.file_path)}.`;
    case 'Edit':
      return `The main agent changes ${fileOf(values.file_path)}.`;
    case 'Read':
      return `The main agent reads ${fileOf(values.file_path)}.`;
    case 'Bash':
      // The model says in a few words what a command is for. That is easier to follow than the command.
      return typeof values.description === 'string' && values.description ? `The main agent runs a command: ${values.description.slice(0, 100).replace(/[.\s]+$/, '')}.` : 'The main agent runs a command.';
    case 'find_folder':
      return `The main agent looks for the folder ${typeof values.name === 'string' ? values.name : ''}.`;
    case 'delegate': {
      const titles = Array.isArray(values.tasks) ? values.tasks.map((task: { title?: unknown }) => typeof task.title === 'string' ? task.title : 'a task') : [];
      return titles.length > 0 ? `The main agent hands out ${titles.length === 1 ? 'a task' : `${titles.length} tasks`}: ${list(titles)}.` : undefined;
    }
    case 'browser':
      if (values.action === 'open') return `The main agent opens ${siteOf(values.url)}.`;
      if (values.action === 'watch') return `The main agent watches the live numbers for ${Number(values.seconds ?? 60)} seconds.`;
      return undefined;
    case 'web_collect':
      return typeof values.file === 'string' ? `The main agent saves entries from ${Array.isArray(values.urls) ? values.urls.length : 1} pages to ${values.file}.` : undefined;
    case 'coins':
      return `The agents look up ${values.list === 'new' ? 'new' : 'trending'} coins on ${typeof values.chain === 'string' ? values.chain : 'solana'}.`;
    case 'web_search':
      return typeof values.query === 'string' ? `The main agent searches the web for "${values.query.slice(0, 80)}".` : undefined;
    case 'make_media':
      return 'The main agent makes a picture or video now. Everybody else waits.';
    default:
      return undefined;
  }
}

/**
 * Explains in short sentences what the agents do as a team, to read and to hear. Only what matters: single steps would be too much.
 * Works without a model, so it costs no time.
 */
export class Narrator {
  private readonly told = new Set<string>();

  private once(key: string, text: string | undefined): string | undefined {
    if (!text || this.told.has(key)) return undefined;
    this.told.add(key);
    return text;
  }

  next(event: MissionEvent): string | undefined {
    switch (event.type) {
      case 'tool': {
        const text = describeCall(event.call);
        return this.once(text ?? '', text);
      }
      case 'answer':
        return event.text;
      case 'helper': {
        const { id, title, state, result = '' } = event.helper;
        if (state === 'done') return this.once(`${id} done`, `"${title}" is finished. ${gist(result)}`.trim());
        return state === 'failed' ? this.once(`${id} failed`, `"${title}" could not finish.`) : undefined;
      }
      case 'prompt':
        return this.once(event.prompt.id, questionAloud(event.prompt));
      case 'market': {
        const [top] = risers(event.chart.rows, 1);
        return top ? this.once(`market ${top.section} ${top.name}`, `${top.name} rose the most${top.section ? ` in ${top.section}` : ''}, by ${changeOf(top).toFixed(0)} percent.`) : undefined;
      }
      default:
        return undefined;
    }
  }
}
