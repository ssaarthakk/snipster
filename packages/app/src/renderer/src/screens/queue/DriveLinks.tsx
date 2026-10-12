// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// A finished job's Shorts uploaded to Drive, as "Short 1 – link [Copy]" lines to paste in an email.
import type { Clip } from '@snipster/shared';
import { useRun } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';

export function DriveLinks({ clips }: { readonly clips: readonly Clip[] }) {
  const run = useRun();
  const links = [...clips]
    .sort((a, b) => a.nn.localeCompare(b.nn))
    .flatMap((c) => c.driveLink ?? []);
  if (!links.length) {
    return null;
  }
  const copy = (link: string) => run(() => navigator.clipboard.writeText(link), 'Link copied');
  return (
    <div className="border-line border-b bg-bg/60 px-5 py-2 last:border-0">
      {links.map((link, i) => (
        <div key={link} className="flex items-center gap-3 py-1 text-[13px]">
          <span className="shrink-0 font-medium">Short {i + 1}</span>
          <span className="min-w-0 flex-1 truncate text-fg2">{link}</span>
          <Button variant="ghost" small onClick={() => void copy(link)}>
            Copy
          </Button>
        </div>
      ))}
    </div>
  );
}
