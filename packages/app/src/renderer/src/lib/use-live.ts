import type { DaemonEvent } from '@snipster/shared';
import { useEffect } from 'react';
import { useLoad } from './use-load.ts';

type Topic = Extract<DaemonEvent, { type: 'changed' }>['what'];

// Loads data from the daemon, and again whenever the daemon says it changed.
export function useLiveLoad<T>(fetch: () => Promise<T>, topic: Topic) {
  const result = useLoad(fetch);
  const { reload } = result;
  useEffect(
    () =>
      window.api.onEvent((event) => {
        if (event.type === 'changed' && event.what === topic) {
          void reload();
        }
      }),
    [reload, topic],
  );
  return result;
}

// A slot time as your local weekday and time, e.g. "Sat 19:00".
export const slotTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
