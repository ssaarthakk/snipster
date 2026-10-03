import type { Clip, Decision } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Loaded } from '../components/ui.tsx';
import { slotTime } from '../lib/use-live.ts';
import { errorText, useLoad } from '../lib/use-load.ts';

// A finished Short's video or thumbnail, served by the app's snipster-media:// protocol.
const shortMedia = (folder: string, nn: string, kind: 'mp4' | 'jpg') =>
  `snipster-media://jobs/${folder}/shorts/${nn}.${kind}`;

type Tab = 'review' | 'approved' | 'rejected';

const TABS: readonly [Tab, string][] = [
  ['review', 'To review'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
];

const inTab = (clip: Clip, tab: Tab) =>
  tab === 'review' ? clip.decision === null : clip.decision === tab;

function Verdict({ clip }: { readonly clip: Clip }) {
  if (!clip.verdict) {
    return <span className="text-neutral-500 text-xs">not judged</span>;
  }
  const held = clip.verdict === 'hold';
  return (
    <span
      className={`rounded px-2 py-0.5 text-xs ${held ? 'bg-amber-800 text-amber-100' : 'bg-emerald-800 text-emerald-100'}`}
    >
      {held ? 'gate: hold' : 'gate: post'}
    </span>
  );
}

// Where its post is (Phase 7), or null before it was scheduled.
function postNote(post: Clip['post']): string | null {
  if (!post) {
    return null;
  }
  const at = slotTime(post.slotAt);
  const notes: Record<NonNullable<Clip['post']>['state'], string> = {
    scheduled: `scheduled for ${at}`,
    uploading: `uploading, public ${at}`,
    uploaded: `uploaded, public ${at}`,
    published: `published ${at}`,
    manual: 'uploaded private: publish it in YouTube Studio',
    failed: 'posting failed (see Posts)',
    cancelled: 'post cancelled',
  };
  return notes[post.state];
}

function ClipCard({
  clip,
  onDecide,
}: {
  readonly clip: Clip;
  readonly onDecide: (decision: Decision | null) => void;
}) {
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-neutral-800">
      {/* biome-ignore lint/a11y/useMediaCaption: every Short has its captions burned into the picture */}
      <video
        className="aspect-[9/16] w-full bg-black"
        controls
        preload="metadata"
        poster={shortMedia(clip.folder, clip.nn, 'jpg')}
        src={shortMedia(clip.folder, clip.nn, 'mp4')}
      />
      <div className="space-y-2 p-3">
        <p className="font-medium text-sm">{clip.title}</p>
        <p className="text-neutral-400 text-xs">
          {clip.sourceName ?? 'no source'} · {Math.round(clip.durationS)} s · #{clip.nn}
        </p>
        <Verdict clip={clip} />
        {clip.post && <p className="text-sky-300 text-xs">{postNote(clip.post)}</p>}
        {clip.failures.map((f) => (
          <p key={`${f.kind}${f.detail}`} className="text-amber-200 text-xs">
            {f.kind}: {f.detail}
          </p>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          {clip.decision !== 'approved' && (
            <Button tone="good" onClick={() => onDecide('approved')}>
              Approve
            </Button>
          )}
          {clip.decision !== 'rejected' && (
            <Button tone="bad" onClick={() => onDecide('rejected')}>
              Reject
            </Button>
          )}
          {clip.decision !== null && <Button onClick={() => onDecide(null)}>Undo</Button>}
          <Button onClick={() => void window.api.openFolder(clip.folder)}>Open folder</Button>
        </div>
      </div>
    </article>
  );
}

const fetchClips = () => window.api.clips();

export function Clips() {
  const { load, set } = useLoad(fetchClips);
  const [tab, setTab] = useState<Tab>('review');
  const [error, setError] = useState<string | null>(null);
  const decide = async (clip: Clip, decision: Decision | null) => {
    try {
      await window.api.decide(clip.jobId, clip.nn, decision);
      const same = (c: Clip) => c.jobId === clip.jobId && c.nn === clip.nn;
      set((clips) => clips.map((c) => (same(c) ? { ...c, decision } : c)));
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Loaded load={load}>
      {(clips) => (
        <div className="space-y-4">
          <nav className="flex gap-2">
            {TABS.map(([key, label]) => (
              <Button
                key={key}
                tone={tab === key ? 'primary' : 'plain'}
                onClick={() => setTab(key)}
              >
                {label} ({clips.filter((c) => inTab(c, key)).length})
              </Button>
            ))}
          </nav>
          <ErrorText message={error} />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
            {clips
              .filter((c) => inTab(c, tab))
              .map((clip) => (
                <ClipCard
                  key={`${clip.jobId}/${clip.nn}`}
                  clip={clip}
                  onDecide={(d) => void decide(clip, d)}
                />
              ))}
          </div>
        </div>
      )}
    </Loaded>
  );
}
