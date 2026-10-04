// Collects the tools the Windows installer ships (Phase 12) into packages/app/build/bin: ffmpeg and
// ffprobe (the gyan.dev build on the PATH), uv (mise's pinned version) and yt-dlp (the repo's
// copy). These are the exact builds the pipeline is tested with on this PC. The folder is
// gitignored; a license notice goes with the binaries.
// Run: node scripts/collect-bin.ts (part of `pnpm build:win`).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'packages', 'app', 'build', 'bin');

const firstLine = (command: string) =>
  spawnSync(command, { shell: true, encoding: 'utf8' }).stdout.split(/\r?\n/)[0]?.trim() ?? '';

function locate(name: string, command: string): string {
  const path = firstLine(command);
  if (!path || !existsSync(path)) {
    throw new Error(`Can't find ${name} (${command} gave "${path}"). Install it first.`);
  }
  return path;
}

const tools = {
  'ffmpeg.exe': locate('ffmpeg', 'where.exe ffmpeg'),
  'ffprobe.exe': locate('ffprobe', 'where.exe ffprobe'),
  'uv.exe': locate('uv', 'mise which uv'),
  'yt-dlp.exe': join(root, 'yt-dlp.exe'),
};

const version = (exe: string, flag: string) => firstLine(`"${exe}" ${flag}`);

const NOTICE = `# Third-party tools shipped with Snipster

Snipster is licensed under the AGPL-3.0. These programs ship alongside it as separate executables,
each under its own license:

| Program | Version | License | Source |
| --- | --- | --- | --- |
| ffmpeg, ffprobe | ${version(tools['ffmpeg.exe'], '-version')} | GPL-3.0 | https://www.gyan.dev/ffmpeg/builds/ and https://ffmpeg.org/download.html |
| uv | ${version(tools['uv.exe'], '--version')} | MIT or Apache-2.0 | https://github.com/astral-sh/uv |
| yt-dlp | ${version(tools['yt-dlp.exe'], '--version')} (updates itself) | Unlicense | https://github.com/yt-dlp/yt-dlp |

The Python worker that first-run setup installs (PyTorch, WhisperX, pyannote, MediaPipe and their
dependencies) is downloaded from PyPI and the PyTorch index under each package's own license.
`;

mkdirSync(out, { recursive: true });
for (const [name, from] of Object.entries(tools)) {
  copyFileSync(from, join(out, name));
  process.stdout.write(
    `${name.padEnd(12)} ${(statSync(from).size / 1e6).toFixed(0)} MB  ${from}\n`,
  );
}
writeFileSync(join(out, 'THIRD-PARTY-LICENSES.md'), NOTICE);
process.stdout.write(`collected into ${out}\n`);
