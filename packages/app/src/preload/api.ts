import type {
  Alert,
  Channel,
  Clip,
  CredentialsStatus,
  DaemonEvent,
  Decision,
  Freeable,
  Job,
  JobLog,
  LiveNow,
  Post,
  ResearchQuery,
  ResearchShort,
  Settings,
  SetupState,
  Source,
  SourceInput,
  StatsResponse,
  StatusResponse,
  Storage,
  TrimEdit,
  TwitchClient,
  VoiceState,
} from '@snipster/shared';

// What the renderer may ask the daemon, through the main process (which checks every answer).
export type DaemonCalls = {
  readonly status: () => Promise<StatusResponse>;
  // First-run setup of the installed app (Phase 12), and trying it again after a failure.
  readonly setup: () => Promise<SetupState>;
  readonly retrySetup: () => Promise<void>;
  readonly niches: () => Promise<string[]>;
  readonly sources: () => Promise<Source[]>;
  readonly saveSource: (source: SourceInput & { id?: string }) => Promise<Source>;
  readonly deleteSource: (id: string) => Promise<void>;
  // A frame of a video as a data URL, to draw a cam box on.
  readonly frame: (url: string, atS: number) => Promise<string>;
  readonly jobs: () => Promise<Job[]>;
  readonly createJob: (url: string, sourceId: string) => Promise<Job>;
  readonly jobLog: (jobId: string) => Promise<JobLog>;
  // Queues a failed job again; it resumes at the step that failed.
  readonly retryJob: (jobId: string) => Promise<Job>;
  // Starts a queued job now, ahead of the queue and the nightly window; a running job pauses for it.
  readonly startJob: (jobId: string) => Promise<Job>;
  // Stops a queued, running or waiting job; it ends failed, and Retry brings it back.
  readonly cancelJob: (jobId: string) => Promise<void>;
  // Deletes a failed job and its folder (refused once one of its Shorts is on YouTube).
  readonly deleteJob: (jobId: string) => Promise<void>;
  // Deletes a finished job's source video and audio now; returns the bytes freed.
  readonly freeJob: (jobId: string) => Promise<number>;
  // Settings › Storage: what can be freed, and freeing it; returns the bytes freed.
  readonly storage: () => Promise<Storage>;
  readonly freeStorage: (what: Freeable) => Promise<number>;
  readonly clips: () => Promise<Clip[]>;
  readonly decide: (jobId: string, nn: string, decision: Decision | null) => Promise<void>;
  // Fix & recheck: the daemon heals a held Short in the background.
  readonly healClip: (jobId: string, nn: string) => Promise<void>;
  // A hook pick (16c): the daemon renders the Short again with that hook, in the background.
  readonly pickHook: (jobId: string, nn: string, hookText: string) => Promise<void>;
  // A trim (16f): the start or end a second earlier or later; rendered again in the background.
  readonly trimClip: (jobId: string, nn: string, edit: TrimEdit) => Promise<void>;
  // Shorts research (16g): the best Shorts for a search right now.
  readonly research: (query: ResearchQuery) => Promise<ResearchShort[]>;
  readonly settings: () => Promise<Settings>;
  readonly saveSettings: (settings: Settings) => Promise<Settings>;
  // Settings › Narrator (16a): the candidate voices, designing them (background), picking one.
  readonly voice: () => Promise<VoiceState>;
  readonly designVoices: () => Promise<VoiceState>;
  readonly pickVoice: (candidate: number) => Promise<VoiceState>;
  // Phase 7: YouTube channels, credentials, the posting schedule and alerts.
  readonly channels: () => Promise<Channel[]>;
  // Google's sign-in page for connecting a channel to the niche (the app opens it).
  readonly connectChannel: (niche: string) => Promise<string>;
  readonly disconnectChannel: (niche: string) => Promise<void>;
  // Temporary (marketing samples): Google's sign-in page for connecting your Drive.
  readonly connectDrive: () => Promise<string>;
  readonly credentials: () => Promise<CredentialsStatus>;
  readonly saveTwitchClient: (client: TwitchClient) => Promise<void>;
  readonly posts: () => Promise<Post[]>;
  readonly cancelPost: (id: string) => Promise<Post>;
  // Schedules a failed post again (the poster gives it the next free slot).
  readonly retryPost: (id: string) => Promise<Post>;
  // Cleared Shorts with no slot yet, per channel niche; and giving them the free slots (how many got one).
  readonly waiting: () => Promise<Record<string, number>>;
  readonly scheduleWaiting: () => Promise<number>;
  // One approved Short into its channel's next free slot (null: none free in two weeks).
  readonly scheduleClip: (jobId: string, nn: string) => Promise<string | null>;
  readonly alerts: () => Promise<Alert[]>;
  // 15c: the focus streams watched live now.
  readonly liveNow: () => Promise<LiveNow>;
  // Stops recording one live stream (its source id) until it ends; and records it again.
  readonly stopStream: (sourceId: string) => Promise<void>;
  readonly recordStream: (sourceId: string) => Promise<void>;
  readonly dismissAlert: (id: number) => Promise<void>;
  // Phase 8: posted Shorts' stats and the style versions learned from them.
  readonly stats: () => Promise<StatsResponse>;
  // Makes a learned version the niche's style (null: back to the checked-in profile).
  readonly setActiveStyle: (niche: string, versionId: string | null) => Promise<void>;
  // Starts learning now; the result arrives as an alert.
  readonly learnNow: (niche: string) => Promise<void>;
};

export type AppInfo = {
  readonly version: string;
  readonly dataDir: string;
  readonly installed: boolean;
};

export type AppFile = 'data' | 'licenses';

// The only surface the renderer gets. Keep it typed and small.
export type Api = DaemonCalls & {
  // Opens a job's Shorts folder in the file manager.
  readonly openFolder: (folder: string) => Promise<void>;
  // Opens a page in your browser (only Google sign-in, YouTube and the setup consoles).
  readonly openExternal: (url: string) => Promise<void>;
  // Lets you pick the Google OAuth client file and hands it to the daemon; false if cancelled.
  readonly pickGoogleClient: () => Promise<boolean>;
  // The app's version and data folder, and whether it's the installed app (Settings › App).
  readonly appInfo: () => Promise<AppInfo>;
  // Opens the data folder or the third-party license notice.
  readonly openAppFile: (what: AppFile) => Promise<void>;
  // Live job updates, log lines and step progress; returns a function that stops listening.
  readonly onEvent: (listener: (event: DaemonEvent) => void) => () => void;
};

export const CHANNELS = {
  daemon: 'daemon:call',
  event: 'daemon:event',
  openFolder: 'app:open-folder',
  openExternal: 'app:open-external',
  pickGoogleClient: 'app:pick-google-client',
  appInfo: 'app:info',
  openAppFile: 'app:open-file',
} as const;
