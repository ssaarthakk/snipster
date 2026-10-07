// One post: when, where, what, how far it got, and what you can do with it.
import type { Post, PostState } from '@snipster/shared';
import { Icon, type IconName } from '../../components/icons.tsx';
import { Badge, Button } from '../../components/ui.tsx';
import type { Tone } from '../../lib/alerts.ts';
import { timeOf } from '../../lib/dates.ts';

const STATE: Record<PostState, readonly [string, Tone, IconName]> = {
  scheduled: ['Scheduled', 'neutral', 'clock'],
  uploading: ['Uploading', 'accent', 'refresh'],
  uploaded: ['Uploaded, goes public at', 'accent', 'check'],
  published: ['Published', 'ok', 'okc'],
  manual: ['Publish it in YouTube Studio', 'warn', 'warn'],
  failed: ['Failed', 'bad', 'xc'],
  cancelled: ['Cancelled', 'neutral', 'x'],
};

const studio = (post: Post) =>
  void window.api.openExternal(`https://studio.youtube.com/video/${post.videoId ?? ''}/edit`);

export type PostActions = { readonly cancel: () => void; readonly retry: () => void };

function Actions({ post, actions }: { readonly post: Post; readonly actions: PostActions }) {
  return (
    <div className="flex min-w-[150px] items-center justify-end gap-1">
      {post.state === 'manual' ? (
        <Button variant="primary" small icon="external" onClick={() => studio(post)}>
          Open in Studio
        </Button>
      ) : (
        post.videoId && (
          <Button
            variant="icon"
            icon="external"
            aria-label="Open in YouTube Studio"
            title="Open in YouTube Studio"
            onClick={() => studio(post)}
          />
        )
      )}
      {post.state === 'failed' && (
        <Button small onClick={actions.retry}>
          Retry now
        </Button>
      )}
      {post.state === 'cancelled' && (
        <Button small onClick={actions.retry}>
          Reschedule
        </Button>
      )}
      {post.state === 'scheduled' && (
        <Button variant="ghost" small onClick={actions.cancel}>
          Cancel
        </Button>
      )}
    </div>
  );
}

export function PostRow({
  post,
  channel,
  actions,
}: {
  readonly post: Post;
  readonly channel: string;
  readonly actions: PostActions;
}) {
  const [label, tone, icon] = STATE[post.state];
  const cancelled = post.state === 'cancelled';
  return (
    <div className="grid grid-cols-[56px_132px_minmax(0,1fr)_auto_auto] items-center gap-4 border-line border-b px-5 py-3 last:border-0 hover:bg-fg/2">
      <span className={`tnum font-medium ${cancelled ? 'text-fg3 line-through' : ''}`}>
        {timeOf(post.slotAt)}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-fg2">
        <Icon name="youtube" className="size-3.5" />
        <span className="truncate">{channel}</span>
      </span>
      <div className="min-w-0">
        <div className={`truncate ${cancelled ? 'text-fg3' : ''}`}>{post.title}</div>
        {post.error && !cancelled && (
          <div className="truncate text-[12.5px] text-bad">{post.error}</div>
        )}
        {post.isShort === false && (
          <div className="text-[12.5px] text-warn">YouTube doesn't show it as a Short</div>
        )}
      </div>
      <Badge tone={tone} icon={icon}>
        {post.state === 'uploaded' ? `${label} ${timeOf(post.slotAt)}` : label}
      </Badge>
      <Actions post={post} actions={actions} />
    </div>
  );
}
