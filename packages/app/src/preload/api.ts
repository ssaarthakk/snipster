import type { StatusResponse } from '@snipster/shared';

// The only surface the renderer gets. Keep it typed and small.
export type Api = {
  readonly status: () => Promise<StatusResponse>;
};

export const STATUS_CHANNEL = 'daemon:status';
