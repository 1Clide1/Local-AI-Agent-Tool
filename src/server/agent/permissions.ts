import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk';
import type { Run } from './run.js';

const LABELS: Record<string, string> = {
  Write: 'Write a file?',
  Edit: 'Edit a file?',
  Bash: 'Run a command?',
  Read: 'Read outside the chosen folder?',
  Glob: 'Search outside the chosen folder?',
  Grep: 'Search outside the chosen folder?',
  mcp__harness__web_fetch: 'Open a web page?',
};

function describe(input: Record<string, unknown>): string {
  return Object.entries(input)
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join('\n');
}

/** Turns the agent's permission requests into questions in the chat window. */
export function askForPermission(run: Run): CanUseTool {
  return async (toolName, input, { suggestions }) => {
    const always = suggestions?.length ? suggestions.map((s) => ({ ...s, destination: 'session' as const })) : undefined;
    const answer = await run.ask(LABELS[toolName] ?? `Use ${toolName}?`, describe(input), [
      { value: 'allow', label: 'Allow once' },
      ...(always ? [{ value: 'always', label: 'Allow for this reply' }] : []),
      { value: 'deny', label: 'Deny' },
    ]);
    if (answer === 'allow') return { behavior: 'allow', updatedInput: input };
    if (answer === 'always') return { behavior: 'allow', updatedInput: input, updatedPermissions: always };
    return { behavior: 'deny', message: 'The user did not allow this.' };
  };
}
