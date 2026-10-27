// "Fix & recheck" on a Short the safety check held (Review screen): its failures go back to the
// editor, the new edit is rendered and judged again (core healHeld), in the background. The app
// shows "Fixing…" meanwhile and reloads the Shorts when it is done.
import { getSource, healHeld, readSettings, type WorkerContext } from '@snipster/core';
import type { Job } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { jobDirOf } from './paths.ts';

// `ctx`: the daemon's tools (ffmpeg, the worker, Claude), with no job log to write to.
export function createHealer(notify: Notify, ctx: WorkerContext) {
  const running = new Set<string>();
  const changed = () => notify.publish({ type: 'changed', what: 'clips' });
  const heal = (job: Job, nn: string) => {
    const key = `${job.id}/${nn}`;
    if (running.has(key)) {
      return;
    }
    running.add(key);
    changed();
    const settings = readSettings(notify.db);
    const source = job.sourceId ? getSource(notify.db, job.sourceId) : null;
    healHeld(ctx, jobDirOf(job.url), nn, {
      llm: settings.models.judge,
      maxPosts: settings.postsPerVideo,
      heal: { cam: source?.cam ?? null, llm: settings.models.review },
    })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        raise(notify, `heal-${key}`, `Couldn't fix Short ${nn}: ${message}`);
      })
      .finally(() => {
        running.delete(key);
        changed();
      });
  };
  return { heal, healing: (jobId: string, nn: string) => running.has(`${jobId}/${nn}`) };
}
