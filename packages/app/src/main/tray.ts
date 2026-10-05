// The tray (Phase 7, product-plan §10): closing the window keeps Snipster in the tray; the menu shows
// whether posting is on (the switch itself is in Settings), opens the window, or quits. Quit closes
// only the app (the daemon keeps clipping and posting); Quit completely also stops the daemon and
// everything it runs.
import { join } from 'node:path';
import { app, Menu, Notification, nativeImage, Tray } from 'electron';
import type { DaemonCalls } from '../preload/api.ts';

type TrayDeps = {
  readonly calls: DaemonCalls;
  // Shows (or recreates) the main window.
  readonly show: () => void;
  readonly quit: () => void;
  readonly quitAll: () => void;
};

// Whether posting is on; it is turned on and off in Settings only.
async function postingMenu(calls: DaemonCalls) {
  try {
    const { paused } = (await calls.settings()).posting;
    const label = paused ? 'Posting is paused (turn it on in Settings)' : 'Posting is on';
    return [{ label, enabled: false }];
  } catch {
    return [{ label: 'Snipster daemon is not answering', enabled: false }];
  }
}

// The Snipster logo (icon.png, 512 px, also the installer's) and its tray size, in the app folder.
export const appIcon = (file = 'icon.png') => join(app.getAppPath(), 'resources', file);

export function createTray(deps: TrayDeps): Tray {
  const icon = nativeImage.createFromPath(appIcon('tray.png'));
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
      { label: 'Quit completely (stops clipping and posting)', click: deps.quitAll },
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
  const notification = new Notification({ title: 'Snipster', body: message, icon: appIcon() });
  notification.on('click', show);
  notification.show();
}
