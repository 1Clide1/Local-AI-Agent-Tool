// Starts the app together with the computer, for servers. Usage: npm run service, npm run service -- --remove, or -- --print
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const NAME = 'local-ai-agent';
const ROOT = process.cwd();
const ENTRY = path.join(ROOT, 'dist', 'server', 'index.js');
const isRemoving = process.argv.includes('--remove');
const isPrinting = process.argv.includes('--print');

/** Runs a program and shows what it says. Stops if it fails. */
function run(program, args) {
  const { status, error } = spawnSync(program, args, { stdio: 'inherit' });
  if (error || status !== 0) {
    console.error(`This did not work: ${program} ${args.join(' ')}${error ? `\n${error.message}` : ''}`);
    process.exit(1);
  }
}

/** A service of the user's own account, so the app never runs with the rights of the administrator. */
const systemd = `[Unit]
Description=Local AI Agent
After=network-online.target

[Service]
WorkingDirectory=${ROOT}
ExecStart="${process.execPath}" "${ENTRY}"
Environment=NO_OPEN=1 LOAD_MODEL=1
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
UMask=0077

[Install]
WantedBy=default.target
`;

function linux() {
  const file = path.join(os.homedir(), '.config', 'systemd', 'user', `${NAME}.service`);
  if (isPrinting) return console.log(`${file}\n\n${systemd}`);
  if (process.getuid?.() === 0) {
    console.error('Do not run this as root. Make a user for the app first, as docs/SERVER.md shows.');
    process.exit(1);
  }
  // Missing after "sudo -iu", and then systemctl does not find the user's services.
  process.env.XDG_RUNTIME_DIR ??= `/run/user/${process.getuid?.()}`;
  if (isRemoving) {
    run('systemctl', ['--user', 'disable', '--now', NAME]);
    rmSync(file, { force: true });
    return console.log('Removed. The app no longer starts by itself.');
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, systemd);
  run('systemctl', ['--user', 'daemon-reload']);
  run('systemctl', ['--user', 'enable', '--now', NAME]);
  console.log(`Done. The app runs now, and after every login.\nSo that it also runs when nobody is logged in: sudo loginctl enable-linger ${os.userInfo().username}\nMessages of the app: journalctl --user -u ${NAME} -f`);
}

function windows() {
  const quote = (text) => `'${text.replaceAll("'", "''")}'`;
  // The variables are set in the same hidden window that starts the app.
  const start = `$env:NO_OPEN='1'; $env:LOAD_MODEL='1'; & ${quote(process.execPath)} ${quote(ENTRY)}`;
  const encoded = Buffer.from(start, 'utf16le').toString('base64');
  const add = [
    `$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -WindowStyle Hidden -EncodedCommand ${encoded}' -WorkingDirectory ${quote(ROOT)}`,
    '$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME',
    '$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)',
    `Register-ScheduledTask -TaskName '${NAME}' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`,
    `Start-ScheduledTask -TaskName '${NAME}'`,
  ].join('\n');
  const script = isRemoving ? `Unregister-ScheduledTask -TaskName '${NAME}' -Confirm:$false` : add;
  if (isPrinting) return console.log(`${start}\n\n${script}`);
  run('powershell.exe', ['-NoProfile', '-Command', script]);
  console.log(isRemoving ? 'Removed. The app no longer starts by itself.' : 'Done. The app runs now, and starts whenever you sign in to Windows.');
}

if (!isRemoving && !existsSync(ENTRY)) {
  console.error('Build the app first: npm run build');
  process.exit(1);
}
if (process.platform === 'win32') windows();
else if (process.platform === 'linux') linux();
else console.error('This works on Windows and Linux. On a Mac, add start.sh to the login items.');
