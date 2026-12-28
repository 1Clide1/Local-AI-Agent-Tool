/** Plain words for the commands that agents use most. Known by the app itself, so that nobody has to wait for a model. */
const KNOWN: [RegExp, (match: RegExpExecArray) => string][] = [
  [/\b(?:pip3?|py(?:thon3?)? -m pip) install\s+(.+)/i, (m) => `Downloads and installs for Python: ${names(m[1])}. It stays on your computer until it is removed with "pip uninstall".`],
  [/\b(?:npm|pnpm|yarn) (?:install|i|add|ci)\b(.*)/i, (m) => (names(m[1]) ? `Downloads packages from the internet into this project: ${names(m[1])}.` : 'Downloads the packages that this project needs from the internet, into its folder "node_modules".')],
  [/\bnpx\s+(?:--?\w+\s+)*([\w@./-]+)/i, (m) => `Downloads the tool "${m[1] ?? ''}" if it is not there yet, and runs it.`],
  [/\bwinget install\s+(.+)/i, (m) => `Installs a program on your computer: ${names(m[1])}.`],
  [/\bgit clone\s+(\S+)/i, (m) => `Downloads a copy of the project ${m[1] ?? ''}.`],
  [/\bgit (?:reset --hard|clean|checkout --|restore)\b/i, () => 'Throws away changes in the project that are not saved in git.'],
  [/\bgit push\b/i, () => 'Uploads the saved changes to the internet, for example to GitHub.'],
  [/\b(?:rm|del|rmdir|rd|Remove-Item)\b(.*)/i, (m) => `Deletes${names(m[1]) ? `: ${names(m[1])}` : ' files'}. They do not go to the Recycle Bin.`],
  [/\b(?:taskkill|kill|Stop-Process)\b.*?(\d{2,})/i, (m) => `Stops the running program with the number ${m[1] ?? ''}. Agents do this to restart a server of their own.`],
  [/\b(?:mv|move|Move-Item|ren)\s+(.+)/i, (m) => `Moves or renames: ${names(m[1])}.`],
  [/\b(?:cp|copy|Copy-Item)\s+(.+)/i, (m) => `Copies: ${names(m[1])}. A file with the same name at the target is replaced.`],
  [/\bmkdir\s+(.+)/i, (m) => `Makes a new folder: ${names(m[1])}.`],
  [/\byt-dlp\b/i, () => 'Downloads a video or its sound from a website.'],
  [/\bffmpeg\b/i, () => 'Works on a video or sound file, for example cuts it, changes its format or takes a picture out of it.'],
  [/\b(?:curl|wget|Invoke-WebRequest|iwr)\b.*?(https?:\/\/[^\s"'|]+)/i, (m) => `Asks this address for data: ${m[1] ?? ''}.`],
  [/\bnpm (?:run )?(start|dev|test|build)\b/i, (m) => ({ start: 'Starts the app of this project.', dev: 'Starts the app of this project for development.', test: 'Runs the tests of this project.', build: 'Builds this project.' })[(m[1] ?? 'start').toLowerCase() as 'start'] ],
  [/\b(?:node|python3?|py)\s+([\w./\\-]+\.\w+)/i, (m) => `Runs the program ${m[1] ?? ''} from the folder.`],
  [/\b(?:node|python3?|py)\s+-[ec]\b/i, () => 'Runs a short program that stands in the command itself.'],
  [/\b(?:ls|dir|cat|head|tail|type|find|grep|Get-ChildItem|Get-Content)\b/i, () => 'Only looks at files or their names. It changes nothing.'],
];
const MOST = 5;

/** What a command names, without options and without what only shapes its output. */
function names(rest: string | undefined): string {
  return (rest ?? '').replace(/\d?>+\s*&?\S*/g, ' ').split(/\s+/).filter((word) => word && !/^-{1,2}\w|^\/[a-z]$/i.test(word)).slice(0, MOST).join(', ').replace(/["']/g, '');
}

/** The command in the text of a question, if it is about one. */
export const commandIn = (body: string): string | undefined => /^command: ([\s\S]*?)(?=\n(?:timeout|description|run_in_background): |$)/m.exec(body)?.[1]?.trim();

/** Says part by part what a command does. Parts that the app does not know are left out. */
export function explainCommand(command: string): string[] {
  const parts = command.split(/&&|\|\||[;\n]/).map((part) => part.split('|')[0]?.trim() ?? '');
  const lines = parts.flatMap((part) => {
    for (const [pattern, say] of KNOWN) {
      const match = pattern.exec(part);
      if (match) return [say(match)];
    }
    return [];
  });
  return [...new Set(lines)];
}

/** Whether somebody asks something instead of answering, such as "what does this command do?". */
export const asksBack = (text: string): boolean => /\?\s*$|^\W*(?:what|why|how|which|who|where|is (?:it|this|that)|does|do you|can you (?:explain|tell)|should|explain|tell me (?:what|why|more)|i do(?:n't| not) (?:understand|know|get))\b/i.test(text.trim());
