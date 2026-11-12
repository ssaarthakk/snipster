// `pnpm snip focus-streams`: who is streaming the focus game live now (English, most viewers first)
// and isn't a source yet, for you to add in Sources. Dev-only, like the rest of the CLI.
import { join } from 'node:path';
import {
  gameStreams,
  listSources,
  openDb,
  readSettings,
  twitchFollowers,
  twitchGameId,
  twitchLogin,
} from '@snipster/core';
import { print } from './job-console.ts';
import { dataDir } from './paths.ts';
import { twitchAuth } from './source-videos.ts';

const count = (n: number, width: number) => n.toLocaleString('en-US').padStart(width);

export async function focusStreams(): Promise<number> {
  const db = openDb(join(dataDir(), 'snipster.db'));
  const name = readSettings(db).autonomy.focusGame.twitchName;
  if (!name) {
    print('Set a focus game first: Settings › Automation › Focus game.');
    return 1;
  }
  const auth = await twitchAuth({ db, http: fetch });
  if (!auth) {
    print('Add the Twitch app in Channels first.');
    return 1;
  }
  const gameId = await twitchGameId(fetch, auth, name);
  if (!gameId) {
    print(`Twitch has no game named "${name}".`);
    return 1;
  }
  const known = new Set(listSources(db).map((s) => twitchLogin(s.channelUrl ?? '')));
  const streams = (await gameStreams(fetch, auth, gameId)).filter((s) => !known.has(s.login));
  print(`${'login'.padEnd(26)} ${'viewers'.padStart(9)} ${'followers'.padStart(12)}  channel`);
  for (const stream of streams) {
    const followers = await twitchFollowers(fetch, auth, stream.userId);
    const url = `https://www.twitch.tv/${stream.login}`;
    print(`${stream.login.padEnd(26)} ${count(stream.viewers, 9)} ${count(followers, 12)}  ${url}`);
  }
  return 0;
}
