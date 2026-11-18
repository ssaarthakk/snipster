import type { IconName } from '../components/icons.tsx';

export type Screen =
  | 'home'
  | 'review'
  | 'queue'
  | 'posts'
  | 'stats'
  | 'research'
  | 'sources'
  | 'settings';

type Nav = readonly { readonly id: Screen; readonly label: string; readonly icon: IconName }[];

// The sidebar: what you use every day, then setup. Keys 1–5 switch between the first group.
export const LIBRARY: Nav = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'review', label: 'Review', icon: 'review' },
  { id: 'queue', label: 'Queue', icon: 'queue' },
  { id: 'posts', label: 'Posts', icon: 'calendar' },
  { id: 'stats', label: 'Stats', icon: 'chart' },
];

export const SETUP: Nav = [
  { id: 'research', label: 'Research', icon: 'search' },
  { id: 'sources', label: 'Sources', icon: 'users' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

// Settings' sections, in page order; other screens can open Settings at one of them.
export const SECTIONS = [
  ['posting', 'Posting'],
  ['automation', 'Automation'],
  ['models', 'Claude models'],
  ['output', 'Output'],
  ['narrator', 'Narrator'],
  ['accounts', 'Accounts'],
  ['system', 'System checks'],
  ['storage', 'Storage'],
  ['app', 'App'],
] as const;

export type SectionId = (typeof SECTIONS)[number][0];

export type Go = (to: Screen, section?: SectionId) => void;
