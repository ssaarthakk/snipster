import { z } from 'zod';
import { NicheSchema } from './style.ts';

// Phase 7: YouTube channels (one per niche), the posts scheduled on them, and the alerts the daemon
// raises (product-plan §6 S12, §10).

// A connected YouTube channel. Its refresh token never leaves the daemon.
export const ChannelSchema = z.object({
  niche: NicheSchema,
  channelId: z.string(),
  title: z.string(),
  // needs_reconnect: Google refused its login (invalid_grant); posting to it is paused.
  status: z.enum(['connected', 'needs_reconnect']),
  // After YouTube's per-channel upload limit, posting waits until then (ISO time).
  pausedUntil: z.string().nullable(),
});
export type Channel = z.infer<typeof ChannelSchema>;

// scheduled → uploading → uploaded (private, publishAt set) → published.
// manual: uploaded private but YouTube dropped publishAt (project not audited): publish in Studio.
export const POST_STATES = [
  'scheduled',
  'uploading',
  'uploaded',
  'published',
  'manual',
  'failed',
  'cancelled',
] as const;
export type PostState = (typeof POST_STATES)[number];

export const PostSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  nn: z.string(),
  niche: NicheSchema,
  // When it goes public (ISO, UTC).
  slotAt: z.string(),
  state: z.enum(POST_STATES),
  title: z.string(),
  videoId: z.string().nullable(),
  // In the description, to find the upload again after a lost response.
  ref: z.string(),
  error: z.string().nullable(),
  attempts: z.number().int(),
  // Whether YouTube shows it as a Short (a heuristic check), once published.
  isShort: z.boolean().nullable(),
});
export type Post = z.infer<typeof PostSchema>;

export const AlertSchema = z.object({
  id: z.number().int(),
  kind: z.string(),
  message: z.string(),
  createdAt: z.string(),
});
export type Alert = z.infer<typeof AlertSchema>;

// The Google OAuth client the daemon keeps (from the file below).
export const GoogleClientSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});
export type GoogleClient = z.infer<typeof GoogleClientSchema>;

// The OAuth client file Google Cloud gives for a Desktop app.
export const GoogleClientFileSchema = z.object({
  installed: z.looseObject({ client_id: z.string().min(1), client_secret: z.string().min(1) }),
});

export const TwitchClientSchema = z.object({
  clientId: z.string().trim().min(1),
  clientSecret: z.string().trim().min(1),
});
export type TwitchClient = z.infer<typeof TwitchClientSchema>;

// Temporary (marketing samples via Drive, docs/plans/2026-10-11-marketing-drive-samples.md):
// your Drive sign-in, kept as a secret.
export const DriveTokenSchema = z.object({ refreshToken: z.string() });

// Which API credentials the daemon has (never the secrets themselves). drive: temporary, as above.
export const CredentialsStatusSchema = z.object({
  google: z.boolean(),
  twitch: z.boolean(),
  drive: z.boolean(),
});
export type CredentialsStatus = z.infer<typeof CredentialsStatusSchema>;

export const ConnectRequestSchema = z.object({ niche: NicheSchema });
export const ConnectResponseSchema = z.object({ authUrl: z.url() });
