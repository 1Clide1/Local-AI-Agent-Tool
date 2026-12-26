import { execFile } from 'node:child_process';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { isInside } from './agent/guardrails.js';
import type { FileEntry } from '../shared/types.js';
import { SYSTEM } from './platform.js';

const run = promisify(execFile);
const PREVIEW_BYTES = 200_000;

/** Resolves a path and rejects anything outside `folder`, including through links. */
export async function insideFolder(folder: string, target: string): Promise<string> {
  const root = await realpath(folder);
  const full = await realpath(path.resolve(root, target));
  if (!isInside(root, full)) throw new Error('That path is outside the chosen folder');
  return full;
}

/** The content of a folder for the file tree. Refuses paths outside the chat's folder. */
export async function listFolder(folder: string, target: string): Promise<FileEntry[]> {
  const dir = await insideFolder(folder, target);
  const entries = await readdir(dir, { withFileTypes: true });
  const listed = await Promise.all(
    entries.map(async (e): Promise<FileEntry> => {
      const full = path.join(dir, e.name);
      const isDirectory = e.isDirectory();
      const size = isDirectory ? 0 : await stat(full).then((s) => s.size, () => 0);
      return { name: e.name, path: full, isDirectory, size };
    }),
  );
  return listed.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
}

/** The start of a text file. Refuses paths outside the chat's folder. */
export async function previewFile(folder: string, target: string): Promise<string> {
  const handle = await open(await insideFolder(folder, target));
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(PREVIEW_BYTES), 0, PREVIEW_BYTES, 0);
    const data = buffer.subarray(0, bytesRead);
    return data.includes(0) ? 'This file is not text, so it cannot be previewed.' : data.toString('utf8');
  } finally {
    await handle.close();
  }
}

const PICKER = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
# A window that is really shown and stays on top. The dialog belongs to it, so it cannot open behind the app.
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; FormBorderStyle = 'None'; StartPosition = 'CenterScreen'; Width = 1; Height = 1 }
$owner.Show()
$owner.Activate()
Add-Type -AssemblyName Microsoft.VisualBasic
try { [Microsoft.VisualBasic.Interaction]::AppActivate($PID) } catch { }
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = 'Choose the folder the model can work in'
if ($dialog.ShowDialog($owner) -eq 'OK') { $dialog.SelectedPath }
$owner.Close()
`;

/** Folder dialogs of the other systems. The first one that is installed is used. */
const DIALOGS: Record<'linux' | 'mac', [program: string, args: string[]][]> = {
  linux: [['zenity', ['--file-selection', '--directory', '--title=Choose the folder the model can work in']], ['kdialog', ['--getexistingdirectory']]],
  mac: [['osascript', ['-e', 'POSIX path of (choose folder with prompt "Choose the folder the model can work in")']]],
};

/** Opens the system's folder dialog. Returns undefined if the user cancels. */
export async function pickFolder(): Promise<string | undefined> {
  if (SYSTEM !== 'windows') {
    for (const [program, args] of DIALOGS[SYSTEM]) {
      try {
        return (await run(program, args)).stdout.trim() || undefined;
      } catch (error) {
        // Any other failure means that the user closed the dialog.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return undefined;
      }
    }
    throw new Error('No folder dialog found. Install zenity, for example with: sudo apt install zenity');
  }
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', PICKER], { windowsHide: true });
  return stdout.trim() || undefined;
}
