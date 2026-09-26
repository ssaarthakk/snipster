import type { Api } from '../../preload/api.ts';

declare global {
  interface Window {
    readonly api: Api;
  }
}
