// The safety check's verdict on a Short: a badge, and the panel with its reasons.
import { autoPosts, type Clip } from '@snipster/shared';
import { Icon } from '../../components/icons.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Button } from '../../components/ui.tsx';

const BADGE = {
  held: ['Hold', 'warn', 'warn'],
  cleared: ['Post', 'ok', 'okc'],
  extra: ['Post later', 'ok', 'okc'],
  none: ['Not judged', 'neutral', 'clock'],
} as const;

// On a video the badge needs a dark backing to read on any frame.
export function VerdictBadge({
  clip,
  onVideo = false,
}: {
  readonly clip: Clip;
  readonly onVideo?: boolean;
}) {
  const [label, tone, icon] = BADGE[clip.gate ?? 'none'];
  const badge = (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
  return onVideo ? (
    <span className="inline-flex rounded-full bg-black/55 backdrop-blur-md">{badge}</span>
  ) : (
    badge
  );
}

// Sends the check's failures back to the editor; the Short is reframed or re-cut and judged again.
// Only while you haven't decided and its source video is still on disk.
function FixButton({ clip }: { readonly clip: Clip }) {
  const run = useRun();
  // A `moment` flag is about the moment picked, not the edit: the editor has nothing to fix.
  if (
    clip.decision !== null ||
    clip.videoDeleted ||
    clip.failures.every((f) => f.kind === 'moment')
  ) {
    return null;
  }
  return (
    <Button
      small
      icon="refresh"
      className="mt-3"
      disabled={clip.healing}
      onClick={() =>
        void run(
          () => window.api.healClip(clip.jobId, clip.nn),
          'Fixing. The Short comes back with a new verdict.',
          'clips',
        )
      }
    >
      {clip.healing ? 'Fixing…' : 'Fix & recheck'}
    </Button>
  );
}

export function VerdictBlock({ clip }: { readonly clip: Clip }) {
  if (clip.gate === 'held') {
    return (
      <div className="rounded-xl border border-warn/25 bg-warn/6 p-4">
        <div className="flex items-center gap-2 font-medium text-warn">
          <Icon name="warn" />
          Held by the safety check
        </div>
        <ul className="mt-2.5 flex flex-col gap-2">
          {clip.failures.map((f) => (
            <li key={`${f.kind}-${f.detail}`} className="flex items-baseline gap-3 text-[13.5px]">
              <span className="flex-1">{f.detail}</span>
              <span className="shrink-0 rounded-md border border-line bg-raised px-2 py-0.5 text-[11.5px] text-fg2">
                {f.kind}
              </span>
            </li>
          ))}
        </ul>
        <FixButton clip={clip} />
      </div>
    );
  }
  if (autoPosts(clip.gate)) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-ok/20 bg-ok/5 p-4 text-[13.5px]">
        <span className="inline-flex items-center gap-2 font-medium text-ok">
          <Icon name="okc" />
          Cleared by the safety check
        </span>
        <span className="text-fg2">
          {clip.gate === 'extra'
            ? 'Past this stream’s posts cap: posts after the others.'
            : 'Nothing flagged.'}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-fg/3 p-4 text-[13.5px]">
      <span className="inline-flex items-center gap-2 font-medium text-fg2">
        <Icon name="clock" />
        Not judged yet
      </span>
      <span className="text-fg3">You can still decide.</span>
    </div>
  );
}
