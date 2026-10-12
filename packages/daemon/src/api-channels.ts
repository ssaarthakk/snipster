// YouTube channels (one per niche) and the API credentials Phase 7 needs: the Google OAuth client
// file and the Twitch app. Secrets go in; only "do we have it" comes out.
import type { DatabaseSync } from 'node:sqlite';
import { deleteChannel, listChannels, readSecret, writeSecret } from '@snipster/core';
import {
  type CheckResult,
  ConnectRequestSchema,
  DriveTokenSchema,
  GoogleClientFileSchema,
  GoogleClientSchema,
  TwitchClientSchema,
} from '@snipster/shared';
import { error, type Handler, ok, withBody } from './api-http.ts';

export const getChannels: Handler = (deps) => ok({ channels: listChannels(deps.db) });

export const connectChannel = withBody(ConnectRequestSchema, async (deps, { niche }) => {
  if (!deps.niches().includes(niche)) {
    return error(400, `no style profile for the niche "${niche}"`);
  }
  try {
    return ok({ authUrl: await deps.connect(niche) });
  } catch (e) {
    return error(409, e instanceof Error ? e.message : String(e));
  }
});

export const disconnectChannel: Handler = (deps, _body, [niche = '']) => {
  deleteChannel(deps.db, niche);
  return ok(null, 204);
};

export const getCredentials: Handler = (deps) =>
  ok({
    google: readSecret(deps.db, 'google', GoogleClientSchema) !== null,
    twitch: readSecret(deps.db, 'twitch', TwitchClientSchema) !== null,
    drive: readSecret(deps.db, 'drive', DriveTokenSchema) !== null,
  });

// Temporary (marketing samples via Drive, docs/plans/2026-10-11-marketing-drive-samples.md).
export const connectDrive: Handler = async (deps) => {
  try {
    return ok({ authUrl: await deps.connectDrive() });
  } catch (e) {
    return error(409, e instanceof Error ? e.message : String(e));
  }
};

export const putGoogleClient = withBody(GoogleClientFileSchema, (deps, file) => {
  const { client_id: clientId, client_secret: clientSecret } = file.installed;
  writeSecret(deps.db, 'google', { clientId, clientSecret });
  return ok(null, 204);
});

export const putTwitchClient = withBody(TwitchClientSchema, (deps, client) => {
  writeSecret(deps.db, 'twitch', client);
  return ok(null, 204);
});

// A startup check (product-plan §12.7). Not required: Snipster clips without posting.
export function youtubeCheck(db: DatabaseSync): CheckResult {
  const channels = listChannels(db);
  const broken = channels.filter((c) => c.status !== 'connected');
  const detail = channels.length
    ? channels
        .map((c) => `${c.niche}: ${c.title}${c.status === 'connected' ? '' : ' (reconnect)'}`)
        .join(', ')
    : 'no YouTube channel connected (Channels screen)';
  return {
    name: 'YouTube channels',
    required: false,
    ok: channels.length > 0 && !broken.length,
    detail,
  };
}
