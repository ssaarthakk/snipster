// Settings › Narrator (16a): the candidate voices, designing them, and picking one (voice.ts).
import { error, type Handler, ok } from './api-http.ts';

export const getVoice: Handler = (deps) => ok(deps.voice.state());

export const designVoices: Handler = (deps) => {
  const refused = deps.voice.design();
  return refused ? error(409, refused) : ok(deps.voice.state(), 202);
};

export const pickVoice: Handler = async (deps, _body, [n = '']) =>
  (await deps.voice.pick(Number(n)))
    ? ok(deps.voice.state())
    : error(404, `no candidate voice ${n}`);
