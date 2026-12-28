import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SYSTEM } from './platform.js';
import { START_FOLDER } from './startFolder.js';

const run = promisify(execFile);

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
$dialog.SelectedPath = $env:START_FOLDER_SHOWN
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
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', PICKER], { windowsHide: true, env: { ...process.env, START_FOLDER_SHOWN: START_FOLDER } });
  return stdout.trim() || undefined;
}
