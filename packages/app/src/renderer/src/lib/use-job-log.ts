import type { Job } from '@snipster/shared';
import { useCallback, useEffect } from 'react';
import { useLoad } from './use-load.ts';

const MAX_LINES = 500;

// A job's log (its last lines, then each new line live) and its source's length. Loaded again once
// the first download finishes (the whole video, or a link's audio since Phase 9), when the length
// becomes known.
export function useJobLog(job: Job) {
  const fetched = ['fetch', 'fetch-audio'].some((step) => job.stepStates[step]?.status === 'done');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `fetched` reloads it once the download finishes
  const fetchLog = useCallback(() => window.api.jobLog(job.id), [job.id, fetched]);
  const { load, set } = useLoad(fetchLog);
  useEffect(
    () =>
      window.api.onEvent((event) => {
        if (event.type === 'log' && event.jobId === job.id) {
          set((log) => ({ ...log, lines: [...log.lines, event.line].slice(-MAX_LINES) }));
        }
      }),
    [job.id, set],
  );
  return load;
}
