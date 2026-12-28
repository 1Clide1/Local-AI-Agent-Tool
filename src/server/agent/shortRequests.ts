import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { SYSTEM } from '../platform.js';

interface ShortTool {
  description: string;
  /** Only these fields are offered. A call with another one still works, because the agent knows them all. */
  fields: Record<string, string>;
}

/**
 * The tools of the Agent SDK in few words. Its own texts are made for large models, and take a laptop half a minute to read. They also
 * contradict the instructions for weak computers, which have no separate tool for searching in files and show files without line numbers.
 */
const SHORT_TOOLS: Record<string, ShortTool> = {
  Bash: {
    description: `Runs a command in ${SYSTEM === 'windows' ? 'Git Bash on Windows. Write it for Linux, with / in paths' : 'Bash'}, and returns its output. Only commit or push with git if the user asks for it, and never commit files with passwords or keys.`,
    fields: { command: 'The command', timeout: 'Milliseconds, at most 600000. Usually 120000', run_in_background: 'true for a program that keeps running, such as a server' },
  },
  Read: {
    description: 'Shows a file: text, a picture or a PDF. A long file comes in parts.',
    fields: { file_path: 'Absolute path', offset: 'First line, for a long file', limit: 'Number of lines, for a long file', pages: 'For a PDF, such as "1-5"' },
  },
  Write: {
    description: 'Creates a file, or replaces all of it. Read an existing file first.',
    fields: { file_path: 'Absolute path', content: 'The whole text of the file' },
  },
  Edit: {
    description: 'Replaces a text in a file. Read the file first.',
    fields: { file_path: 'Absolute path', old_string: 'The exact text to replace. It must occur only once', new_string: 'The new text', replace_all: 'true to replace every place' },
  },
  Glob: {
    description: 'Finds files by name, newest last.',
    fields: { pattern: 'Such as "**/*.js"', path: 'Folder to search. Leave it out for the chosen folder' },
  },
};

const toolSchema = z.looseObject({
  name: z.string(),
  description: z.string().optional(),
  input_schema: z.looseObject({ properties: z.record(z.string(), z.looseObject({})).optional() }).optional(),
});
const blockSchema = z.looseObject({ type: z.string(), text: z.string().optional() });
const requestSchema = z.looseObject({
  tools: z.array(toolSchema).optional(),
  messages: z.array(z.looseObject({ role: z.string(), content: z.union([z.string(), z.array(blockSchema)]) })),
});

/** What the SDK tells about the computer next to the first message. The app already gives the folder and the date there. */
const ABOUT_COMPUTER = /^(?:# Environment\nYou have been invoked in |You are powered by the model |Today's date is )/;
const NOTE = /^<system-reminder>\s*([\s\S]*?)\s*<\/system-reminder>\s*$/;

/** The sections of a note that are left without those about the computer. */
const withoutComputer = (note: string): string => note.split('\n\n').filter((section) => !ABOUT_COMPUTER.test(section.trim())).join('\n\n').trim();

type Message = z.infer<typeof requestSchema>['messages'][number];

/** The SDK sends such notes as a system message, or inside the user's one with tags around them. Everything else stays, word for word. */
function shortMessage(message: Message): Message | undefined {
  const { role, content } = message;
  if (role === 'system' && typeof content === 'string') {
    const rest = withoutComputer(content);
    return rest ? { ...message, content: rest } : undefined;
  }
  if (typeof content === 'string') return message;
  const blocks = content.filter(({ type, text = '' }) => {
    const note = type === 'text' ? (role === 'system' ? text : NOTE.exec(text)?.[1]) : undefined;
    return !note || withoutComputer(note) !== '';
  });
  return blocks.length > 0 ? { ...message, content: blocks } : undefined;
}

const without = (fields: Record<string, unknown>, names: string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fields).filter(([name]) => !names.includes(name)));

function shortTool(tool: z.infer<typeof toolSchema>): z.infer<typeof toolSchema> {
  const schema = without(tool.input_schema ?? {}, ['$schema', 'additionalProperties']);
  const short = SHORT_TOOLS[tool.name];
  if (!short) return tool.input_schema ? { ...tool, input_schema: schema } : tool;
  const known = tool.input_schema?.properties ?? {};
  const properties = Object.fromEntries(Object.entries(short.fields).flatMap(([name, description]) => {
    const field = known[name];
    return field ? [[name, { type: field.type, description }]] : [];
  }));
  return { ...tool, description: short.description, input_schema: { ...schema, properties } };
}

/** The same request with fewer words for a small model. Anything it does not recognise stays as it is. */
export function shorten(body: string): string {
  let request: z.infer<typeof requestSchema>;
  try {
    request = requestSchema.parse(JSON.parse(body));
  } catch {
    return body;
  }
  const messages = request.messages.map(shortMessage).filter((message) => message !== undefined);
  return JSON.stringify({
    ...request,
    ...(request.tools ? { tools: request.tools.map(shortTool) } : {}),
    messages: messages.length > 0 ? messages : request.messages,
  });
}

/**
 * Opens an address on this computer that shortens every request and passes it on to the engine. The engine still checks the key.
 * Nothing else can reach it, and it ends with the app.
 */
export async function openShortForm(engine: string): Promise<string> {
  const server = http.createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => {
      const raw = Buffer.concat(parts);
      const body = request.url?.includes('/messages') ? Buffer.from(shorten(raw.toString('utf8'))) : raw;
      const headers = without(request.headers, ['host', 'transfer-encoding']);
      const onward = http.request(engine + (request.url ?? '/'), { method: request.method, headers: { ...headers, 'content-length': body.length } }, (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
        answer.on('error', () => response.destroy());
      });
      onward.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
      // After a stop, the engine must not go on writing for nobody.
      response.on('close', () => onward.destroy());
      onward.end(body);
    });
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  server.unref();
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
