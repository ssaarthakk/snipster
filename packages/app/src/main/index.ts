import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain } from 'electron';
import { STATUS_CHANNEL } from '../preload/api.ts';
import { fetchStatus } from './daemon-client.ts';

// Snipster runs from the repo, so the daemon entry sits next to this package.
const daemonEntry = () => join(app.getAppPath(), '..', 'daemon', 'src', 'main.ts');

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1000,
    height: 700,
    webPreferences: {
      preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));
  }
}

ipcMain.handle(STATUS_CHANNEL, () => fetchStatus(daemonEntry()));

// Not top-level `await app.whenReady()`: Electron emits `ready` only after the ESM entry finishes
// loading, so awaiting it here deadlocks.
app.on('ready', createWindow);
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
