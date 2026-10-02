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
  freeJob: call('freeJob'),
  clips: call('clips'),
  decide: call('decide'),
  settings: call('settings'),
  saveSettings: call('saveSettings'),
  openFolder: (folder) => ipcRenderer.invoke(CHANNELS.openFolder, folder),
  onEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, event: DaemonEvent) => listener(event);
    ipcRenderer.on(CHANNELS.event, handler);
    return () => ipcRenderer.removeListener(CHANNELS.event, handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
