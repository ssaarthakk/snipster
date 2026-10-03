// The stats pull (product-plan §6 S13, Phase 8): every few hours, each published Short's numbers
// over its first 7 days are read from YouTube Analytics, until they are final. Shorts kept private
// (published by hand in Studio) are not tracked.
import {
  listPostStats,
  listPosts,
  readSecret,
  savePostStats,
  statsWindow,
  videoStats,
  YouTubeError,
} from '@snipster/core';
import { GoogleClientSchema, type Post, type PostStats } from '@snipster/shared';
import { raise, type WebDeps } from './alerts.ts';
import { tokens } from './poster-upload.ts';

const NO_NUMBERS = {
  views: 0,
  engagedViews: 0,
  avgViewPct: 0,
  avgViewS: 0,
  likes: 0,
  subsGained: 0,
};

// Posts whose numbers are due: published, at least 2 days old, and not final yet.
function duePosts(deps: WebDeps) {
  const known = listPostStats(deps.db);
  return listPosts(deps.db).flatMap((post) => {
    if (post.state !== 'published' || !post.videoId || known.get(post.id)?.final) {
      return [];
    }
    const window = statsWindow(post.slotAt, deps.now());
    return window ? [{ post, window, videoId: post.videoId }] : [];
  });
}

// Refusals no retry fixes: the API isn't enabled, or the channel's login may not read it.
const ENABLE_API = 'accessNotConfigured';
const NO_PERMISSION = new Set(['insufficientPermissions', 'forbidden']);

function refused(deps: WebDeps, post: Post, error: unknown): boolean {
  const reason = error instanceof YouTubeError ? error.reason : null;
  if (reason === ENABLE_API) {
    raise(
      deps,
      'stats',
      'Enable the YouTube Analytics API in your Google Cloud project (APIs & Services → Library) so Snipster can read your Shorts’ stats.',
    );
    return true;
  }
  if (reason && NO_PERMISSION.has(reason)) {
    raise(
      deps,
      'stats',
      `Reconnect the ${post.niche} YouTube channel (Channels) so Snipster may read its stats.`,
    );
    return true;
  }
  return false;
}

type Due = ReturnType<typeof duePosts>[number];

// Saves one Short's numbers; false when there is nothing to save yet.
async function pullOne(deps: WebDeps, access: string, { post, window, videoId }: Due) {
  const numbers = await videoStats(deps.http, access, { videoId, ...window });
  // No rows: no views yet. Once the week is final, that is the answer.
  if (!numbers && !window.final) {
    return false;
  }
  const capturedAt = deps.now().toISOString();
  const stats: PostStats = { ...(numbers ?? NO_NUMBERS), final: window.final, capturedAt };
  savePostStats(deps.db, post.id, stats);
  return true;
}

// One Short that fails doesn't stop the others; the first failure is thrown at the end (logged).
export async function statsTick(deps: WebDeps): Promise<void> {
  const client = readSecret(deps.db, 'google', GoogleClientSchema);
  const due = client ? duePosts(deps) : [];
  if (!client || !due.length) {
    return;
  }
  const token = tokens(deps, client);
  const blocked = new Set<string>();
  const failures: unknown[] = [];
  let saved = 0;
  const pull = async (item: Due) => {
    const access = blocked.has(item.post.niche) ? null : await token(item.post.niche);
    saved += access && (await pullOne(deps, access, item)) ? 1 : 0;
  };
  for (const item of due) {
    await pull(item).catch((error: unknown) => {
      if (refused(deps, item.post, error)) {
        blocked.add(item.post.niche);
      } else {
        failures.push(error);
      }
    });
  }
  if (saved) {
    deps.publish({ type: 'changed', what: 'stats' });
  }
  if (failures.length) {
    throw failures[0];
  }
}
