// System checks: the tools Snipster needs (Claude Code, ffmpeg, yt-dlp, the worker, the GPU, the
// YouTube channels), as checked by the daemon.
import type { CheckResult } from '@snipster/shared';
import { Icon } from '../../components/icons.tsx';
import { Button } from '../../components/ui.tsx';
import { fetches } from '../../lib/use-live.ts';
import { loaded, useLoad } from '../../lib/use-load.ts';
import { Section } from './parts.tsx';

function CheckRow({ check }: { readonly check: CheckResult }) {
  const tone = check.ok ? 'text-ok' : check.required ? 'text-bad' : 'text-warn';
  return (
    <div className="flex items-center gap-4 border-line border-b px-5 py-3.5 last:border-0">
      <span className={tone}>
        <Icon name={check.ok ? 'okc' : check.required ? 'xc' : 'warn'} className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{check.name}</div>
        <div className={`truncate text-[13px] ${check.ok ? 'text-fg2' : tone}`}>{check.detail}</div>
      </div>
      <span className="w-[64px] text-[12px] text-fg3">
        {check.required ? 'Required' : 'Optional'}
      </span>
    </div>
  );
}

export function SystemSection() {
  const { load, reload } = useLoad(fetches.checks);
  const checks = loaded(load);
  return (
    <Section id="system" title="System checks">
      <div className="card overflow-hidden">
        {checks ? (
          checks.map((c) => <CheckRow key={c.name} check={c} />)
        ) : (
          <div className="skel m-5 h-24" />
        )}
        <div className="flex items-center justify-end bg-fg/2 px-5 py-3">
          <Button variant="ghost" small icon="refresh" onClick={() => void reload()}>
            Run checks again
          </Button>
        </div>
      </div>
    </Section>
  );
}
