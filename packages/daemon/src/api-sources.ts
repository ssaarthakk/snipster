// Sources: the channels Snipster may clip, each with its niche and cam box (product-plan §12).
import { deleteSource, getSource, saveSource } from '@snipster/core';
import { FrameRequestSchema, SourceInputSchema } from '@snipster/shared';
import { error, type Handler, ok, withBody } from './api-http.ts';

export const createSource = withBody(SourceInputSchema, (deps, input) =>
  ok(saveSource(deps.db, input), 201),
);

export const updateSource = withBody(SourceInputSchema, (deps, input, [id = '']) =>
  getSource(deps.db, id) ? ok(saveSource(deps.db, { ...input, id })) : error(404, 'unknown source'),
);

export const removeSource: Handler = (deps, _body, [id = '']) => {
  deleteSource(deps.db, id);
  return ok(null, 204);
};

// A frame of a video as a data URL, for drawing the cam box on.
export const frame = withBody(FrameRequestSchema, async (deps, request) => {
  const jpeg = await deps.grabFrame(request.url, request.atS);
  return ok({ image: `data:image/jpeg;base64,${jpeg.toString('base64')}` });
});
