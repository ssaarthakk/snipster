// Posts (the posting schedule) and alerts (product-plan §10).
import { dismissAlert, listAlerts, listPosts, newRef, updatePost } from '@snipster/core';
import { error, type Handler, ok } from './api-http.ts';

export const getPosts: Handler = (deps) => ok({ posts: listPosts(deps.db) });

// Only before it was uploaded: after that it's YouTube's (delete it in Studio).
export const cancelPost: Handler = (deps, _body, [id = '']) => {
  const post = listPosts(deps.db).find((p) => p.id === id);
  if (!post) {
    return error(404, 'unknown post');
  }
  if (post.state !== 'scheduled') {
    return error(409, 'only a post that is not uploaded yet can be cancelled');
  }
  return ok(updatePost(deps.db, id, { state: 'cancelled', error: 'cancelled by you' }));
};

// "Retry now" on a failed post, or "Reschedule" on a cancelled one: scheduled again; the poster moves it to the channel's next free
// slot. A video YouTube rejected or deleted is uploaded anew under a new reference, so the old one
// is never taken for it. Uploads that failed may have reached YouTube anyway: one attempt stays
// counted, so the poster first searches for a lost upload by reference.
export const retryPost: Handler = (deps, _body, [id = '']) => {
  const post = listPosts(deps.db).find((p) => p.id === id);
  if (!post) {
    return error(404, 'unknown post');
  }
  if (post.state !== 'failed' && post.state !== 'cancelled') {
    return error(409, 'only a failed or cancelled post can be retried');
  }
  const fresh = post.videoId
    ? { videoId: null, attempts: 0, ref: newRef() }
    : { attempts: Math.min(post.attempts, 1) };
  return ok(updatePost(deps.db, id, { state: 'scheduled', error: null, ...fresh }));
};

export const getWaiting: Handler = async (deps) => ok({ waiting: await deps.waiting() });

export const postWaiting: Handler = async (deps) => ok({ scheduled: await deps.scheduleWaiting() });

export const scheduleClip: Handler = async (deps, _body, [jobId = '', nn = '']) =>
  ok({ slotAt: await deps.scheduleShort(jobId, nn) });

export const getAlerts: Handler = (deps) => ok({ alerts: listAlerts(deps.db) });

export const dismiss: Handler = (deps, _body, [id = '']) => {
  dismissAlert(deps.db, Number(id));
  return ok(null, 204);
};
