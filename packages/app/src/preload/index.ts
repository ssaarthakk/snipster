import type { DaemonEvent } from '@snipster/shared';
import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron';
import { type Api, CHANNELS, type DaemonCalls } from './api.ts';

const call =
  <K extends keyof DaemonCalls>(name: K) =>
  (...args: Parameters<DaemonCalls[K]>) =>
    ipcRenderer.invoke(CHANNELS.daemon, name, ...args);

const api: Api = {
  status: call('status'),
  niches: call('niches'),
  sources: call('sources'),
  saveSource: call('saveSource'),
  deleteSource: call('deleteSource'),
  frame: call('frame'),
  jobs: call('jobs'),
  createJob: call('createJob'),
  jobLog: call('jobLog'),
  retryJob: call('retryJob'),
  startJob: call('startJob'),
  cancelJob: call('cancelJob'),
  deleteJob: call('deleteJob'),
  freeJob: call('freeJob'),
  setup: call('setup'),
  retrySetup: call('retrySetup'),
  storage: call('storage'),
  freeStorage: call('freeStorage'),
  clips: call('clips'),
  decide: call('decide'),
  healClip: call('healClip'),
  pickHook: call('pickHook'),
  trimClip: call('trimClip'),
  research: call('research'),
  settings: call('settings'),
  saveSettings: call('saveSettings'),
  channels: call('channels'),
  connectChannel: call('connectChannel'),
  disconnectChannel: call('disconnectChannel'),
  connectDrive: call('connectDrive'),
  credentials: call('credentials'),
  saveTwitchClient: call('saveTwitchClient'),
  posts: call('posts'),
  cancelPost: call('cancelPost'),
  retryPost: call('retryPost'),
  waiting: call('waiting'),
  scheduleWaiting: call('scheduleWaiting'),
  scheduleClip: call('scheduleClip'),
  voice: call('voice'),
  designVoices: call('designVoices'),
  pickVoice: call('pickVoice'),
  alerts: call('alerts'),
  liveNow: call('liveNow'),
  stopStream: call('stopStream'),
  recordStream: call('recordStream'),
  dismissAlert: call('dismissAlert'),
  stats: call('stats'),
  setActiveStyle: call('setActiveStyle'),
  learnNow: call('learnNow'),
  openFolder: (folder) => ipcRenderer.invoke(CHANNELS.openFolder, folder),
  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
  pickGoogleClient: () => ipcRenderer.invoke(CHANNELS.pickGoogleClient),
  appInfo: () => ipcRenderer.invoke(CHANNELS.appInfo),
  openAppFile: (what) => ipcRenderer.invoke(CHANNELS.openAppFile, what),
  onEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, event: DaemonEvent) => listener(event);
    ipcRenderer.on(CHANNELS.event, handler);
    return () => ipcRenderer.removeListener(CHANNELS.event, handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
