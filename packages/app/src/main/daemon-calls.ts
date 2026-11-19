// The renderer's daemon calls, made from the main process: every answer is checked against the
// shared schemas before the renderer sees it.
import {
  AlertsResponseSchema,
  ChannelsResponseSchema,
  ClipsResponseSchema,
  ConnectResponseSchema,
  CredentialsStatusSchema,
  FrameResponseSchema,
  FreeableSchema,
  FreeResponseSchema,
  JobLogSchema,
  JobSchema,
  JobsResponseSchema,
  LiveNowSchema,
  NichesResponseSchema,
  PostSchema,
  PostsResponseSchema,
  ResearchResponseSchema,
  ScheduledResponseSchema,
  SettingsSchema,
  SetupStateSchema,
  SlotResponseSchema,
  SourceSchema,
  SourcesResponseSchema,
  StatsResponseSchema,
  StatusResponseSchema,
  StorageSchema,
  VoiceStateSchema,
  WaitingResponseSchema,
} from '@snipster/shared';
import type { DaemonCalls } from '../preload/api.ts';
import { callDaemon, type Launch } from './daemon-client.ts';

type Call = (method: string, path: string, body?: unknown) => Promise<unknown>;

type YoutubeCalls = Pick<
  DaemonCalls,
  | 'channels'
  | 'connectChannel'
  | 'disconnectChannel'
  | 'connectDrive'
  | 'credentials'
  | 'saveTwitchClient'
  | 'posts'
  | 'cancelPost'
  | 'retryPost'
  | 'waiting'
  | 'scheduleWaiting'
  | 'scheduleClip'
  | 'alerts'
  | 'dismissAlert'
  | 'stats'
  | 'setActiveStyle'
  | 'learnNow'
>;

// Phases 7 and 8: channels and credentials, the posting schedule, alerts, stats and styles.
function youtubeCalls(call: Call): YoutubeCalls {
  return {
    channels: async () => ChannelsResponseSchema.parse(await call('GET', '/channels')).channels,
    connectChannel: async (niche) =>
      ConnectResponseSchema.parse(await call('POST', '/channels/connect', { niche })).authUrl,
    disconnectChannel: async (niche) => {
      await call('DELETE', `/channels/${encodeURIComponent(niche)}`);
    },
    connectDrive: async () =>
      ConnectResponseSchema.parse(await call('POST', '/drive/connect')).authUrl,
    credentials: async () => CredentialsStatusSchema.parse(await call('GET', '/credentials')),
    saveTwitchClient: async (client) => {
      await call('PUT', '/credentials/twitch', client);
    },
    posts: async () => PostsResponseSchema.parse(await call('GET', '/posts')).posts,
    cancelPost: async (id) =>
      PostSchema.parse(await call('POST', `/posts/${encodeURIComponent(id)}/cancel`)),
    retryPost: async (id) =>
      PostSchema.parse(await call('POST', `/posts/${encodeURIComponent(id)}/retry`)),
    waiting: async () => WaitingResponseSchema.parse(await call('GET', '/posts/waiting')).waiting,
    scheduleWaiting: async () =>
      ScheduledResponseSchema.parse(await call('POST', '/posts/waiting/schedule')).scheduled,
    scheduleClip: async (jobId, nn) =>
      SlotResponseSchema.parse(
        await call(
          'POST',
          `/clips/${encodeURIComponent(jobId)}/${encodeURIComponent(nn)}/schedule`,
        ),
      ).slotAt,
    alerts: async () => AlertsResponseSchema.parse(await call('GET', '/alerts')).alerts,
    dismissAlert: async (id) => {
      await call('POST', `/alerts/${id}/dismiss`);
    },
    stats: async () => StatsResponseSchema.parse(await call('GET', '/stats')),
    setActiveStyle: async (niche, versionId) => {
      await call('PUT', `/styles/${encodeURIComponent(niche)}/active`, { versionId });
    },
    learnNow: async (niche) => {
      await call('POST', `/styles/${encodeURIComponent(niche)}/learn`);
    },
  };
}

