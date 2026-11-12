// The sources table: name, channel, niche, cam box, the Allowed switch, edit and delete.
import type { Source } from '@snipster/shared';
import { Toggle } from '../../components/controls.tsx';
import { Icon, platformIcon } from '../../components/icons.tsx';
import { Avatar } from '../../components/states.tsx';
import { Button } from '../../components/ui.tsx';

const COLUMNS = 'grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_90px_130px_48px_76px]';

// "twitch.tv/caseoh_", "kick.com/xqc" or "@IShowSpeed".
function shortLink(url: string): string {
  const parsed = URL.parse(url);
  if (!parsed) {
    return url;
  }
  const path = parsed.pathname.replace(/\/$/, '');
  const host = parsed.hostname.replace(/^www\./, '');
  return host.includes('youtube') ? path.slice(1) : `${host}${path}`;
}

function CamStatus({ source, onEdit }: { readonly source: Source; readonly onEdit: () => void }) {
  if (source.cam) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] text-fg2">
        <Icon name="check" className="size-3.5 text-ok" />
        {source.cam.avatar ? 'Avatar box set' : 'Cam box set'}
      </span>
    );
  }
  if (source.niche !== 'vtubers') {
    return <span className="text-[13px] text-fg3">Found per scene</span>;
  }
  return (
    <button
      type="button"
      onClick={onEdit}
      className="inline-flex items-center gap-1.5 text-[13px] text-warn hover:underline"
    >
      <Icon name="warn" className="size-3.5" />
      Draw avatar box
    </button>
  );
}

export type RowActions = {
  readonly edit: (source: Source) => void;
  readonly remove: (source: Source) => void;
  readonly allow: (source: Source, allowed: boolean) => void;
};

function SourceRow({ source, actions }: { readonly source: Source; readonly actions: RowActions }) {
  const url = source.channelUrl;
  return (
    <div
      className={`grid ${COLUMNS} items-center gap-4 border-line border-b px-5 py-2.5 last:border-0 hover:bg-fg/2`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={source.name} />
        <span className="truncate font-medium">{source.name}</span>
      </div>
      {url ? (
        <button
          type="button"
          onClick={() => void window.api.openExternal(url)}
          className="inline-flex min-w-0 items-center gap-1.5 text-left text-[13px] text-fg2 hover:text-fg"
        >
          <Icon name={platformIcon(url)} className="size-3.5" />
          <span className="truncate">{shortLink(url)}</span>
        </button>
      ) : (
        <span className="text-[13px] text-fg3">Any link you paste</span>
      )}
      <span className="text-[13px] text-fg2">
        {source.niche === 'vtubers' ? 'VTuber' : 'Streamer'}
      </span>
      <CamStatus source={source} onEdit={() => actions.edit(source)} />
      <Toggle
        on={source.allowed}
        label={`Allow ${source.name}`}
        onChange={(on) => actions.allow(source, on)}
      />
      <div className="flex justify-end gap-0.5">
        <Button
          variant="icon"
          icon="edit"
          aria-label={`Edit ${source.name}`}
          onClick={() => actions.edit(source)}
        />
        <Button
          variant="icon"
          icon="trash"
          className="hover:!text-bad"
          aria-label={`Delete ${source.name}`}
          onClick={() => actions.remove(source)}
        />
      </div>
    </div>
  );
}

export function SourceTable({
  sources,
  actions,
  empty,
}: {
  readonly sources: readonly Source[];
  readonly actions: RowActions;
  readonly empty: string;
}) {
  return (
    <div className="card overflow-hidden">
      <div
        className={`grid ${COLUMNS} gap-4 border-line border-b px-5 py-2.5 text-[12px] text-fg3`}
      >
        <span>Name</span>
        <span>Channel</span>
        <span>Niche</span>
        <span>Cam box</span>
        <span>Allowed</span>
        <span />
      </div>
      {sources.length ? (
        sources.map((s) => <SourceRow key={s.id} source={s} actions={actions} />)
      ) : (
        <div className="px-5 py-10 text-center text-fg2">{empty}</div>
      )}
    </div>
  );
}
