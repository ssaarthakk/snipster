import { listAlerts, listDriveUploads, saveSource, setDecision, writeSecret } from '@snipster/core';
import { fakeHttp, jsonFixture, reply } from '@snipster/core/fake-http';
import { describe, expect, it } from 'vitest';
import { deliveryTick } from './delivery.ts';
import { world } from './poster-world.ts';

const SESSION = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=s1';

// Google: the token endpoint, and a Drive whose upload start answers `start`.
const google = (start = () => reply('', 200, { location: SESSION }), token = 'token-refreshed') =>
  fakeHttp((r) => {
    if (r.url.host === 'oauth2.googleapis.com') {
      return jsonFixture(`youtube/${token}.json`, token === 'invalid-grant' ? 400 : 200);
    }
    if (r.method === 'GET') {
      return jsonFixture('drive/folders-found.json');
    }
    if (r.method === 'PUT') {
      return jsonFixture('drive/uploaded.json');
    }
    if (r.url.pathname === '/upload/drive/v3/files') {
      return start();
    }
    return jsonFixture('drive/permission.json');
  });

// The poster's world with xQc's posting turned off, Drive connected, and Short 01 approved.
async function marketing(http: ReturnType<typeof google>['http']) {
  const made = await world(http);
  saveSource(made.db, { ...made.source, post: false });
  writeSecret(made.db, 'drive', { refreshToken: '1//drive' });
  setDecision(made.db, { jobId: 'j1', nn: '01', decision: 'approved' });
  return made;
}

const failing = () => jsonFixture('drive/storage-full.json', 403);

describe('deliveryTick', () => {
  it('uploads only the approved Short and saves its link', async () => {
    const { http, requests } = google();
    const { deps, db } = await marketing(http);
    await deliveryTick(deps);
    expect([...listDriveUploads(db)]).toEqual([
      [
        'j1/01',
        {
          link: 'https://drive.google.com/file/d/file-1/view?usp=drivesdk',
          attempts: 0,
        },
      ],
    ]);
    expect(requests.filter((r) => r.method === 'PUT')).toHaveLength(1);
  });

  it('counts a failed try, and after the 5th stops trying and raises one alert', async () => {
    const { http, requests } = google(failing);
    const { deps, db } = await marketing(http);
    for (let round = 0; round < 6; round += 1) {
      await deliveryTick(deps);
    }
    expect(listDriveUploads(db).get('j1/01')).toMatchObject({ link: null, attempts: 5 });
    expect(requests.filter((r) => r.url.pathname === '/upload/drive/v3/files')).toHaveLength(5);
    const alerts = listAlerts(db).filter((a) => a.kind === 'drive');
    expect(alerts.map((a) => a.message)).toEqual([
      expect.stringMatching(/“Short 01” \(xQc\) to Drive failed 5 times.*storageQuotaExceeded/),
    ]);
  });

  it('raises a reconnect alert and counts no tries when the Drive login expired', async () => {
    const { http } = google(undefined, 'invalid-grant');
    const { deps, db } = await marketing(http);
    await deliveryTick(deps);
    expect(listDriveUploads(db).size).toBe(0);
    expect(listAlerts(db).map((a) => a.message)).toEqual([
      expect.stringContaining('reconnect it in Settings › Accounts'),
    ]);
  });

  it('never posts to Drive from a source with posting on, or without Drive connected', async () => {
    const { http, requests } = google();
    const { deps, db, source } = await world(http);
    setDecision(db, { jobId: 'j1', nn: '01', decision: 'approved' });
    writeSecret(db, 'drive', { refreshToken: '1//drive' });
    await deliveryTick(deps);
    saveSource(db, { ...source, post: false });
    db.prepare("DELETE FROM settings WHERE key = 'secret:drive'").run();
    await deliveryTick(deps);
    expect(requests).toHaveLength(0);
  });
});
