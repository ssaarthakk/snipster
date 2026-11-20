import { openDb, saveSource } from '@snipster/core';
import { describe, expect, it } from 'vitest';
import { pickRecorded } from './live.ts';
import type { Found } from './live-watch.ts';

const db = openDb(':memory:');

// A live focus stream of a new source in `niche`, with this audience.
const live = (name: string, niche: string, viewers: number): Found => ({
  source: saveSource(db, {
    name,
    channelUrl: `https://www.twitch.tv/${name}`,
    niche,
    allowed: true,
    post: true,
    cam: null,
  }),
  stream: {
    url: `https://www.twitch.tv/${name}`,
    title: 'GTA 6',
    viewers,
    chat: () => {
      throw new Error('chat is not read here');
    },
  },
});

const names = (found: readonly Found[]) => found.map((f) => f.source.name);

describe('pickRecorded', () => {
  it('does record one stream of each niche before a second of the same niche', () => {
    const ranked = [
      live('speed', 'streamers', 90_000),
      live('kai', 'streamers', 60_000),
      live('pekora', 'vtubers', 8_000),
    ];
    expect(names(pickRecorded(ranked, 2))).toEqual(['speed', 'pekora']);
  });

  it('does fill a niche’s free slot with the biggest of the rest when that niche is not live', () => {
    const ranked = [
      live('speed2', 'streamers', 90_000),
      live('kai2', 'streamers', 60_000),
      live('jynxzi2', 'streamers', 20_000),
    ];
    expect(names(pickRecorded(ranked, 2))).toEqual(['speed2', 'kai2']);
  });
});
