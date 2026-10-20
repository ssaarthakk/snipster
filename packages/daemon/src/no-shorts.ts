// Why a finished job left nothing to review: the Queue card says so instead of a silent "Done".
import type { Merged, ShortEntry } from '@snipster/shared';

export function noShortsReason(
  merged: Merged | null,
  shorts: readonly ShortEntry[],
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
    return 'No Shorts were made. The log says why.';
  }
  if (!checks.found) {
    return 'Claude found no moment worth a Short in this stream.';
  }
  const drops = [
    [checks.unclear, 'had too many unclear words in the transcript'],
    [checks.length, 'were too short or too long'],
    [checks.context, 'needed context from earlier in the stream'],
  ] as const;
  const why = drops
    .filter(([count]) => count > 0)
    .map(([count, text]) => `${count} ${text}`)
    .join(', ');
  const hint =
    checks.unclear > checks.found / 2
      ? ' Unclear words mostly mean noisy audio or a wrongly detected language.'
      : '';
  return `Claude found ${checks.found} moments, but none passed the checks: ${why}.${hint}`;
}
