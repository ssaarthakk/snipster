import type { DaemonEvent } from '@snipster/shared';
import { useEffect } from 'react';
import { useLoad } from './use-load.ts';

// What a screen can follow: what the daemon announces, plus Shorts and jobs. Shorts change when a
// job finishes or you decide on one, jobs whenever one moves on.
export type Topic = Extract<DaemonEvent, { type: 'changed' }>['what'] | 'jobs';

const LOCAL = 'snipster:changed';

// The daemon reads the screens load. Defined once so each is a stable function for useLoad.
export const fetches = {
  alerts: () => window.api.alerts(),
  channels: () => window.api.channels(),
  checks: async () => (await window.api.status()).checks,
  clips: () => window.api.clips(),
  jobs: () => window.api.jobs(),
  posts: () => window.api.posts(),
  settings: () => window.api.settings(),
  sources: () => window.api.sources(),
  stats: () => window.api.stats(),
  waiting: () => window.api.waiting(),
};

// Tells every screen showing `topic` that this window changed it (the daemon announces only the
// changes it makes itself).
export const announce = (topic: Topic) =>
  window.dispatchEvent(new CustomEvent<Topic>(LOCAL, { detail: topic }));

// A Short shows its post's state, so a change to posts is a change to clips too.
const covers = (topic: Topic, changed: Topic) =>
  changed === topic || (topic === 'clips' && changed === 'posts');

const concerns = (event: DaemonEvent, topic: Topic) =>
  event.type === 'job'
    ? topic === 'jobs' || (topic === 'clips' && event.job.status === 'done')
    : event.type === 'changed' && covers(topic, event.what);

// Loads data from the daemon, and again whenever it changes.
export function useLiveLoad<T>(fetch: () => Promise<T>, topic: Topic) {
  const result = useLoad(fetch);
  const { reload } = result;
  useEffect(() => {
    const stop = window.api.onEvent((event) => {
      if (concerns(event, topic)) {
        void reload();
      }
    });
    const onLocal = (event: Event) => {
      if (event instanceof CustomEvent && covers(topic, event.detail)) {
        void reload();
      }
    };
    window.addEventListener(LOCAL, onLocal);
    return () => {
      stop();
      window.removeEventListener(LOCAL, onLocal);
    };
  }, [reload, topic]);
  return result;
}
