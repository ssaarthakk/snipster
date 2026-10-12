// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// The delivery loop: Shorts you approved from sources with posting off are uploaded to your Drive
// (Snipster/<source name>/) and their share links saved. A failed upload is tried again next round;
// after MAX_DRIVE_TRIES it stops and raises an alert. An expired Drive login raises one alert and
// counts no tries. Without Drive connected it does nothing.
import {
  AuthExpiredError,
  accessToken,
  countDriveFailure,
  dueUploads,
  getSource,
  listDriveUploads,
  MAX_DRIVE_TRIES,
  readSecret,
  saveDriveLink,
  uploadShort,
} from '@snipster/core';
import { DriveTokenSchema, GoogleClientSchema, type Job } from '@snipster/shared';
import { raise, type WebDeps } from './alerts.ts';
import { gatherShorts, type ShortInfo } from './posting-data.ts';

export type DeliveryDeps = WebDeps & { readonly jobDir: (job: Job) => string };

async function deliver(deps: DeliveryDeps, token: string, short: ShortInfo) {
  const folder = (short.sourceId && getSource(deps.db, short.sourceId)?.name) || 'Unknown source';
  try {
    const name = `${short.title}.mp4`;
    const uploaded = await uploadShort(deps.http, token, { file: short.file, folder, name });
    saveDriveLink(deps.db, { ...short, ...uploaded }, deps.now());
    deps.publish({ type: 'changed', what: 'clips' });
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : String(caught);
    const tries = countDriveFailure(deps.db, { ...short, error }, deps.now());
    if (tries >= MAX_DRIVE_TRIES) {
      const message = `Uploading “${short.title}” (${folder}) to Drive failed ${tries} times, so Snipster stopped trying: ${error}`;
      raise(deps, 'drive', message);
    }
  }
}

export async function deliveryTick(deps: DeliveryDeps): Promise<void> {
  const client = readSecret(deps.db, 'google', GoogleClientSchema);
  const drive = readSecret(deps.db, 'drive', DriveTokenSchema);
  if (!client || !drive) {
    return;
  }
  const shorts = await gatherShorts(deps.db, deps.jobDir);
  const due = dueUploads([...shorts.values()], listDriveUploads(deps.db));
  if (!due.length) {
    return;
  }
  const token = await accessToken(deps.http, client, drive.refreshToken).catch((error: unknown) => {
    if (!(error instanceof AuthExpiredError)) {
      throw error;
    }
    raise(deps, 'drive', 'Google Drive’s login expired: reconnect it in Settings › Accounts.');
    return null;
  });
  if (!token) {
    return;
  }
  for (const short of due) {
    await deliver(deps, token, short);
  }
}
