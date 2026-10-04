// Settings › App, below the switches: which version this is, where the data lives, and the licenses
// of the tools that ship with it (Phase 12).
import type { AppFile } from '../../../../preload/api.ts';
import { useToast } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';
import { errorText, loaded, useLoad } from '../../lib/use-load.ts';
import { Row } from './parts.tsx';

export function About() {
  const info = loaded(useLoad(window.api.appInfo).load);
  const toast = useToast();
  const open = (what: AppFile) =>
    window.api.openAppFile(what).catch((e: unknown) => toast(errorText(e)));
  if (!info) {
    return null;
  }
  return (
    <>
      <Row
        label="Version"
        hint={info.installed ? 'The installed app.' : 'Running from the repo (development).'}
      >
        <span className="tnum text-[13px] text-fg2">Snipster {info.version}</span>
      </Row>
      <Row
        label="Data folder"
        hint="Jobs, Shorts, the database and settings. Uninstalling keeps it."
      >
        <div className="flex items-center gap-3">
          <span
            className="max-w-[260px] truncate font-mono text-[12px] text-fg2"
            title={info.dataDir}
          >
            {info.dataDir}
          </span>
          <Button small icon="folder" onClick={() => void open('data')}>
            Open
          </Button>
        </div>
      </Row>
      <Row
        label="Licenses"
        hint="Snipster is AGPL-3.0; ffmpeg, uv and yt-dlp ship under their own licenses."
      >
        <Button small icon="external" onClick={() => void open('licenses')}>
          View
        </Button>
      </Row>
    </>
  );
}
