// Types and helpers shared by the API's route files.
import type { DatabaseSync } from 'node:sqlite';
import {
  type CheckResult,
  type EdlIntent,
  type Job,
  parseJson,
  type ResearchQuery,
  type ResearchShort,
  type Settings,
  type SetupState,
} from '@snipster/shared';
import type { VoiceDesigner } from './voice.ts';

export type ApiDeps = {
  readonly db: DatabaseSync;
  readonly token: string;
  readonly checks: () => Promise<CheckResult[]>;
  // Niches that have a style profile (styles/<niche>.profile.json).
  readonly niches: () => string[];
  // A job's folder under jobsDir() (jobIdFor of its url).
  readonly jobFolder: (url: string) => string;
  readonly jobsDir: () => string;
  readonly grabFrame: (url: string, atS: number) => Promise<Buffer>;
  // A job was queued: the runner starts it if it is idle.
  readonly wake: () => void;
  // The Queue's Cancel: the runner stops the job (runner.ts).
  readonly cancel: (jobId: string) => void;
  // The Queue's Start now: the runner starts the job next, pausing a running one (runner.ts).
  readonly startNow: (jobId: string) => void;
  // Starts connecting a YouTube channel for a niche: Google's sign-in page to open.
  readonly connect: (niche: string) => Promise<string>;
  // Temporary (marketing samples): starts connecting your Google Drive, the sign-in page to open.
  readonly connectDrive: () => Promise<string>;
  // Settings were saved (the daemon keeps its Windows login entry in line with them).
  readonly settingsSaved: (settings: Settings) => void;
  // Learn now (Stats screen): starts learning a niche's style; the result arrives as an alert.
  readonly learn: (niche: string) => void;
  // Fix & recheck (Review screen): heals a held Short in the background (heal.ts), and whether one
  // is being healed now.
  readonly heal: (job: Job, nn: string) => void;
  // A hook pick (16c) or a trim (16f): renders the Short again from that intent, in the background
  // too, and saves it as its fix once the render worked.
  readonly refix: (job: Job, nn: string, intent: EdlIntent) => void;
  readonly healing: (jobId: string, nn: string) => boolean;
  // Shorts research (16g): the best Shorts for a search right now.
  readonly research: (query: ResearchQuery) => Promise<ResearchShort[]>;
  // First-run setup of the installed app (Phase 12): how it's going, and trying it again.
  readonly setup: { readonly state: () => SetupState; readonly retry: () => void };
  // Posts screen: cleared Shorts with no slot yet (per channel), and giving them the free slots.
  readonly waiting: () => Promise<Record<string, number>>;
  readonly scheduleWaiting: () => Promise<number>;
  // Review › Approved: one Short into its next free slot (null: none in two weeks).
  readonly scheduleShort: (jobId: string, nn: string) => Promise<string | null>;
  // Settings › Narrator: designing candidate voices and picking one (voice.ts).
  readonly voice: VoiceDesigner;
};

export type ApiRequest = {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: string;
};

export type ApiResponse = { readonly status: number; readonly body: unknown };

export const error = (status: number, message: string): ApiResponse => ({
  status,
  body: { error: message },
});

export const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

export type Handler = (
  deps: ApiDeps,
  body: string,
  params: string[],
) => ApiResponse | Promise<ApiResponse>;

// A handler that gets the request body parsed and validated; an invalid body is answered with 400.
export const withBody =
  <T>(
    schema: Parameters<typeof parseJson<T>>[1],
    handle: (deps: ApiDeps, data: T, params: string[]) => ApiResponse | Promise<ApiResponse>,
  ): Handler =>
  (deps, body, params) => {
    const parsed = parseJson(body, schema);
    return 'error' in parsed ? error(400, parsed.error) : handle(deps, parsed.data, params);
  };
