// When a job of a source without a cam box finishes, the box the framing director found in its
// cleared Shorts is saved, so the source's next jobs start framed (core learnedCam). A box you drew
// is never replaced.
import { getSource, learnedCam, saveSource } from '@snipster/core';
import type { Job } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { jobDirOf } from './paths.ts';

export async function learnCam(notify: Notify, job: Job): Promise<void> {
  const source = job.sourceId ? getSource(notify.db, job.sourceId) : null;
  if (job.status !== 'done' || !source || source.cam) {
    return;
  }
  const cam = await learnedCam(jobDirOf(job.url));
  if (!cam) {
    return;
  }
  saveSource(notify.db, { ...source, cam });
  raise(
    notify,
    `cam-${source.id}`,
    `Learned where ${source.name}'s avatar is from its Shorts. Check the cam box in Sources.`,
  );
}
