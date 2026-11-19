// Why a finished job left nothing to review: the Queue card says so instead of a silent "Done".
import { GRADES, type Grades, type Merged, type ShortEntry } from '@snipster/shared';

type Graded = Grades['grades'];

// Moments passed the checks but none was graded strong (the quality bar): the counts, and the
// grader's reason for the best of them.
function gradedReason(grades: Graded): string | null {
  const best = grades.find((g) => g.grade === 'maybe') ?? grades[0];
  if (!best || grades.some((g) => g.grade === 'strong')) {
    return null;
  }
  const counts = GRADES.map((grade) => [grades.filter((g) => g.grade === grade).length, grade])
    .filter(([count]) => count)
    .map(([count, grade]) => `${count} ${grade}`)
    .join(', ');
  return `Claude graded no moment strong enough for a Short (${counts}). The best one: ${best.reason}`;
}

function droppedReason(checks: NonNullable<Merged['checks']>): string {
  const drops = [
    [checks.unclear, 'had too many unclear words in the transcript'],
    [checks.length, 'were too short or too long'],
    [checks.context, 'needed context from earlier in the stream'],
  ] as const;
  const why = drops
    .filter(([count]) => count > 0)
    .map(([count, text]) => `${count} ${text}`)
    .join(', ');
  const hint = checks.unclear > checks.found / 2 ? ' Unclear words mostly mean noisy audio.' : '';
  return `Claude found ${checks.found} moments, but none passed the checks: ${why}.${hint}`;
}

export function noShortsReason(
  merged: Merged | null,
  shorts: readonly ShortEntry[],
  grades: Graded = [],
): string | null {
  if (shorts.some((s) => s.error === null)) {
    return null;
  }
  const [first] = shorts;
  if (first) {
    return `All ${shorts.length} Shorts were dropped. The first one: ${first.error}.`;
  }
  const checks = merged?.checks;
  if (!checks || merged.candidates.length) {
    return gradedReason(grades) ?? 'No Shorts were made. The log says why.';
  }
  return checks.found
    ? droppedReason(checks)
    : 'Claude found no moment worth a Short in this stream.';
}
