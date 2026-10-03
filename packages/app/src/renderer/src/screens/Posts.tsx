import type { Post, PostState } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Loaded } from '../components/ui.tsx';
import { slotTime, useLiveLoad } from '../lib/use-live.ts';
import { errorText, updateSettings, useLoad } from '../lib/use-load.ts';

const STATE: Record<PostState, readonly [label: string, className: string]> = {
  scheduled: ['scheduled', 'bg-neutral-700 text-neutral-100'],
  uploading: ['uploading', 'bg-sky-800 text-sky-100'],
  uploaded: ['uploaded, goes public at its time', 'bg-sky-800 text-sky-100'],
  published: ['published', 'bg-emerald-800 text-emerald-100'],
  manual: ['publish it in YouTube Studio', 'bg-amber-800 text-amber-100'],
  failed: ['failed', 'bg-red-800 text-red-100'],
  cancelled: ['cancelled', 'bg-neutral-800 text-neutral-400'],
};

const UPCOMING: readonly PostState[] = ['scheduled', 'uploading', 'uploaded', 'manual'];

function PostRow({ post, onCancel }: { readonly post: Post; readonly onCancel: () => void }) {
  const [label, className] = STATE[post.state];
  const open = (url: string) => void window.api.openExternal(url);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-800 px-4 py-3">
      <span className="w-28 text-sm">{slotTime(post.slotAt)}</span>
      <span className="w-24 text-neutral-400 text-xs">{post.niche}</span>
      <span className="min-w-0 flex-1 truncate text-sm">{post.title}</span>
      <span className={`rounded px-2 py-0.5 text-xs ${className}`}>{label}</span>
      {post.isShort === false && (
        <span className="text-amber-300 text-xs">not shown as a Short</span>
      )}
      {post.state === 'scheduled' && <Button onClick={onCancel}>Cancel</Button>}
      {post.videoId && (
        <Button onClick={() => open(`https://studio.youtube.com/video/${post.videoId}/edit`)}>
          Open in Studio
        </Button>
      )}
      {post.error && post.state !== 'cancelled' && (
        <p className="w-full text-red-300 text-xs">{post.error}</p>
      )}
    </li>
  );
}

const fetchPosts = () => window.api.posts();
const fetchSettings = () => window.api.settings();

// The kill switch: Shorts are still made, nothing is uploaded.
function PauseToggle() {
  const { load, set } = useLoad(fetchSettings);
  const [error, setError] = useState<string | null>(null);
  const toggle = async (paused: boolean) => {
    try {
      const saved = await updateSettings((current) => ({
        ...current,
        posting: { ...current.posting, paused },
      }));
      set(() => saved);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Loaded load={load}>
      {(settings) => (
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={settings.posting.paused}
              onChange={(e) => void toggle(e.target.checked)}
            />
            Pause posting (Shorts are still made; nothing is uploaded)
          </label>
          <ErrorText message={error} />
        </div>
      )}
    </Loaded>
  );
}

export function Posts() {
  const { load, set } = useLiveLoad(fetchPosts, 'posts');
  const [error, setError] = useState<string | null>(null);
  const cancel = async (id: string) => {
    try {
      const cancelled = await window.api.cancelPost(id);
      set((posts) => posts.map((p) => (p.id === id ? cancelled : p)));
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Loaded load={load}>
      {(posts) => {
        const upcoming = posts.filter((p) => UPCOMING.includes(p.state));
        const past = posts.filter((p) => !UPCOMING.includes(p.state)).reverse();
        const list = (items: Post[]) => (
          <ul className="space-y-2">
            {items.map((post) => (
              <PostRow key={post.id} post={post} onCancel={() => void cancel(post.id)} />
            ))}
          </ul>
        );
        return (
          <div className="space-y-6">
            <PauseToggle />
            <ErrorText message={error} />
            <section className="space-y-2">
              <h3 className="font-medium">Upcoming</h3>
              {upcoming.length ? (
                list(upcoming)
              ) : (
                <p className="text-neutral-400 text-sm">
                  Nothing scheduled. Gate-passed and approved Shorts are scheduled here when a
                  channel is connected.
                </p>
              )}
            </section>
            <section className="space-y-2">
              <h3 className="font-medium">Done</h3>
              {past.length ? list(past) : <p className="text-neutral-400 text-sm">No posts yet.</p>}
            </section>
          </div>
        );
      }}
    </Loaded>
  );
}
