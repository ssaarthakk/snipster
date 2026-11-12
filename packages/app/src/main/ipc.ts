// What the renderer may ask the main process: daemon calls (answers checked against the shared
// schemas), opening a Shorts folder, opening an allowed web page, and picking the Google client file.
import { readFile } from 'node:fs/promises';
import { dialog, ipcMain, shell } from 'electron';
import { CHANNELS, type DaemonCalls } from '../preload/api.ts';
import { daemonCalls } from './daemon-calls.ts';
import { callDaemon, type Launch } from './daemon-client.ts';
import { isAllowedExternal } from './external.ts';
import { shortsFolder } from './media.ts';

// Returns the daemon calls, for the tray.
export function registerIpc(launch: Launch, jobsDir: () => string): DaemonCalls {
  const calls = daemonCalls(launch);
  ipcMain.handle(CHANNELS.daemon, (_event, name: unknown, ...args: unknown[]) => {
    if (typeof name !== 'string' || !Object.hasOwn(calls, name)) {
      throw new Error(`Unknown daemon call: ${String(name)}`);
    }
    // The renderer's arguments are checked again by the daemon's schemas.
    const call = calls[name as keyof DaemonCalls] as (...a: unknown[]) => Promise<unknown>;
    return call(...args);
  });
  ipcMain.handle(CHANNELS.openFolder, async (_event, folder: unknown) => {
    const dir = typeof folder === 'string' ? shortsFolder(jobsDir(), folder) : null;
    if (!dir) {
      throw new Error('Not a job folder');
    }
    await shell.openPath(dir);
  });
  ipcMain.handle(CHANNELS.openExternal, async (_event, url: unknown) => {
    if (typeof url !== 'string' || !isAllowedExternal(url)) {
      throw new Error(
        'Snipster only opens Google sign-in, YouTube, Twitch, Kick and the setup consoles',
      );
    }
    await shell.openExternal(url);
  });
  // The file is read here and validated by the daemon; the renderer never sees the secret.
  ipcMain.handle(CHANNELS.pickGoogleClient, async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Google OAuth client file (Desktop app)',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    const [file] = picked.filePaths;
    if (picked.canceled || !file) {
      return false;
    }
    const body: unknown = JSON.parse(await readFile(file, 'utf8'));
    await callDaemon(launch, { method: 'PUT', path: '/credentials/google', body });
    return true;
  });
  return calls;
}
