// The renderer's daemon calls, made from the main process: every answer is checked against the
// shared schemas before the renderer sees it.
import {
  AlertsResponseSchema,
  ChannelsResponseSchema,
  ClipsResponseSchema,
  ConnectResponseSchema,
  CredentialsStatusSchema,
  FrameResponseSchema,
  FreeResponseSchema,
  JobLogSchema,
  JobSchema,
  JobsResponseSchema,
  NichesResponseSchema,
  PostSchema,
  PostsResponseSchema,
  SettingsSchema,
  SourceSchema,
  SourcesResponseSchema,
  StatsResponseSchema,
  StatusResponseSchema,
} from '@snipster/shared';
import type { DaemonCalls } from '../preload/api.ts';
import { callDaemon } from './daemon-client.ts';

export function daemonCalls(daemonEntry: string): DaemonCalls {
  const call = (method: string, path: string, body?: unknown) =>
    callDaemon(daemonEntry, { method, path, body });
  return {
    status: async () => StatusResponseSchema.parse(await call('GET', '/status')),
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
    freeJob: async (jobId) =>
      FreeResponseSchema.parse(await call('POST', `/jobs/${jobId}/free`)).freedBytes,
    clips: async () => ClipsResponseSchema.parse(await call('GET', '/clips')).clips,
    decide: async (jobId, nn, decision) => {
      await call('POST', `/clips/${jobId}/${nn}`, { decision });
    },
    settings: async () => SettingsSchema.parse(await call('GET', '/settings')),
    saveSettings: async (settings) =>
      SettingsSchema.parse(await call('PUT', '/settings', settings)),
    channels: async () => ChannelsResponseSchema.parse(await call('GET', '/channels')).channels,
    connectChannel: async (niche) =>
      ConnectResponseSchema.parse(await call('POST', '/channels/connect', { niche })).authUrl,
    disconnectChannel: async (niche) => {
      await call('DELETE', `/channels/${encodeURIComponent(niche)}`);
    },
    credentials: async () => CredentialsStatusSchema.parse(await call('GET', '/credentials')),
    saveTwitchClient: async (client) => {
      await call('PUT', '/credentials/twitch', client);
    },
    posts: async () => PostsResponseSchema.parse(await call('GET', '/posts')).posts,
    cancelPost: async (id) => PostSchema.parse(await call('POST', `/posts/${id}/cancel`)),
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
