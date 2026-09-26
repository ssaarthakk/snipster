import { contextBridge, ipcRenderer } from 'electron';
import { type Api, STATUS_CHANNEL } from './api.ts';

const api: Api = {
  status: () => ipcRenderer.invoke(STATUS_CHANNEL),
};

contextBridge.exposeInMainWorld('api', api);
