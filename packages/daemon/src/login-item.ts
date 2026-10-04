// Start at login (your choice, brought forward from Phase 9): a value under the current user's
// Windows Run key starts the daemon launcher (start.ts) when you sign in. No admin rights needed;
// conhost --headless keeps a console window from flashing up. It uses the daemon's own Node, and
// is rewritten each time the daemon starts, so a Node update never leaves it pointing nowhere.
import { fileURLToPath } from 'node:url';
import { ProcessError, type Runner } from '@snipster/core';

const RUN_KEY = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`;
const VALUE = 'Snipster daemon';
const LAUNCHER = fileURLToPath(new URL('./start.ts', import.meta.url));

export const loginCommand = (node: string, launcher: string) =>
  `conhost.exe --headless "${node}" "${launcher}"`;

// Installed (Phase 12), the daemon runs on the app's own executable, which starts it in the
// background when given --daemon (no window opens).
export const loginCommandFor = ({
  execPath,
  installed,
  launcher,
}: {
  readonly execPath: string;
  readonly installed: boolean;
  readonly launcher: string;
}) => (installed ? `"${execPath}" --daemon` : loginCommand(execPath, launcher));

// `reg` arguments that add the entry (a command) or remove it (null).
export const runKeyArgs = (command: string | null) =>
  command
    ? ['add', RUN_KEY, '/v', VALUE, '/t', 'REG_SZ', '/d', command, '/f']
    : ['delete', RUN_KEY, '/v', VALUE, '/f'];

export async function syncLoginItem(run: Runner, enabled: boolean): Promise<void> {
  if (process.platform !== 'win32') {
    return;
  }
  const installed = Boolean(process.env.SNIPSTER_RESOURCES);
  const command = enabled
    ? loginCommandFor({ execPath: process.execPath, installed, launcher: LAUNCHER })
    : null;
  const result = await run('reg', runKeyArgs(command), { timeoutMs: 30_000 });
  // Removing an entry that isn't there fails, and there is nothing to remove.
  if (result.code !== 0 && enabled) {
    throw new ProcessError(`Could not add Snipster to Windows startup: ${result.stderr.trim()}`);
  }
}
