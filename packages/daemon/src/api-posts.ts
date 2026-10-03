// Posts (the posting schedule) and alerts (product-plan §10).
import { dismissAlert, listAlerts, listPosts, updatePost } from '@snipster/core';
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

export const getAlerts: Handler = (deps) => ok({ alerts: listAlerts(deps.db) });

export const dismiss: Handler = (deps, _body, [id = '']) => {
  dismissAlert(deps.db, Number(id));
  return ok(null, 204);
};
