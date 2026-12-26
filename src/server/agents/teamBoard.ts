import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import path from 'node:path';
import { textOf } from '../../shared/textOf.js';
import { hook } from '../agent/hook.js';

/** The main agent in the news of the team. */
export const LEAD = 'lead';

const REPORT_CHARS = 400;
const MOST_NEWS = 6;
/** Commands that change the file whose name comes after or before them. */
const WRITES = /(?:>>?|\btee\b|\bsed\s+-i|\b(?:rm|mv|cp|del|ren|move|copy|touch|truncate)\b|\b(?:Set|Add|Clear)-Content\b|\bOut-File\b|\bwriteFile(?:Sync)?\b)/i;

interface Member {
  title: string;
  task: string;
  isDone: boolean;
  /** How much of the news it has read. */
  readUntil: number;
}

interface News {
  from: string;
  text: string;
}

const keyOf = (file: string) => path.resolve(file).toLowerCase();

/**
 * What the sub-agents of one piece of work know about each other: who does what, whose files are whose, and what just happened.
 * Each of them has a conversation of its own, so without this they would write the same files.
 */
export class TeamBoard {
  private readonly members = new Map<string, Member>();
  /** Every file belongs to the one who changed it first, or who got it from the main agent. */
  private readonly owners = new Map<string, string>();
  private readonly news: News[] = [];
  private readonly orders = new Map<string, string[]>();

  constructor(private readonly folder: string) {}

  join(id: string, title: string, task: string, files: string[] = []): void {
    this.members.set(id, { title, task, isDone: false, readUntil: this.news.length });
    for (const file of files) this.owners.set(keyOf(path.resolve(this.folder, file)), id);
  }

  /** Its files are free from now on, and the others learn what came out. */
  finish(id: string, report: string): void {
    const member = this.members.get(id);
    if (!member) return;
    member.isDone = true;
    this.news.push({ from: id, text: `"${member.title}" is finished: ${report.replace(/\s+/g, ' ').slice(0, REPORT_CHARS)}` });
    for (const [file, owner] of this.owners) if (owner === id) this.owners.delete(file);
  }

  /** What a sub-agent should know before it starts. */
  about(id: string): string {
    const others = [...this.members].filter(([other]) => other !== id);
    if (others.length === 0) return '';
    const lines = others.map(([other, { title, task, isDone }]) => {
      const files = [...this.owners].filter(([, owner]) => owner === other).map(([file]) => path.basename(file));
      return `- "${title}"${isDone ? ' (finished)' : ''}: ${task.replace(/\s+/g, ' ').slice(0, 200)}${files.length > 0 ? ` Its files: ${files.join(', ')}.` : ''}`;
    });
    return `\n\nOthers in your team, some of them right now:\n${lines.join('\n')}\nDo only your own part. You may read the files of the others, but never create or change them. If one is not there yet, it is on its way.`;
  }

  private ownerOf(file: string, id: string): string | undefined {
    const owner = this.owners.get(keyOf(path.resolve(this.folder, file)));
    return owner !== undefined && owner !== id ? this.members.get(owner)?.title : undefined;
  }

  /** Why a call would get in the way of somebody else, if it would. */
  conflict(id: string, tool: string, input: Record<string, unknown>): string | undefined {
    if (tool === 'Write' || tool === 'Edit') {
      const file = textOf(input.file_path);
      const owner = this.ownerOf(file, id);
      return owner && `${path.basename(file)} belongs to "${owner}", who works on it right now. Do not change it. Go on with your own part, and say in your report what should be different.`;
    }
    if (tool !== 'Bash') return undefined;
    const command = textOf(input.command);
    if (!WRITES.test(command)) return undefined;
    for (const [file, owner] of this.owners) {
      const name = path.basename(file);
      if (owner !== id && command.toLowerCase().includes(name)) return `This command would change ${name}, which belongs to "${this.members.get(owner)?.title ?? 'somebody else'}". Do only your own part, and wait for theirs.`;
    }
    return undefined;
  }

  /** Remembers whose file it is, once it was changed. */
  changed(id: string, file: string): void {
    const key = keyOf(path.resolve(this.folder, file));
    const isNew = !this.owners.has(key);
    if (isNew) this.owners.set(key, id);
    const text = `"${this.members.get(id)?.title ?? ''}" ${isNew ? 'wrote' : 'changed'} ${path.basename(file)}.`;
    // The same file many times in a row is one piece of news.
    if (this.news.at(-1)?.text !== text) this.news.push({ from: id, text });
  }

  /** Something that the main agent says to one of them. It comes before the news. */
  order(id: string, text: string): void {
    this.orders.set(id, [...(this.orders.get(id) ?? []), text]);
  }

  /** Something was said that this one has not read yet. */
  hasOrders(id: string): boolean {
    return this.orders.has(id);
  }

  /** What the main agent said, and what the others did, since this one last heard of them. */
  newsFor(id: string): string | undefined {
    const member = this.members.get(id);
    if (!member) return undefined;
    const fresh = this.news.slice(member.readUntil).filter(({ from }) => from !== id);
    member.readUntil = this.news.length;
    const orders = this.orders.get(id) ?? [];
    this.orders.delete(id);
    const parts = [
      ...(orders.length > 0 ? [`${id === LEAD ? 'The user says, and this counts more than your plan' : 'The main agent says, and this counts more than your task'}: ${orders.join(' ')}`] : []),
      ...(fresh.length > 0 ? [`News from your team:\n${fresh.slice(-MOST_NEWS).map(({ text }) => `- ${text}`).join('\n')}`] : []),
    ];
    return parts.length > 0 ? parts.join('\n\n') : undefined;
  }

  /** Keeps a sub-agent away from the files of the others. */
  guard(id: string): HookCallback {
    return hook((input) => {
      if (input.hook_event_name !== 'PreToolUse') return {};
      const reason = this.conflict(id, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
      return reason ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } } : {};
    });
  }

  /** Notes what a sub-agent changed, and tells it what the others did. */
  tell(id: string): HookCallback {
    return hook((input) => {
      if (input.hook_event_name !== 'PostToolUse') return {};
      if (input.tool_name === 'Write' || input.tool_name === 'Edit') this.changed(id, textOf(((input.tool_input ?? {}) as Record<string, unknown>).file_path));
      const news = this.newsFor(id);
      return news ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: news } } : {};
    });
  }
}
