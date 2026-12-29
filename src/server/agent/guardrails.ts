import { existsSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** A drive, the folder with all users, or one user's whole folder, in the spellings of every shell. */
const WHOLE_PLACES = [
  // Windows switches such as /s look like Git Bash drives, so those need a second slash.
  String.raw`[a-z]:[\\/]*|/+|/[a-z][\\/]+|/(?![afpqs]\b)[a-z]`,
  String.raw`([a-z]:|/[a-z])[\\/]+users([\\/]+[^\\/\s"']+)?[\\/]?`,
  String.raw`(~|\$\{?home\}?|%userprofile%|\$\{?env:userprofile\}?)[\\/]?`,
].join('|');

/** Never run, even if the user agrees: these can make the computer unusable or destroy a whole drive. */
/** Programs that this app itself consists of. Stopping them by name would stop the app and everything else that uses Node.js. */
const OWN_PROGRAMS = String.raw`(?:node|npm|llama-server|sd-server|sd-cli)(?:\.exe)?\b`;
const STOPS_ALL = 'stops every program with this name, also this app. To stop one server, look up its process id with "netstat -ano", and stop only that id';
const BLOCKED: [RegExp, string][] = [
  [new RegExp(String.raw`\b(?:taskkill|pkill|killall|stop-process|kill)\b[^;&|\n]*\b${OWN_PROGRAMS}`, 'i'), STOPS_ALL],
  [new RegExp(String.raw`\b(?:get-process|gps|ps|pgrep|tasklist|wmic)\b[^;&\n]*\b${OWN_PROGRAMS}[^;&\n]*(?:\|[^;&\n]*\b(?:stop-process|kill|taskkill)\b|\bdelete\b)`, 'i'), STOPS_ALL],
  [/(^|[\s;&|"'(/\\])(format(\.com)?["']?\s+[a-z]:|diskpart|bcdedit|bootrec|mkfs\S*)/i, 'changes disks or startup settings'],
  [/\b(clear-disk|format-volume|initialize-disk|remove-partition)\b/i, 'erases a disk'],
  [/\bvssadmin\b.*\bdelete\b|\bwbadmin\b.*\bdelete\b/i, 'deletes backups'],
  [/\breg(\.exe)?\s+delete\s+["']?(hklm|hkey_local_machine)/i, 'deletes system registry settings'],
  [new RegExp(String.raw`\b(rm|rmdir|rd|del|erase|remove-item)\b[^;&|]*\s["']?(${WHOLE_PLACES})["']?[\\/]?\*?(\s|$|["';&|])`, 'i'), 'deletes a whole drive or your user folder'],
  [/\b(rm|rmdir|rd|del|erase|remove-item)\b[^;&|]*([a-z]:|\/[a-z])[\\/]+(windows|program files|programdata)\b/i, 'deletes Windows or program files'],
  [/\b(rm|rmdir|unlink|shred)\b[^;&|]*\s["']?\/(etc|usr|bin|sbin|lib\w*|boot|dev|var|opt|root|system|library|applications|private)\b\/*(\*|\s|$|["';&|])/i, 'deletes system files'],
  [/\bdd\b.*\bof=(\/dev\/|\\\\\.\\)/i, 'writes directly to a disk'],
];

const OVERWRITES = 'This can overwrite or move files. What is in them now would be deleted.';
/** Modules of Python that only read and calculate. With any other, a line of code could start programs or change files. */
const HARMLESS_MODULE = String.raw`(?:sys|json|re|math|csv|collections|datetime|statistics|itertools)`;
const ONLY_HARMLESS = String.raw`\s+${HARMLESS_MODULE}(?:\s*,\s*${HARMLESS_MODULE})*\s*(?:[;"'\\\n]|$)`;
/** What could turn a downloaded text into a program, inside a line of code that reads it. */
const RUNS_TEXT = String.raw`\b(?:eval|exec\w*|Function|spawn\w*|__import__(?!\(['"]${HARMLESS_MODULE}['"]\))|import(?!${ONLY_HARMLESS})|compile|system|popen|runIn\w*)\b`;
const RUNS = new RegExp(RUNS_TEXT, 'i');
const REACHES_OUT = /https?:|\bfetch\b|\brequire\b|urllib|requests?\b|socket|\bhttp|\bopen\s*\(|\bwrite|\$\(|\x60|['"][^'"]*[\w-]+\.[a-z]{2,}[^'"]*['"]/i;
/** Whether a line of code only reads what it gets and shows it: nothing from the internet, no files, no other programs. */
export const onlyShows = (code: string): boolean => !RUNS.test(code) && !REACHES_OUT.test(code);

/** Allowed only with the user's approval, shown with a warning. */
const RISKY: [RegExp, string][] = [
  [/\b(rm|rmdir|rd|del|erase|unlink|shred|remove-item|ri|rimraf)\b|\bfind\b.*-delete\b|\b(unlink|rm|rmdir|rmtree|remove)(Sync)?\s*\(|\brobocopy\b.*\/(mir|purge)\b/i, 'This deletes files. They do not go to the Recycle Bin.'],
  [/\bgit\s+(reset\s+--hard|clean|checkout\s+(--|-f\b|\.)|switch\s+-f\b|restore|push\s+.*(-f\b|--force)|branch\s+-D|stash\s+(drop|clear))/i, 'This can permanently discard work in git.'],
  [/\b(shutdown|taskkill|stop-process|kill|pkill|stop-service|sc\s+(delete|stop))\b/i, 'This stops programs or the computer.'],
  [/\b(reg|setx|schtasks|netsh|icacls|takeown|attrib|chmod|chown|set-executionpolicy)\b/i, 'This changes system settings or permissions.'],
  // A program that stands in the command itself only reads what was downloaded, unless it runs that too.
  [new RegExp(String.raw`\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b.*\|\s*(ba|z)?(sh|iex|invoke-expression|node|python\d?|powershell)\b(?!\s+-m\s+json\.tool\b|\s+(?:-[cep]|--eval|--print)\s(?![\s\S]*${RUNS_TEXT}))`, 'i'), 'This downloads a program and runs it.'],
  [/\b(winget|choco|scoop|msiexec)\b|\b(npm|pnpm|yarn)\s+(i|install|add)\b.*\s(-g|--global)\b/i, 'This installs software on this computer.'],
  [/\bgit\s+push\b|\bnpm\s+publish\b/i, 'This publishes to the internet.'],
  [/\b(mv|move|ren|rename-item|move-item|truncate|cp|copy|copy-item|xcopy|robocopy|tee|set-content|clear-content|out-file)\b|\bsed\b.*\s(-[a-z]*i|--in-place)|\bwriteFile(Sync)?\s*\(|(^|[^>])>\|?(?![>&|])(?!\s*(\/dev\/null|nul\b|\$null))/i, OVERWRITES],
];

const SECRET_FILE =
  /\.ssh\b|\.env\b(?!\.example)|\.aws\b|\.gnupg\b|\bid_(rsa|ed25519|ecdsa)\b|credential|password|\.npmrc\b|\.netrc\b|login data|logins\.json|key4\.db|cookies\b|\.(pem|key|pfx|kdbx)\b/i;

/** True if a tool call names a file or folder that usually holds passwords or keys. */
export function mayHoldSecrets(input: Record<string, unknown>): boolean {
  const { command, file_path, path: folder, glob, pattern } = input;
  return [command, file_path, folder, glob, pattern].some((v) => typeof v === 'string' && SECRET_FILE.test(v));
}

/** Code for Node.js inside a command. Its arrow functions look like "=> file", which would overwrite a file in a shell. */
const INLINE_CODE = /\b(?:node|bun|tsx)\b(?:\s+(?:--import|--require|-r)\s+[\w@./-]+|\s+-[-\w=]+)*\s+(?:-e|-p|--eval|--print)\s+("(?:[^"\\]|\\[\s\S])*"|'[^']*')/gi;
const withoutArrows = (command: string): string => command.replace(INLINE_CODE, (code) => (/(?<!\\)(?:\$\(|`)/.test(code) ? code : code.replaceAll('=>', '  ')));

/** Commands that only search for the text in quotes, or show it. */
const ONLY_SHOWS = /^\s*(?:[ef]?grep|rg|echo|printf)\s/i;
/** Here a text could still become a command, or quotes mean something else. */
const UNCLEAR = /<<|<\(|\$'|(?:^|\s)#|\beval\b|\bsource\b|\bxargs\b|\|\s*(?:\S*\/)?(?:(?:ba|z|da|k)?sh|node|python\d?|perl|ruby|powershell|pwsh|cmd)\b/i;

/** Takes the signs of tags such as <title> out of texts that are only searched for. They look like "> file", which would overwrite a file. */
function withoutTags(command: string): string {
  if (UNCLEAR.test(command)) return command;
  let result = '';
  /** The command that the text belongs to, up to here. */
  let current = '';
  // Quotes count from the start, as in a shell. Otherwise a ">" between two texts would seem to be inside one.
  for (const [token] of command.matchAll(/"(?:[^"\\]|\\[\s\S])*"|'[^']*'|\\[\s\S]|[\s\S]/g)) {
    const isText = token.length > 1 && !token.startsWith('\\');
    result += isText && ONLY_SHOWS.test(current) && !/\$\(|`/.test(token) ? token.replace(/[<>]/g, ' ') : token;
    current = isText ? current + '""' : /[;|&\n(){}]/.test(token) ? '' : current + token;
  }
  return result;
}

export type Verdict = { kind: 'blocked' | 'risky'; reason: string } | { kind: 'normal' };

/**
 * Sorts a shell command by how much harm it could do. This only picks the wording and the
 * hard blocks: every command that is not read-only asks the user, whatever this returns.
 */
export function judgeCommand(command: string): Verdict {
  for (const [pattern, reason] of BLOCKED) if (pattern.test(command)) return { kind: 'blocked', reason };
  const plain = withoutTags(withoutArrows(command));
  const reasons = RISKY.filter(([pattern]) => pattern.test(plain)).map(([, reason]) => reason);
  return reasons.length ? { kind: 'risky', reason: reasons.join(' ') } : { kind: 'normal' };
}

/** Whether a path stays inside a folder, also when it contains "..". */
export function isInside(folder: string, target: string): boolean {
  const relative = path.relative(path.resolve(folder), path.resolve(folder, target));
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** Where a path really leads: follows links, and works for files that do not exist yet. */
async function follow(folder: string, target: string): Promise<string | undefined> {
  if (target.startsWith('~')) return undefined; // the user's own folder in most tools
  let existing = path.resolve(folder, target);
  let rest = '';
  for (;;) {
    try {
      return path.join(await realpath(existing), rest);
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) return undefined;
      rest = path.join(path.basename(existing), rest);
      existing = parent;
    }
  }
}

/** Like `isInside`, but follows links. */
export async function isReallyInside(folder: string, target: string): Promise<boolean> {
  const real = await follow(folder, target);
  return real !== undefined && isInside(await realpath(folder), real);
}

const REDIRECT = /(^|[\s;&|(])\d?>\s*("[^"$`]+"|'[^']+'|[^\s;&|<>"'$`()*?]+)(?=\s|$|[;&|)])/g;

/**
 * Removes the parts of a command that only write a file that does not exist yet, inside the folder or the folder for temporary
 * files. Creating a file replaces nothing, so it needs no warning.
 */
export function withoutNewFiles(command: string, folder: string): string {
  const changesPlace = /\b(cd|pushd|chdir|set-location)\b/i.test(command);
  const seen = new Set<string>();
  return command.replace(REDIRECT, (whole, before: string, target: string) => {
    const name = target.replace(/^["']|["']$/g, '');
    // Git Bash has its own names for these places.
    const real = name.replace(/^\/tmp(?=\/)/, () => os.tmpdir()).replace(/^\/([a-z])\//i, '$1:/');
    if (name.startsWith('~') || (changesPlace && !path.isAbsolute(real))) return whole;
    const file = path.resolve(folder, real);
    const isOrdinary = (isInside(folder, file) || isInside(os.tmpdir(), file)) && !SECRET_FILE.test(file);
    // The second time, the first one has made it.
    if (!isOrdinary || existsSync(file) || seen.has(file)) return whole;
    seen.add(file);
    return before;
  });
}

/** One line of code for Node.js or Python, and nothing around it. */
const ONE_LINER = /^\s*(?:node|python3?|py)\s+(?:-e|-c|--eval)\s+("(?:[^"\\]|\\[\s\S])*"|'[^']*')\s*$/i;
/** Code that could reach other places, start programs or use the internet. */
const LEAVES_FOLDER = /\.\.|homedir|\benv(iron)?\b|child_process|subprocess|\bexec|\bspawn|\beval\b|\bFunction\b|os\.system|chdir|https?:|\bfetch\b|\bsocket|\bnet\b|import\s*\(|fromCharCode|\batob\b|base64|[a-z]:[\\/]|['"`]\s*(?:[/~]|\\\\)|\\[xu0-9]|\$\(/i;

/** Whether a command is one line of code that only makes new files inside the folder. Its text is all there, so every name can be checked. */
export async function onlyMakesFiles(command: string, folder: string): Promise<boolean> {
  const code = ONE_LINER.exec(command)?.[1]?.slice(1, -1).replaceAll('\\"', '"');
  if (code === undefined || LEAVES_FOLDER.test(code) || SECRET_FILE.test(code)) return false;
  const verdict = judgeCommand(command);
  if (verdict.kind !== 'risky' || verdict.reason !== OVERWRITES) return false;
  // Every file has to be written out as a plain text.
  const targets = [...code.matchAll(/\bwriteFile(?:Sync)?\s*\(\s*(['"`])([^'"`$]+)\1\s*,/g)].map(([, , name = '']) => name);
  if (targets.length === 0 || targets.length !== (code.match(/\bwriteFile/g) ?? []).length) return false;
  for (const name of targets) if (existsSync(path.resolve(folder, name)) || !(await isReallyInside(folder, name))) return false;
  return true;
}

/** Folders of the system and of programs. Hidden files, such as .bashrc, and short names, such as PROGRA~1, count too. */
const PROTECTED_NAME = /^(\..+|.*~\d+.*|windows|program files( \(x86\))?|programdata|appdata|(windows)?powershell|library)$/i;
const PROTECTED_ROOT = /^\/(etc|usr|s?bin|lib\w*|boot|dev|proc|sys|run|var|opt|root|snap|system|applications|private)(\/|$)/i;

/** True for places where a new or changed file could affect other programs, or could leave this computer. */
export function isProtectedPlace(file: string): boolean {
  return /^[\\/]{2}/.test(file) || PROTECTED_ROOT.test(file) || SECRET_FILE.test(file) || file.split(/[\\/]/).some((name) => PROTECTED_NAME.test(name));
}

/**
 * True for a file outside the chosen folder that the user may allow for a while. Links that lead out of the folder,
 * protected places and the app's own files are not, so those ask every time.
 */
export async function isOrdinaryOutside(folder: string, target: string, app: string): Promise<boolean> {
  const real = await follow(folder, target);
  return real !== undefined && !isInside(folder, target) && !isProtectedPlace(real) && !isInside(await realpath(app), real);
}

const SCRIPT_FILE = /[^\s"';&|=]+\.(?:[cm]?[jt]s|py|sh|ps1|bat|cmd)\b|"[^"]+\.(?:[cm]?[jt]s|py|sh|ps1|bat|cmd)"|'[^']+\.(?:[cm]?[jt]s|py|sh|ps1|bat|cmd)'/gi;
const HARMFUL_CODE =
  /\b(unlink|rm|rmdir|rmtree|removedirs|rimraf|truncate)(Sync)?\s*\(|\bos\.remove\s*\(|\bremove-item\b|\brm\s+-|\b(del|rd|rmdir|erase)\s+["'/\w.*]|["'`]shutdown\b|\bshutdown(?:\.exe)?\s+(?:[/-]|now\b|\d)|\btaskkill\b|\breg\s+(delete|add)\b|\bformat\s+[a-z]:/i;

/** Commands that show, delete or move a script, but do not run it. Deleting and moving have warnings of their own. */
const DOES_NOT_RUN = /^\s*(?:rm|del|erase|mv|move|cp|copy|cat|head|tail|less|more|type|grep|rg|wc|ls|dir|file|stat|diff|sed\s+-n)\s/i;

/** True if a command runs a script that contains code for deleting files or changing the system. */
export async function runsHarmfulScript(folder: string, command: string): Promise<boolean> {
  const runs = command.split(/&&|\|\||[;|\n]/).filter((part) => !DOES_NOT_RUN.test(part) || /\$\(|`|<\(/.test(part)).join('\n');
  const names = (runs.match(SCRIPT_FILE) ?? []).map((name) => name.replace(/^["']|["']$/g, ''));
  // Git Bash writes drives as /c/ instead of C:/.
  const files = names.map((name) => path.resolve(folder, name.replace(/^\/([a-z])\//i, '$1:/')));
  const contents = await Promise.all(files.map((file) => readFile(file, 'utf8').catch(() => '')));
  return contents.some((code) => HARMFUL_CODE.test(code));
}
