// Re-renders asked for on the Review screen, run in the background. The app shows "Fixing…" meanwhile
// and reloads the Shorts when it is done:
// - "Fix & recheck" on a Short the safety check held: its failures go back to the editor, and the
//   new edit is rendered and judged again (core healHeld);
// - a hook pick (16c) or a trim (16f): the Short is rendered again from the edited intent.
import { getSource, healHeld, readSettings, refixShort, type WorkerContext } from '@snipster/core';
import type { CamBox, EdlIntent, Job, Settings } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { jobDirOf } from './paths.ts';

// `ctx`: the daemon's tools (ffmpeg, the worker, Claude), with no job log to write to.
export function createHealer(notify: Notify, ctx: WorkerContext) {
  const running = new Set<string>();
  const changed = () => notify.publish({ type: 'changed', what: 'clips' });
  const inBackground = (
    job: Job,
    nn: string,
    work: (jobDir: string, settings: Settings, cam: CamBox | null) => Promise<unknown>,
  ) => {
    const key = `${job.id}/${nn}`;
    if (running.has(key)) {
      return;
    }
    running.add(key);
    changed();
    const settings = readSettings(notify.db);
    const source = job.sourceId ? getSource(notify.db, job.sourceId) : null;
    work(jobDirOf(job.url), settings, source?.cam ?? null)
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        raise(notify, `heal-${key}`, `Couldn't fix Short ${nn}: ${message}`);
      })
      .finally(() => {
        running.delete(key);
        changed();
      });
  };
  const heal = (job: Job, nn: string) =>
    inBackground(job, nn, (jobDir, settings, cam) =>
      healHeld(ctx, jobDir, nn, {
        llm: settings.models.judge,
        maxPosts: settings.postsPerVideo,
        heal: { cam, llm: settings.models.review },
      }),
    );
  const refix = (job: Job, nn: string, intent: EdlIntent) =>
    inBackground(job, nn, (jobDir, settings, cam) =>
      refixShort(ctx, jobDir, { nn, intent }, { cam, llm: settings.models.review }),
    );
  return { heal, refix, healing: (jobId: string, nn: string) => running.has(`${jobId}/${nn}`) };
}
