import { appendFileSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, protocol } from 'electron';
import { CHANNELS } from '../preload/api.ts';
import { registerAppInfo } from './app-info.ts';
import {
  dataDir,
  followEvents,
  isHealthy,
  type Launch,
  readInfo,
  startDaemon,
} from './daemon-client.ts';
import { daemonEnv } from './daemon-env.ts';
import { registerIpc } from './ipc.ts';
import { mediaFile, parseRange, voiceFile } from './media.ts';
import { stopTree, stopWorkers, switchOver } from './switch-over.ts';
import { appIcon, createTray, notify } from './tray.ts';

// Installed (Phase 12): the bundled daemon on this app's own executable, with the installed
// resources; in development, the daemon's sources (next to this package) on mise's Node.
const launch = (): Launch =>
  app.isPackaged
    ? {
        command: process.execPath,
        args: [join(process.resourcesPath, 'daemon', 'main.js')],
        env: daemonEnv({ resources: process.resourcesPath, dataDir: dataDir(), base: process.env }),
      }
    : { command: 'node', args: [join(app.getAppPath(), '..', 'daemon', 'src', 'main.ts')] };

// Windows starts the installed app with --daemon at sign-in (the login item): it starts the daemon
// in the background and quits, without a window or tray icon.
const daemonOnly = process.argv.includes('--daemon');
// One app, like Discord: opening it again shows the running window (second-instance) and quits.
// The --daemon start takes no lock, so it never blocks the app or brings its window up.
const primary = daemonOnly || app.requestSingleInstanceLock();
if (!primary) {
  app.quit();
}
const jobsDir = () => join(dataDir(), 'jobs');

// Before `ready`: the scheme must stream (video seeking) and work with fetch.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'snipster-media',
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true },
  },
]);

const MEDIA_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.flac': 'audio/flac',
};

// A Short's video or thumbnail, with byte ranges so the player can seek (see media.ts).
function serveMedia(request: Request): Response {
  const file = mediaFile(jobsDir(), request.url) ?? voiceFile(dataDir(), request.url);
  if (!file || !existsSync(file)) {
    return new Response('not found', { status: 404 });
  }
  const size = statSync(file).size;
  const type = MEDIA_TYPES[extname(file)] ?? 'application/octet-stream';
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

// Closing the window hides it to the tray; only Quit (tray) ends the app.
let quitting = false;
let mainWindow: BrowserWindow | null = null;

// The window's errors go to app.log, so a screen that broke can be looked into afterwards. Logging
// never takes the app down, and stops at 1 MB (an error loop can't fill the disk).
const MAX_LOG_BYTES = 1_000_000;

function logErrors(window: BrowserWindow): void {
  window.webContents.on('console-message', (details) => {
    if (details.level !== 'error') {
      return;
    }
    const path = join(dataDir(), 'app.log');
    const where = `${details.sourceId}:${details.lineNumber}`;
    try {
      if (!existsSync(path) || statSync(path).size < MAX_LOG_BYTES) {
        appendFileSync(path, `${new Date().toISOString()} ${details.message} (${where})\n`);
      }
    } catch (error) {
      process.stderr.write(`app.log: ${String(error)}\n`);
    }
  });
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    // Installed, the exe has it too; in development the window would show Electron's.
    icon: appIcon(),
    width: 1280,
    height: 820,
    minWidth: 1000,
    minHeight: 640,
    // The app's own background, so the window doesn't flash white while it loads.
    backgroundColor: '#0a0a0b',
    webPreferences: {
      preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // No File / Edit / View menu bar: everything is in the sidebar.
  window.removeMenu();
  logErrors(window);
  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));
  }
  window.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      window.hide();
    }
  });
  return window;
}

function showWindow(): void {
  mainWindow ??= createWindow();
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

// Tray › Quit completely: the daemon with everything it started, any orphaned worker, then the app.
// exit, not quit: nothing gets the chance to start the daemon again on the way out.
async function quitEverything(): Promise<void> {
  const info = await readInfo();
  // Only a daemon that answers: a left-over daemon.json's pid may be another program's by now.
  if (info && (await isHealthy(info))) {
    await stopTree(info.pid);
  }
  await stopWorkers();
  app.exit(0);
}

const calls = registerIpc(launch(), jobsDir);
registerAppInfo();

// Not top-level `await app.whenReady()`: Electron emits `ready` only after the ESM entry finishes
// loading, so awaiting it here deadlocks.
app.on('ready', () => void ready());

async function ready(): Promise<void> {
  if (!primary) {
    return;
  }
  // Installed, the first start takes over from a dev setup (switch-over.ts) before any daemon runs.
  if (app.isPackaged) {
    await switchOver({ dataDir: dataDir(), now: new Date(), stop: stopTree });
  }
  if (daemonOnly) {
    startDaemon(launch());
    app.quit();
    return;
  }
  // The installer's app ID (appId in electron-builder.yml): Windows matches the window to the Start
  // menu shortcut by it, for the taskbar icon and the notifications' name. Another ID shows whatever
  // else Windows has under it (development's electron.exe registered "Snipster").
  app.setAppUserModelId('dev.snipster.app');
  protocol.handle('snipster-media', serveMedia);
  mainWindow = createWindow();
  // Only once the window exists: a second start during switch-over must not create one early.
  app.on('second-instance', showWindow);
  createTray({
    calls,
    show: showWindow,
    // before-quit lets the window close for real.
    quit: () => app.quit(),
    quitAll: () => void quitEverything(),
  });
  void followEvents(launch(), (event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(CHANNELS.event, event);
    }
    if (event.type === 'alert') {
      notify(event.alert.message, showWindow);
    }
  });
}
app.on('before-quit', () => {
  quitting = true;
});
app.on('activate', showWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
