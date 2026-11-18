// Shorts research (16g): POST /research with { q, window, top }.
import { ResearchQuerySchema } from '@snipster/shared';
import { error, ok, withBody } from './api-http.ts';

export const research = withBody(ResearchQuerySchema, async (deps, query) => {
  try {
    return ok({ shorts: await deps.research(query) });
  } catch (cause) {
    return error(502, cause instanceof Error ? cause.message : String(cause));
  }
});
