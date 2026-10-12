import { describe, expect, it } from 'vitest';
import { insertJob } from './jobs.ts';
import { openDb } from './open.ts';
import {
  deleteSource,
  getSource,
  listSources,
  saveSource,
  setSourceExternalId,
  sourceExternalId,
} from './sources.ts';

const caseoh = {
  name: 'CaseOh',
  channelUrl: 'https://www.twitch.tv/caseoh_',
  niche: 'streamers',
  allowed: true,
  post: true,
  cam: { x: 0, y: 0.14, w: 0.2, h: 0.25 },
};

describe('sources', () => {
  it('saves a new source with an id and lists it by name', () => {
    const db = openDb(':memory:');
    saveSource(db, { ...caseoh, name: 'Zelda VTuber', niche: 'vtubers', cam: null });
    const saved = saveSource(db, caseoh);
    expect(saved).toMatchObject(caseoh);
    expect(listSources(db).map((s) => s.name)).toEqual(['CaseOh', 'Zelda VTuber']);
  });

  it('keeps a VTuber avatar box as an avatar box', () => {
    const db = openDb(':memory:');
    const cam = { x: 0.78, y: 0.56, w: 0.22, h: 0.44, avatar: true };
    const { id } = saveSource(db, { ...caseoh, cam });
    expect(getSource(db, id)?.cam).toEqual(cam);
  });

  it('updates an existing source in place', () => {
    const db = openDb(':memory:');
    const { id } = saveSource(db, caseoh);
    saveSource(db, { ...caseoh, id, allowed: false, cam: null });
    expect(listSources(db)).toEqual([{ ...caseoh, id, allowed: false, cam: null }]);
  });

  it('returns null for a source that does not exist', () => {
    expect(getSource(openDb(':memory:'), 'missing')).toBeNull();
  });

  it('deletes a source and keeps its jobs without it', () => {
    const db = openDb(':memory:');
    const { id } = saveSource(db, caseoh);
    insertJob(db, { id: 'j1', url: 'v', sourceId: id });
    deleteSource(db, id);
    expect(listSources(db)).toEqual([]);
    expect(db.prepare('SELECT source_id FROM jobs').get()).toEqual({ source_id: null });
  });

  it('keeps the resolved channel id across edits, and forgets it when the link changes', () => {
    const db = openDb(':memory:');
    const { id } = saveSource(db, caseoh);
    setSourceExternalId(db, id, 'UCcaseoh');
    saveSource(db, { ...caseoh, id, name: 'CaseOh (edited)' });
    expect(sourceExternalId(db, id)).toBe('UCcaseoh');
    saveSource(db, { ...caseoh, id, channelUrl: 'https://www.twitch.tv/someone_else' });
    expect(sourceExternalId(db, id)).toBeNull();
  });

  it('saves an "Other" source with no channel link (for links you paste yourself)', () => {
    const db = openDb(':memory:');
    const other = { ...caseoh, name: 'Other (streamers)', channelUrl: null, cam: null };
    const { id } = saveSource(db, other);
    expect(getSource(db, id)).toEqual({ ...other, id });
  });

  it('keeps a source with posting off (marketing samples)', () => {
    const db = openDb(':memory:');
    const { id } = saveSource(db, { ...caseoh, post: false });
    expect(getSource(db, id)?.post).toBe(false);
  });

  it('turns posting on for sources saved before the switch existed', () => {
    const db = openDb(':memory:');
    db.prepare(
      `INSERT INTO sources (id, name, channel_url, niche, allowed) VALUES ('old', 'Old', '', 'streamers', 1)`,
    ).run();
    expect(getSource(db, 'old')?.post).toBe(true);
  });
});