type ClipCalls = Pick<
  DaemonCalls,
  | 'clips'
  | 'decide'
  | 'healClip'
  | 'liveNow'
  | 'pickHook'
  | 'recordStream'
  | 'research'
  | 'stopStream'
  | 'trimClip'
>;

// Review: the finished Shorts, your decisions and edits; and Shorts research.
function clipCalls(call: Call): ClipCalls {
  return {
    clips: async () => ClipsResponseSchema.parse(await call('GET', '/clips')).clips,
    decide: async (jobId, nn, decision) => {
      await call('POST', `/clips/${jobId}/${nn}`, { decision });
    },
    healClip: async (jobId, nn) => {
      await call('POST', `/clips/${jobId}/${nn}/heal`);
    },
    pickHook: async (jobId, nn, hookText) => {
      await call('POST', `/clips/${jobId}/${nn}/hook`, { hookText });
    },
    liveNow: async () => LiveNowSchema.parse(await call('GET', '/live')),
    stopStream: async (sourceId) => {
      await call('POST', `/live/${encodeURIComponent(sourceId)}/stop`);
    },
    recordStream: async (sourceId) => {
      await call('POST', `/live/${encodeURIComponent(sourceId)}/record`);
    },
    research: async (query) =>
      ResearchResponseSchema.parse(await call('POST', '/research', query)).shorts,
    trimClip: async (jobId, nn, edit) => {
      await call('POST', `/clips/${jobId}/${nn}/trim`, edit);
    },
  };
}

export function daemonCalls(launch: Launch): DaemonCalls {
  const call = (method: string, path: string, body?: unknown) =>
    callDaemon(launch, { method, path, body });
  return {
    status: async () => StatusResponseSchema.parse(await call('GET', '/status')),
    setup: async () => SetupStateSchema.parse(await call('GET', '/setup')),
    retrySetup: async () => {
      await call('POST', '/setup/retry');
    },
    niches: async () => NichesResponseSchema.parse(await call('GET', '/niches')).niches,
    sources: async () => SourcesResponseSchema.parse(await call('GET', '/sources')).sources,
    saveSource: async ({ id, ...source }) =>
      SourceSchema.parse(
        await (id ? call('PUT', `/sources/${id}`, source) : call('POST', '/sources', source)),
      ),
    deleteSource: async (id) => {
      await call('DELETE', `/sources/${id}`);
    },
    frame: async (url, atS) =>
      FrameResponseSchema.parse(await call('POST', '/sources/frame', { url, atS })).image,
    jobs: async () => JobsResponseSchema.parse(await call('GET', '/jobs')).jobs,
    createJob: async (url, sourceId) =>
      JobSchema.parse(await call('POST', '/jobs', { url, sourceId })),
    jobLog: async (jobId) => JobLogSchema.parse(await call('GET', `/jobs/${jobId}/log`)),
    retryJob: async (jobId) => JobSchema.parse(await call('POST', `/jobs/${jobId}/retry`)),
    startJob: async (jobId) => JobSchema.parse(await call('POST', `/jobs/${jobId}/start`)),
    cancelJob: async (jobId) => {
      await call('POST', `/jobs/${jobId}/cancel`);
    },
    deleteJob: async (jobId) => {
      await call('DELETE', `/jobs/${jobId}`);
    },
    freeJob: async (jobId) =>
      FreeResponseSchema.parse(await call('POST', `/jobs/${jobId}/free`)).freedBytes,
    storage: async () => StorageSchema.parse(await call('GET', '/storage')),
    freeStorage: async (what) =>
      FreeResponseSchema.parse(await call('POST', `/storage/${FreeableSchema.parse(what)}/free`))
        .freedBytes,
    settings: async () => SettingsSchema.parse(await call('GET', '/settings')),
    saveSettings: async (settings) =>
      SettingsSchema.parse(await call('PUT', '/settings', settings)),
    voice: async () => VoiceStateSchema.parse(await call('GET', '/voice')),
    designVoices: async () => VoiceStateSchema.parse(await call('POST', '/voice/design')),
    pickVoice: async (candidate) =>
      VoiceStateSchema.parse(await call('POST', `/voice/pick/${Math.trunc(candidate)}`)),
    ...youtubeCalls(call),
    ...clipCalls(call),
  };
}
