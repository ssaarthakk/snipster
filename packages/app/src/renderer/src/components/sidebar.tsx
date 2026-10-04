// The sidebar: the screens, how many Shorts wait for review and jobs are running, and at the
// bottom whether posting is on, whether the system checks pass, and the alerts bell. Below 1100 px
// wide it shrinks to icons.
import type { ReactNode } from 'react';
import { needsReview } from '../lib/needs-you.ts';
import { type Go, LIBRARY, type Screen, SETUP } from '../lib/screens.ts';
import { fetches, useLiveLoad } from '../lib/use-live.ts';
import { loaded, useLoad } from '../lib/use-load.ts';
import { Icon, type IconName } from './icons.tsx';

const NARROW_HIDE = 'max-[1100px]:hidden';

function NavItem({
  item,
  active,
  hint,
  extra,
  onClick,
}: {
  readonly item: { readonly label: string; readonly icon: IconName };
  readonly active: boolean;
  readonly hint: string;
  readonly extra?: ReactNode;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={hint}
      className={`relative flex h-[30px] w-full items-center gap-2.5 rounded-[7px] px-2 text-[13px] transition-colors max-[1100px]:h-9 max-[1100px]:justify-center ${active ? 'bg-fg/10 font-medium text-fg shadow-[inset_0_0_0_.5px_var(--color-line)]' : 'text-fg2 hover:bg-fg/5 hover:text-fg'}`}
    >
      <Icon
        name={item.icon}
        className={`size-[17px] ${active ? 'text-accent-ink' : 'text-accent-ink/80'}`}
      />
      <span className={NARROW_HIDE}>{item.label}</span>
      {extra}
    </button>
  );
}

const CountPill = ({ count, active }: { readonly count: number; readonly active: boolean }) => (
  <span
    className={`tnum ml-auto inline-flex h-[17px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-semibold text-[11px] max-[1100px]:absolute max-[1100px]:top-0 max-[1100px]:right-0 max-[1100px]:bg-accent max-[1100px]:text-on-accent ${active ? 'bg-fg/14 text-fg' : 'bg-fg/9 text-fg2'}`}
  >
    {count}
  </span>
);

const Running = ({ count }: { readonly count: number }) => (
  <span className="tnum ml-auto inline-flex items-center gap-1.5 text-[11.5px] text-fg3 max-[1100px]:absolute max-[1100px]:top-1.5 max-[1100px]:right-1.5">
    <span className="live-dot size-1.5 rounded-full bg-accent shadow-[0_0_6px_var(--color-accent)]" />
    <span className={NARROW_HIDE}>{count} running</span>
  </span>
);

function useCounts() {
  const clips = loaded(useLiveLoad(fetches.clips, 'clips').load) ?? [];
  const jobs = loaded(useLiveLoad(fetches.jobs, 'jobs').load) ?? [];
  return {
    review: clips.filter(needsReview).length,
    running: jobs.filter((j) => j.status === 'running').length,
  };
}

function Nav({ screen, go }: { readonly screen: Screen; readonly go: Go }) {
  const { review, running } = useCounts();
  const extra = (id: Screen) => {
    if (id === 'review' && review) {
      return <CountPill count={review} active={screen === id} />;
    }
    return id === 'queue' && running ? <Running count={running} /> : undefined;
  };
  return (
    <nav
      aria-label="Main"
      className="flex flex-1 flex-col overflow-y-auto px-2.5 pt-1 max-[1100px]:px-2"
    >
      <div className={`px-2 pt-2 pb-1 font-semibold text-[11px] text-fg3 ${NARROW_HIDE}`}>
        Library
      </div>
      <div className="flex flex-col gap-px">
        {LIBRARY.map((item, i) => (
          <NavItem
            key={item.id}
            item={item}
            active={screen === item.id}
            hint={`${item.label} (${i + 1})`}
            extra={extra(item.id)}
            onClick={() => go(item.id)}
          />
        ))}
      </div>
      <div className={`px-2 pt-5 pb-1 font-semibold text-[11px] text-fg3 ${NARROW_HIDE}`}>
        Setup
      </div>
      <div className="mx-2 my-3 hidden h-px bg-fg/8 max-[1100px]:block" />
      <div className="flex flex-col gap-px pb-3">
        {SETUP.map((item) => (
          <NavItem
            key={item.id}
            item={item}
            active={screen === item.id}
            hint={item.label}
            onClick={() => go(item.id)}
          />
        ))}
      </div>
    </nav>
  );
}

