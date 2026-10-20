// How the alerts drawer shows each kind of alert the daemon raises, and where its button goes.
import type { IconName } from '../components/icons.tsx';
import type { Screen, SectionId } from './screens.ts';

export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';

type Look = {
  readonly tone: Tone;
  readonly icon: IconName;
  readonly action: {
    readonly label: string;
    readonly screen: Screen;
    readonly section?: SectionId;
  } | null;
};

const to = (screen: Screen, label: string, section?: SectionId) => ({
  screen,
  label: `Open ${label}`,
  ...(section ? { section } : {}),
});
const ACCOUNTS = to('settings', 'Accounts', 'accounts');
const POSTS = to('posts', 'Posts');
const QUEUE = to('queue', 'Queue');

const LOOKS: Readonly<Record<string, Look>> = {
  reconnect: { tone: 'warn', icon: 'warn', action: ACCOUNTS },
  connect: { tone: 'warn', icon: 'warn', action: ACCOUNTS },
  connected: { tone: 'ok', icon: 'okc', action: null },
  // Drive's expired login (or an upload that kept failing): reconnect it in Accounts.
  drive: { tone: 'warn', icon: 'warn', action: ACCOUNTS },
  studio: { tone: 'warn', icon: 'external', action: POSTS },
  rejected: { tone: 'bad', icon: 'xc', action: POSTS },
  'upload-failed': { tone: 'bad', icon: 'xc', action: POSTS },
  'upload-limit': { tone: 'warn', icon: 'clock', action: POSTS },
  quota: { tone: 'warn', icon: 'clock', action: POSTS },
  'job-failed': { tone: 'bad', icon: 'xc', action: QUEUE },
  disk: { tone: 'warn', icon: 'drive', action: QUEUE },
  'claude-login': { tone: 'warn', icon: 'warn', action: null },
  discovery: { tone: 'warn', icon: 'warn', action: to('sources', 'Sources') },
  stats: { tone: 'warn', icon: 'chart', action: to('stats', 'Stats') },
  startup: { tone: 'warn', icon: 'warn', action: to('settings', 'Settings', 'app') },
  summary: { tone: 'accent', icon: 'calendar', action: null },
};

const STYLE: Look = { tone: 'accent', icon: 'trend', action: to('stats', 'Stats') };
const UNKNOWN: Look = { tone: 'warn', icon: 'warn', action: null };

export const alertLook = (kind: string): Look =>
  LOOKS[kind] ?? (kind.startsWith('style-') ? STYLE : UNKNOWN);

const UNITS: readonly [number, string][] = [
  [24 * 60, 'day'],
  [60, 'h'],
  [1, 'min'],
];

// "12 min ago", "2 h ago", "5 days ago".
export function ago(iso: string, now: Date): string {
  const minutes = (now.getTime() - new Date(iso).getTime()) / 60_000;
  for (const [size, unit] of UNITS) {
    const count = Math.floor(minutes / size);
    if (count >= 1) {
      return `${count} ${unit === 'day' && count > 1 ? 'days' : unit} ago`;
    }
  }
  return 'Just now';
}
