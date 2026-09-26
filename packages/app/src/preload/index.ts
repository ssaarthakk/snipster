import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from './api.ts';

const api: Api = {
  ping: () => ipcRenderer.invoke('ping'),
};

contextBridge.exposeInMainWorld('api', api);
