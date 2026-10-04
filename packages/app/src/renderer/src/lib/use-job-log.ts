import type { Job } from '@snipster/shared';
import { useCallback, useEffect } from 'react';
import { useLoad } from './use-load.ts';

const MAX_LINES = 500;

// A job's log (its last lines, then each new line live), its source's length and its title. Loaded
// again once the first download finishes (the whole video, or a link's audio since Phase 9), when
// the length becomes known, and once the metadata step has the title.
const KNOWN_AFTER = ['fetch', 'fetch-audio', 'metadata'];

export function useJobLog(job: Job) {
  const known = KNOWN_AFTER.filter((step) => job.stepStates[step]?.status === 'done').length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `known` reloads it as the length and title arrive
  const fetchLog = useCallback(() => window.api.jobLog(job.id), [job.id, known]);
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
