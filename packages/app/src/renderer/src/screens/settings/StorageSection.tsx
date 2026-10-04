// Storage: freeing disk space by hand. Source videos are freed by themselves once a job's Shorts are
// decided; this deletes what stays: the videos of Shorts already public on YouTube, and job folders
// from old or deleted runs.
import type { Storage } from '@snipster/shared';
import { useState } from 'react';
import { Confirm } from '../../components/overlay.tsx';
import { useRun } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';
import { formatBytes } from '../../lib/text.ts';
import { loaded, useLoad } from '../../lib/use-load.ts';
import { Row, Section } from './parts.tsx';

type What = 'published' | 'leftovers';

const fetchStorage = () => window.api.storage();

const TEXT: Record<
  What,
  { label: string; hint: (n: number) => string; button: string; confirm: string }
> = {
  published: {
    label: 'Videos of posted Shorts',
    hint: (n) =>
      `${n} ${n === 1 ? 'Short is' : 'Shorts are'} public on YouTube. Their thumbnails and stats stay, so Review and learning still work.`,
    button: 'Delete videos',
    confirm:
      'The video files of Shorts already public on YouTube are deleted from this PC. They stay on YouTube, and their thumbnails and stats stay here.',
  },
  leftovers: {
    label: 'Leftover job folders',
    hint: (n) =>
      `${n} ${n === 1 ? 'folder' : 'folders'} from old or deleted runs that no job uses.`,
    button: 'Delete folders',
    confirm:
      'Folders in the jobs folder that belong to no job are deleted, with everything in them. Current jobs and the eval are not touched.',
  },
};

function SpaceRow({
  what,
  space,
  onFree,
}: {
  readonly what: What;
  readonly space: Storage[What];
  readonly onFree: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const text = TEXT[what];
  return (
    <Row label={text.label} hint={space.count ? text.hint(space.count) : 'Nothing to delete.'}>
      <div className="flex items-center gap-3">
        <span className="tnum text-[13px] text-fg2">{formatBytes(space.bytes)}</span>
        <Button small icon="trash" disabled={!space.count} onClick={() => setAsking(true)}>
          {text.button}
        </Button>
      </div>
      {asking && (
        <Confirm
          title={`${text.button} (${formatBytes(space.bytes)})?`}
          ok={text.button}
          danger
          onConfirm={onFree}
          onClose={() => setAsking(false)}
        >
          {text.confirm}
        </Confirm>
      )}
    </Row>
  );
}

export function StorageSection() {
  const { load, reload } = useLoad(fetchStorage);
  const storage = loaded(load);
  const run = useRun();
  const free = (what: What) =>
    run(
      async () => {
        const freed = await window.api.freeStorage(what);
        await reload();
        return freed;
      },
      (freed) => `Freed ${formatBytes(freed)}`,
      'clips',
    );
  return (
    <Section id="storage" title="Storage">
      <div className="card">
        {storage ? (
          <>
            <SpaceRow
              what="published"
              space={storage.published}
              onFree={() => void free('published')}
            />
            <SpaceRow
              what="leftovers"
              space={storage.leftovers}
              onFree={() => void free('leftovers')}
            />
          </>
        ) : (
          <div className="skel m-5 h-16" />
        )}
      </div>
    </Section>
  );
}
