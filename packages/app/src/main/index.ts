import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, protocol, shell } from 'electron';
import { CHANNELS, type DaemonCalls } from '../preload/api.ts';
import { daemonCalls } from './daemon-calls.ts';
import { dataDir, followEvents } from './daemon-client.ts';
import { mediaFile, parseRange, shortsFolder } from './media.ts';

// Snipster runs from the repo, so the daemon entry sits next to this package.
const daemonEntry = () => join(app.getAppPath(), '..', 'daemon', 'src', 'main.ts');
const jobsDir = () => join(dataDir(), 'jobs');

// Before `ready`: the scheme must stream (video seeking) and work with fetch.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'snipster-media',
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true },
  },
]);

// A Short's video or thumbnail, with byte ranges so the player can seek (see media.ts).
function serveMedia(request: Request): Response {
  const file = mediaFile(jobsDir(), request.url);
  if (!file || !existsSync(file)) {
    return new Response('not found', { status: 404 });
  }
  const size = statSync(file).size;
  const type = file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
  const header = request.headers.get('range');
  const range = header ? parseRange(header, size) : { start: 0, end: size - 1 };
  if (!range) {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  const stream = Readable.toWeb(createReadStream(file, range)) as ReadableStream<Uint8Array>;
  return new Response(stream, {
    status: header ? 206 : 200,
    headers: {
      'content-type': type,
      'accept-ranges': 'bytes',
      'content-length': String(range.end - range.start + 1),
      ...(header ? { 'content-range': `bytes ${range.start}-${range.end}/${size}` } : {}),
    },
  });
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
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

const calls = daemonCalls(daemonEntry());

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

// Not top-level `await app.whenReady()`: Electron emits `ready` only after the ESM entry finishes
// loading, so awaiting it here deadlocks.
app.on('ready', () => {
  protocol.handle('snipster-media', serveMedia);
  createWindow();
  void followEvents(daemonEntry(), (event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(CHANNELS.event, event);
    }
  });
});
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
