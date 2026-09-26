import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Snipster runs from the repo (no installer), so the worker is found relative to this file.
export const workerDir = fileURLToPath(new URL('../../../worker', import.meta.url));

export const dataDir = () =>
  process.env.SNIPSTER_HOME ?? join(process.env.LOCALAPPDATA ?? homedir(), 'Snipster');
