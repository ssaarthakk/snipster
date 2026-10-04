// Beside the player: who and where, the title, length, moment and stream, the safety check, when it
// would post, and Approve / Reject.
import type { Clip } from '@snipster/shared';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Avatar } from '../../components/states.tsx';
import { Button, Kbd } from '../../components/ui.tsx';
import { clock } from '../../lib/review.ts';
import { VerdictBlock } from './verdict.tsx';

export type PanelActions = {
  readonly approve: () => void;
  readonly reject: () => void;
  readonly undo: () => void;
  readonly open: () => void;
  readonly approveCleared: () => void;
};

const Fact = ({ label, children }: { readonly label: string; readonly children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-fg3">{label}</dt>
    <dd className="tnum mt-0.5 truncate">{children}</dd>
  </div>
);

const BIG = '!h-11 !rounded-[10px] !text-[14px]';
const KEY = '!bg-transparent opacity-75 shadow-[inset_0_0_0_1px_currentColor] !text-current';

function Decide({ actions }: { readonly actions: PanelActions }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3">
      <Button variant="primary" className={BIG} onClick={actions.approve}>
        <Icon name="check" className="size-[18px]" />
        Approve
        <kbd className={`kbd ${KEY}`}>A</kbd>
      </Button>
      <Button className={BIG} onClick={actions.reject}>
        <Icon name="x" className="size-[18px]" />
        Reject
        <kbd className={`kbd ${KEY}`}>R</kbd>
      </Button>
    </div>
  );
}

function Byline({
  clip,
  channel,
  position,
}: {
  readonly clip: Clip;
  readonly channel: string;
  readonly position: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-[13.5px]">
        <Avatar name={clip.sourceName ?? '?'} className="size-6 text-[10px]" />
        <span className="font-medium">{clip.sourceName ?? 'Pasted link'}</span>
        <span className="text-fg3">to</span>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-fg2">
          <Icon name="youtube" className="size-3.5" />
          {channel}
        </span>
      </div>
      <span className="tnum text-[12.5px] text-fg3">{position}</span>
    </div>
  );
}

function MoreActions({
  cleared,
  canUndo,
  actions,
}: {
  readonly cleared: number;
  readonly canUndo: boolean;
  readonly actions: PanelActions;
}) {
  return (
    <div className="mt-3 -ml-2 flex items-center gap-1">
      <Button variant="ghost" small icon="undo" disabled={!canUndo} onClick={actions.undo}>
        Undo <Kbd>U</Kbd>
      </Button>
      <Button variant="ghost" small icon="folder" onClick={actions.open}>
        Open folder <Kbd>O</Kbd>
      </Button>
      {cleared > 0 && (
        <Button
          variant="ghost"
          small
          className="ml-auto !text-accent-ink"
          onClick={actions.approveCleared}
        >
          Approve {cleared} cleared
        </Button>
      )}
    </div>
  );
}

export function ClipPanel({
  clip,
  position,
  channel,
  postsText,
  cleared,
  canUndo,
  actions,
}: {
  readonly clip: Clip;
  readonly position: string;
  readonly channel: string;
  readonly postsText: string;
  readonly cleared: number;
  readonly canUndo: boolean;
  readonly actions: PanelActions;
}) {
  return (
    <div className="min-w-0 max-w-[480px] flex-1 pt-1">
      <Byline clip={clip} channel={channel} position={position} />
      <h2 className="mt-3 font-semibold text-[22px] leading-snug tracking-[-0.01em]">
        {clip.title}
      </h2>
      <dl className="mt-5 grid grid-cols-3 gap-4 text-[13px]">
        <Fact label="Length">{clock(clip.durationS)}</Fact>
        <Fact label="Moment at">{clip.momentAtS === null ? '–' : clock(clip.momentAtS)}</Fact>
        <Fact label="From stream">{clip.streamTitle ?? '–'}</Fact>
      </dl>
      <div className="mt-6">
        <VerdictBlock clip={clip} />
      </div>
      <p className="mt-5 flex items-center gap-2 text-[13.5px] text-fg2">
        <Icon name="calendar" />
        {postsText}
      </p>
      <Decide actions={actions} />
      <MoreActions cleared={cleared} canUndo={canUndo} actions={actions} />
    </div>
  );
}
