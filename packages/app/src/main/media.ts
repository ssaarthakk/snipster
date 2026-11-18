// The app's snipster-media:// protocol serves finished Shorts to the renderer (product-plan §12).
// Only a job's Short videos and thumbnails, and the candidate narrator voices (16a), are reachable:
// webSecurity stays on, and nothing else in the data folder (the database, daemon.json, sources)
// can be read through it.
import { join } from 'node:path';

// <job folder: 12 hex>/shorts/<nn>.mp4|jpg (job folders are jobIdFor hashes).
const SHORT_FILE = /^\/([0-9a-f]{12})\/shorts\/(\d{2})\.(mp4|jpg)$/;
const FOLDER = /^[0-9a-f]{12}$/;
// voice/candidates/<n>.flac in the data folder.
const VOICE_FILE = /^\/candidates\/([1-4])\.flac$/;

function mediaUrl(url: string, host: string): URL | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'snipster-media:' && parsed.host === host ? parsed : null;
  } catch {
    return null;
  }
}

export function mediaFile(jobsDir: string, url: string): string | null {
  const parsed = mediaUrl(url, 'jobs');
  const match = parsed ? SHORT_FILE.exec(parsed.pathname) : null;
  return match ? join(jobsDir, match[1] ?? '', 'shorts', `${match[2]}.${match[3]}`) : null;
}

export function voiceFile(dataDir: string, url: string): string | null {
  const parsed = mediaUrl(url, 'voice');
  const match = parsed ? VOICE_FILE.exec(parsed.pathname) : null;
  return match ? join(dataDir, 'voice', 'candidates', `${match[1]}.flac`) : null;
}

export const shortsFolder = (jobsDir: string, folder: string): string | null =>
  FOLDER.test(folder) ? join(jobsDir, folder, 'shorts') : null;

// A "Range: bytes=start-end" request, so the video player can seek; null when it can't be served.
export function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header.trim());
  if (!match) {
    return null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}
