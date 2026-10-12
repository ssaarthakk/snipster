// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// Which Shorts to upload to Drive now. Pure: Shorts you approved from an allowed source with
// posting off, not uploaded yet, that haven't failed MAX_DRIVE_TRIES times.
import type { DriveUpload } from '../db/drive.ts';
import type { Candidate } from '../posting/plan.ts';

export const MAX_DRIVE_TRIES = 5;

type Short = Pick<Candidate, 'jobId' | 'nn' | 'allowed' | 'post' | 'decision'>;

export function dueUploads<T extends Short>(
  shorts: readonly T[],
  uploads: ReadonlyMap<string, DriveUpload>,
): T[] {
  return shorts.filter((short) => {
    const upload = uploads.get(`${short.jobId}/${short.nn}`);
    return (
      short.allowed &&
      !short.post &&
      short.decision === 'approved' &&
      !upload?.link &&
      (upload?.attempts ?? 0) < MAX_DRIVE_TRIES
    );
  });
}
