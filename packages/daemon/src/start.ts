// Run by Windows at sign-in (login-item.ts): starts the daemon in the background with its log
// file, then exits. Like the app's own start, this can't go through core's process wrapper: the
// daemon must outlive this process. A daemon that is already running exits by itself (main.ts).
import { spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataDir } from './paths.ts';

mkdirSync(dataDir(), { recursive: true });
const log = openSync(join(dataDir(), 'daemon.log'), 'a');
spawn(process.execPath, [fileURLToPath(new URL('./main.ts', import.meta.url))], {
  detached: true,
  stdio: ['ignore', log, log],
  windowsHide: true,
}).unref();
