// The tray (Phase 7, product-plan §10): closing the window keeps Snipster in the tray; the menu shows
// whether posting runs, pauses or resumes it (the kill switch), opens the window, or quits. Quitting
// closes only the app: the daemon keeps clipping and posting.
import { join } from 'node:path';
import { app, Menu, Notification, nativeImage, Tray } from 'electron';
import type { DaemonCalls } from '../preload/api.ts';

type TrayDeps = {
  readonly calls: DaemonCalls;
  // Shows (or recreates) the main window.
  readonly show: () => void;
  readonly quit: () => void;
};

async function postingMenu(calls: DaemonCalls) {
  try {
    const settings = await calls.settings();
    const { paused } = settings.posting;
    return [
      { label: paused ? 'Posting is paused' : 'Posting is on', enabled: false },
      {
        label: paused ? 'Resume posting' : 'Pause posting',
        click: () =>
          void calls.saveSettings({
            ...settings,
            posting: { ...settings.posting, paused: !paused },
          }),
      },
    ];
  } catch {
    return [{ label: 'Snipster daemon is not answering', enabled: false }];
  }
}

export function createTray(deps: TrayDeps): Tray {
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'tray.png'));
  const tray = new Tray(icon);
  tray.setToolTip('Snipster');
  tray.on('click', deps.show);
  // Built when opened, so the posting line is current.
  tray.on('right-click', async () => {
    const menu = Menu.buildFromTemplate([
      ...(await postingMenu(deps.calls)),
      { type: 'separator' },
      { label: 'Open Snipster', click: deps.show },
      { label: 'Quit (the daemon keeps posting)', click: deps.quit },
    ]);
    tray.popUpContextMenu(menu);
  });
  return tray;
}

// A desktop notification for a daemon alert; clicking it opens the window.
export function notify(message: string, show: () => void): void {
  if (!Notification.isSupported()) {
    return;
  }
  const notification = new Notification({ title: 'Snipster', body: message });
  notification.on('click', show);
  notification.show();
}
