// Keyboard shortcuts: when a key is the screen's to handle, and what the review keys do.

type KeyPress = {
  readonly key: string;
  readonly target: unknown;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
};

const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export const dialogOpen = () => document.querySelector('[role="dialog"]') !== null;

// Whether the event happened in a text field.
export function inField(target: unknown): boolean {
  const t = target as { tagName?: string; isContentEditable?: boolean } | null;
  return t?.isContentEditable === true || FIELDS.has(t?.tagName ?? '');
}

// True when the key belongs to a text field, a dialog or a Ctrl/Alt/Cmd shortcut, not the screen.
export function typing(event: KeyPress, inDialog = dialogOpen()): boolean {
  return inDialog || event.ctrlKey || event.metaKey || event.altKey || inField(event.target);
}

export type ReviewAction =
  | 'approve'
  | 'reject'
  | 'undo'
  | 'open'
  | 'next'
  | 'previous'
  | 'up'
  | 'down'
  | 'enter';

const REVIEW_KEYS: Readonly<Record<string, ReviewAction>> = {
  a: 'approve',
  r: 'reject',
  u: 'undo',
  o: 'open',
  arrowright: 'next',
  j: 'next',
  arrowleft: 'previous',
  k: 'previous',
  arrowdown: 'down',
  arrowup: 'up',
  enter: 'enter',
};

export const reviewAction = (key: string): ReviewAction | null =>
  REVIEW_KEYS[key.toLowerCase()] ?? null;
