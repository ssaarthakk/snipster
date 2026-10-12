import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { YouTubeError } from '../errors.ts';
import { fakeHttp, jsonFixture, type Request, reply } from '../fake-http.ts';
import { uploadShort } from './upload.ts';

const SESSION = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=s1';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function short() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-drive-'));
  dirs.push(dir);
  const file = join(dir, '01.mp4');
  writeFileSync(file, Buffer.alloc(1000, 7));
  return { file, folder: "Dokibird's streams", name: 'Doki wins.mp4' };
}

const isLookup = (r: Request) => r.method === 'GET' && r.url.pathname === '/drive/v3/files';

// A fake Drive: `folders` is what each folder lookup finds; `start` answers the upload start.
function drive(folders: string, start = () => reply('', 200, { location: SESSION })) {
  return fakeHttp((r) => {
    if (isLookup(r)) {
      return jsonFixture(`drive/${folders}.json`);
    }
    if (r.method === 'POST' && r.url.pathname === '/drive/v3/files') {
      return jsonFixture('drive/folder-created.json');
    }
    if (r.method === 'POST' && r.url.pathname === '/upload/drive/v3/files') {
      return start();
    }
    if (r.method === 'PUT' && r.url.href === SESSION) {
      return jsonFixture('drive/uploaded.json');
    }
    if (r.method === 'POST' && r.url.pathname.endsWith('/permissions')) {
      return jsonFixture('drive/permission.json');
    }
    return undefined;
  });
}

describe('uploadShort', () => {
  it('creates the Snipster and streamer folders when Drive has none, and uploads into it', async () => {
    const { http, requests } = drive('folders-none');
    await uploadShort(http, 'tok', short());
    const created = requests.filter((r) => r.method === 'POST' && !isLookup(r)).slice(0, 2);
    expect(created.map((r) => JSON.parse(r.body))).toEqual([
      { name: 'Snipster', mimeType: 'application/vnd.google-apps.folder', parents: ['root'] },
      {
        name: "Dokibird's streams",
        mimeType: 'application/vnd.google-apps.folder',
        parents: ['folder-new'],
      },
    ]);
    const lookups = requests.filter(isLookup).map((r) => r.url.searchParams.get('q'));
    expect(lookups[1]).toContain("name = 'Dokibird\\'s streams'");
    const start = requests.find((r) => r.url.pathname === '/upload/drive/v3/files');
    expect(JSON.parse(start?.body ?? '')).toEqual({
      name: 'Doki wins.mp4',
      parents: ['folder-new'],
    });
    expect(start?.headers.get('x-upload-content-length')).toBe('1000');
  });

  it('reuses folders Drive already has', async () => {
    const { http, requests } = drive('folders-found');
    await uploadShort(http, 'tok', short());
    expect(requests.some((r) => r.url.pathname === '/drive/v3/files' && r.method === 'POST')).toBe(
      false,
    );
    const start = requests.find((r) => r.url.pathname === '/upload/drive/v3/files');
    expect(JSON.parse(start?.body ?? '').parents).toEqual(['folder-found']);
  });

  it('shares the file with anyone who has the link and returns the link', async () => {
    const { http, requests } = drive('folders-found');
    const uploaded = await uploadShort(http, 'tok', short());
    expect(uploaded).toEqual({
      fileId: 'file-1',
      link: 'https://drive.google.com/file/d/file-1/view?usp=drivesdk',
    });
    const share = requests.find((r) => r.url.pathname === '/drive/v3/files/file-1/permissions');
    expect(JSON.parse(share?.body ?? '')).toEqual({ role: 'reader', type: 'anyone' });
  });

  it('throws with Google’s reason when Drive refuses the upload', async () => {
    const { http } = drive('folders-found', () => jsonFixture('drive/storage-full.json', 403));
    const failed = uploadShort(http, 'tok', short());
    await expect(failed).rejects.toBeInstanceOf(YouTubeError);
    await expect(failed).rejects.toThrow(/Drive upload start failed.*storageQuotaExceeded/);
  });
});