// Posting is switched in Settings only; this shows whether it's on and takes you there.
function PostingStatus({ onClick }: { readonly onClick: () => void }) {
  const paused = loaded(useLiveLoad(fetches.settings, 'settings').load)?.posting.paused;
  if (paused === undefined) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={paused ? 'Posting is paused. Turn it on in Settings.' : 'Posting to YouTube is on.'}
      className="flex h-[34px] w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[12.5px] transition-colors hover:bg-fg/5 max-[1100px]:justify-center max-[1100px]:px-0"
    >
      <span
        className={`size-2 shrink-0 rounded-full ${paused ? 'bg-warn' : 'status-glow bg-ok'}`}
      />
      <span className={`font-medium text-fg ${NARROW_HIDE}`}>
        {paused ? 'Posting paused' : 'Posting on'}
      </span>
      <span className={`ml-auto text-[11.5px] text-fg3 ${NARROW_HIDE}`}>Settings</span>
    </button>
  );
}

function SystemStatus({ onClick }: { readonly onClick: () => void }) {
  const checks = loaded(useLoad(fetches.checks).load) ?? [];
  const failing = checks.filter((c) => !c.ok && c.required).length;
  return (
    <button
      type="button"
      onClick={onClick}
      title="System checks"
      className="inline-flex h-8 flex-1 items-center gap-2 rounded-[7px] px-2.5 text-[12px] text-fg3 transition-colors hover:bg-fg/5 hover:text-fg max-[1100px]:w-8 max-[1100px]:flex-none max-[1100px]:justify-center max-[1100px]:px-0"
    >
      <Icon name={failing ? 'warn' : 'okc'} className={`size-3.5 ${failing ? 'text-warn' : ''}`} />
      <span className={`truncate ${NARROW_HIDE}`}>
        {failing ? `${failing} system ${failing > 1 ? 'issues' : 'issue'}` : 'All systems normal'}
      </span>
    </button>
  );
}

const ICON_BUTTON =
  'relative inline-flex size-7 items-center justify-center rounded-[7px] text-fg2 transition-colors hover:bg-hover hover:text-fg';

function AlertsBell({ onClick }: { readonly onClick: () => void }) {
  const alerts = loaded(useLiveLoad(fetches.alerts, 'alerts').load) ?? [];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Alerts, ${alerts.length} unread`}
      title="Alerts"
      className={ICON_BUTTON}
    >
      <Icon name="bell" />
      {alerts.length > 0 && (
        <span className="absolute top-0.5 right-0.5 size-[7px] rounded-full bg-bad ring-2 ring-sidebar" />
      )}
    </button>
  );
}

type FooterProps = {
  readonly go: Go;
  readonly onAlerts: () => void;
  readonly onShortcuts: () => void;
};

function Footer({ go, onAlerts, onShortcuts }: FooterProps) {
  return (
    <div className="flex flex-col gap-1.5 border-line border-t p-2.5 max-[1100px]:p-2">
      <PostingStatus onClick={() => go('settings', 'posting')} />
      <div className="flex items-center gap-0.5 max-[1100px]:flex-col">
        <SystemStatus onClick={() => go('settings', 'system')} />
        <button
          type="button"
          onClick={onShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className={`${ICON_BUTTON} ${NARROW_HIDE}`}
        >
          <Icon name="keyboard" />
        </button>
        <AlertsBell onClick={onAlerts} />
      </div>
    </div>
  );
}

export function Sidebar({
  screen,
  go,
  onAlerts,
  onShortcuts,
}: FooterProps & { readonly screen: Screen }) {
  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-line border-r bg-sidebar max-[1100px]:w-16">
      <div className="flex h-[52px] shrink-0 items-center gap-2.5 px-4 max-[1100px]:justify-center max-[1100px]:px-0">
        <span className="app-icon inline-flex size-[26px] shrink-0 items-center justify-center rounded-[7px]">
          <svg className="size-4" viewBox="0 0 64 64" aria-hidden="true">
            <path d="M24 8H40Q44 8 44 12V25L20 35V12Q20 8 24 8Z" fill="#fff" />
            <path
              d="M20 41 44 31V52Q44 56 40 56H24Q20 56 20 52Z"
              transform="translate(3 2)"
              fill="#fff"
              opacity=".5"
            />
          </svg>
        </span>
        <span className={`font-semibold text-[13.5px] tracking-[-0.01em] ${NARROW_HIDE}`}>
          Snipster
        </span>
      </div>
      <Nav screen={screen} go={go} />
      <Footer go={go} onAlerts={onAlerts} onShortcuts={onShortcuts} />
    </aside>
  );
}
