// Review's decisions: approve or reject one Short or many, undo the last, and count this session's.
import type { Clip, Decision } from '@snipster/shared';
import { useRef, useState } from 'react';
import { useToast } from '../../components/toast.tsx';
import { announce, fetches, useLiveLoad } from '../../lib/use-live.ts';
import { errorText } from '../../lib/use-load.ts';

// One Short's new decision; `clip` holds the one before it (what Undo puts back).
type Change = { readonly clip: Clip; readonly to: Decision | null };

const same = (a: Clip, b: Clip) => a.jobId === b.jobId && a.nn === b.nn;

const DONE: Record<Decision, string> = { approved: 'Approved', rejected: 'Rejected' };

type Session = { readonly approved: number; readonly rejected: number };

const counted = (session: Session, changes: readonly Change[], by: 1 | -1): Session => {
  const next = { ...session };
  for (const c of changes) {
    if (c.to) {
      next[c.to] += by;
    }
  }
  return next;
};

type Clips = ReturnType<typeof useLiveLoad<Clip[]>>;

// Sends decisions to the daemon, then updates the list and tells the other screens.
function useApply(set: Clips['set']) {
  return async (changes: readonly Change[]) => {
    await Promise.all(changes.map((c) => window.api.decide(c.clip.jobId, c.clip.nn, c.to)));
    set((clips) =>
      clips.map((clip) => {
        const change = changes.find((c) => same(c.clip, clip));
        return change ? { ...clip, decision: change.to } : clip;
      }),
    );
    announce('clips');
    // Clearing or rejecting takes back a post that wasn't uploaded yet (the daemon's decide).
    announce('posts');
  };
}

export function useReview() {
  const { load, set, reload } = useLiveLoad(fetches.clips, 'clips');
  // Each entry is one action (one Short, or all cleared ones). A ref: a toast's Undo runs later.
  const history = useRef<(readonly Change[])[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [session, setSession] = useState<Session>({ approved: 0, rejected: 0 });
  const toast = useToast();
  const apply = useApply(set);
  // Takes back one action: the toast's own (its Undo), or the latest (U, the Undo button). The
  // history changes only once the daemon took it back, so a failed Undo can be tried again.
  const undo = async (entry = history.current.at(-1)) => {
    if (!entry || !history.current.includes(entry)) {
      return;
    }
    try {
      await apply(entry.map((c) => ({ clip: c.clip, to: c.clip.decision })));
      history.current = history.current.filter((e) => e !== entry);
      setCanUndo(history.current.length > 0);
      setSession((s) => counted(s, entry, -1));
    } catch (e) {
      toast(errorText(e));
    }
  };
  const decide = async (clips: readonly Clip[], to: Decision, message?: string) => {
    const changes = clips.map((clip) => ({ clip, to }));
    try {
      await apply(changes);
      history.current.push(changes);
      setCanUndo(true);
      setSession((s) => counted(s, changes, 1));
      toast(message ?? DONE[to], () => void undo(changes));
    } catch (e) {
      toast(errorText(e));
    }
  };
  const restore = (clip: Clip) =>
    apply([{ clip, to: null }]).then(
      () => toast('Moved back to To review'),
      (e: unknown) => toast(errorText(e)),
    );
  return { load, reload, decide, undo, restore, canUndo, session };
}
