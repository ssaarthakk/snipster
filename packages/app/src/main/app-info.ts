// Settings › App (Phase 12): the app's version and data folder, opening that folder, and the
// third-party license notice that ships with the bundled tools.
import { join } from 'node:path';
import { app, ipcMain, shell } from 'electron';
import { type AppInfo, CHANNELS } from '../preload/api.ts';
import { dataDir } from './daemon-client.ts';

// Installed, the notice sits with the tools (scripts/collect-bin.ts); in development, the license.
const licenses = () =>
  app.isPackaged
    ? join(process.resourcesPath, 'bin', 'THIRD-PARTY-LICENSES.md')
    : join(app.getAppPath(), '..', '..', 'LICENSE');

export function registerAppInfo(): void {
  ipcMain.handle(
    CHANNELS.appInfo,
    (): AppInfo => ({ version: app.getVersion(), dataDir: dataDir(), installed: app.isPackaged }),
  );
  ipcMain.handle(CHANNELS.openAppFile, async (_event, what: unknown) => {
    const path = what === 'data' ? dataDir() : what === 'licenses' ? licenses() : null;
    if (!path) {
      throw new Error(`Snipster opens only its data folder and licenses, not ${String(what)}`);
    }
    const error = await shell.openPath(path);
    if (error) {
      throw new Error(error);
    }
  });
}
