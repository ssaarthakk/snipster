// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// Uploading one Short to Google Drive (v3 over plain fetch, like the YouTube calls) into
// Snipster/<folder>, shared as "anyone with the link can view". With the drive.file scope Snipster
// sees only what it created, so folders are found by name. A failed call throws; the delivery loop
// tries again on its next round, so there is no resuming here.
import { openAsBlob } from 'node:fs';
import { z } from 'zod';
import type { Http } from '../http.ts';
import { apiError } from '../youtube/api.ts';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const ROOT = 'Snipster';

const IdSchema = z.object({ id: z.string() });
const ListSchema = z.object({ files: z.array(IdSchema) });
const UploadedSchema = z.object({ id: z.string(), webViewLink: z.string() });

async function call(http: Http, url: string, { what, ...init }: RequestInit & { what: string }) {
  const response = await http(url, init);
  if (!response.ok) {
    throw await apiError(response, `Drive ${what}`);
  }
  return response;
}

const json = (token: string) => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json; charset=UTF-8',
});

// Drive's query language escapes quotes and backslashes with a backslash.
const quoted = (text: string) => `'${text.replace(/[\\']/g, '\\$&')}'`;

// The folder's id, created when Snipster has none by that name in `parent` yet.
async function folder(http: Http, token: string, name: string, parent: string) {
  const q = `name = ${quoted(name)} and mimeType = '${FOLDER}' and ${quoted(parent)} in parents and trashed = false`;
  const found = await call(http, `${FILES}?${new URLSearchParams({ q, fields: 'files(id)' })}`, {
    headers: { authorization: `Bearer ${token}` },
    what: 'folder lookup',
  });
  const [existing] = ListSchema.parse(await found.json()).files;
  if (existing) {
    return existing.id;
  }
  const created = await call(http, `${FILES}?fields=id`, {
    method: 'POST',
    headers: json(token),
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
    what: 'folder create',
  });
  return IdSchema.parse(await created.json()).id;
}

type Upload = {
  readonly file: string;
  // The streamer's folder inside Snipster/.
  readonly folder: string;
  // The file's name on Drive.
  readonly name: string;
};

export async function uploadShort(http: Http, token: string, upload: Upload) {
  const parent = await folder(http, token, upload.folder, await folder(http, token, ROOT, 'root'));
  const video = await openAsBlob(upload.file, { type: 'video/mp4' });
  const session = await call(http, `${UPLOAD}?uploadType=resumable&fields=id,webViewLink`, {
    method: 'POST',
    headers: {
      ...json(token),
      'x-upload-content-type': 'video/mp4',
      'x-upload-content-length': String(video.size),
    },
    body: JSON.stringify({ name: upload.name, parents: [parent] }),
    what: 'upload start',
  });
  const location = session.headers.get('location');
  if (!location) {
    throw new Error('Drive upload start sent no upload address');
  }
  const sent = await call(http, location, { method: 'PUT', body: video, what: 'upload' });
  const { id, webViewLink } = UploadedSchema.parse(await sent.json());
  await call(http, `${FILES}/${id}/permissions`, {
    method: 'POST',
    headers: json(token),
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    what: 'share',
  });
  return { fileId: id, link: webViewLink };
}
