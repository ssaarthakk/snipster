// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// Google's sign-in page for your Drive: a copy of youtube/oauth.ts authUrl that asks only for
// drive.file (the files Snipster creates), kept separate so the YouTube sign-in stays untouched.
import type { GoogleClient } from '@snipster/shared';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

type AuthRequest = {
  readonly redirectUri: string;
  readonly challenge: string;
  readonly state: string;
};

export function driveAuthUrl(client: GoogleClient, request: AuthRequest): string {
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: request.redirectUri,
    response_type: 'code',
    scope: SCOPE,
    // A refresh token every time, and the account chooser (your own Google account).
    access_type: 'offline',
    prompt: 'consent select_account',
    code_challenge: request.challenge,
    code_challenge_method: 'S256',
    state: request.state,
  });
  return `${AUTH_URL}?${params}`;
}
