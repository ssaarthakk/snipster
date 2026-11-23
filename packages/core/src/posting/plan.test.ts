import { describe, expect, it } from 'vitest';
import { type Candidate, type Existing, planPosts, waitingShorts } from './plan.ts';

// 2026-10-03 09:00 in UTC; slots are UTC times here so the expected instants are easy to read.
const NOW = new Date('2026-10-03T09:00:00Z');
const base = { slots: ['12:00', '19:00'], channels: new Set(['streamers']), now: NOW, tz: 'UTC' };

let n = 0;
const short = (overrides: Partial<Candidate> = {}): Candidate => {
  n += 1;
  return {
    jobId: 'j1',
    nn: String(n).padStart(2, '0'),
    niche: 'streamers',
    sourceId: 's1',
    post: true,
    gate: 'cleared',
    decision: null,
    streamAt: '2026-10-02T00:00:00Z',
    spans: [{ start: n * 100, end: n * 100 + 30 }],
    title: `Short ${n}`,
    format: 'single',
    ...overrides,
  };
};

const plan = (candidates: Candidate[], existing: Existing[] = [], extra = {}) =>
  planPosts({ ...base, candidates, existing, ...extra });

describe('planPosts', () => {
  it('fills the free slots of today and tomorrow in order', () => {
    const shorts = [short(), short(), short(), short(), short()];
    expect(plan(shorts).map((p) => [p.nn, p.slotAt])).toEqual([
      [shorts[0]?.nn, '2026-10-03T12:00:00.000Z'],
      [shorts[1]?.nn, '2026-10-03T19:00:00.000Z'],
      [shorts[2]?.nn, '2026-10-04T12:00:00.000Z'],
      [shorts[3]?.nn, '2026-10-04T19:00:00.000Z'],
    ]);
  });

  it('plans further ahead when asked to (everything at once)', () => {
    const shorts = [short(), short(), short(), short(), short()];
    expect(plan(shorts, [], { days: 3 }).map((p) => p.slotAt)).toEqual([
      '2026-10-03T12:00:00.000Z',
      '2026-10-03T19:00:00.000Z',
      '2026-10-04T12:00:00.000Z',
      '2026-10-04T19:00:00.000Z',
      '2026-10-05T12:00:00.000Z',
    ]);
  });

  it('skips a slot that has passed or is too close to upload in time', () => {
    const later = { now: new Date('2026-10-03T11:55:00Z') };
    expect(plan([short()], [], later)[0]?.slotAt).toBe('2026-10-03T19:00:00.000Z');
  });

  it('posts the freshest stream first', () => {
    const old = short({ jobId: 'old', streamAt: '2026-09-30T00:00:00Z' });
    const fresh = short({ jobId: 'fresh', streamAt: '2026-10-02T00:00:00Z' });
    expect(plan([old, fresh]).map((p) => p.jobId)).toEqual(['fresh', 'old']);
  });

  it('puts at most 2 Shorts from one source in a row when another source has one', () => {
    const a = [1, 2, 3].map(() => short({ sourceId: 'a', streamAt: '2026-10-02T00:00:00Z' }));
    const b = short({ jobId: 'j2', sourceId: 'b', streamAt: '2026-10-01T00:00:00Z' });
    expect(plan([...a, b]).map((p) => (p.jobId === 'j2' ? 'b' : 'a'))).toEqual([
      'a',
      'a',
      'b',
      'a',
    ]);
  });

  it('still posts from one source when it is the only one', () => {
    expect(plan([short(), short(), short()])).toHaveLength(3);
  });

  it('posts only what the gate passed or you approved, never what you rejected', () => {
    const shorts = [
      short({ gate: 'held' }),
      short({ gate: 'held', decision: 'approved', title: 'approved' }),
      short({ decision: 'rejected' }),
      short({ gate: null }),
    ];
    expect(plan(shorts).map((p) => p.title)).toEqual(['approved']);
  });

  it('posts a Short past its video’s cap on its own, after every other Short', () => {
    const extra = short({ gate: 'extra', title: 'extra', streamAt: '2026-12-01T00:00:00.000Z' });
    const titles = plan([extra, short({ title: 'older' })]).map((p) => p.title);
    expect(titles).toEqual(['older', 'extra']);
  });

  it('never posts from a source with posting off, even when you approved it', () => {
    expect(plan([short({ post: false }), short({ post: false, decision: 'approved' })])).toEqual(
      [],
    );
  });

  it('never posts to a niche without a connected channel', () => {
    expect(plan([short({ niche: 'vtubers' })])).toEqual([]);
  });

  it('never schedules a Short twice, nor one overlapping a posted one by more than 30%', () => {
    const posted = short();
    const overlapping = short({ spans: [{ start: posted.spans[0]?.start ?? 0, end: 9999 }] });
    const existing: Existing[] = [
      { ...posted, slotAt: '2026-10-02T12:00:00.000Z', state: 'published' },
    ];
    expect(plan([posted, overlapping], existing)).toEqual([]);
  });

  it('leaves slots that are already taken on that channel', () => {
    const taken: Existing = { ...short(), slotAt: '2026-10-03T12:00:00.000Z', state: 'uploaded' };
    expect(plan([short()], [taken])[0]?.slotAt).toBe('2026-10-03T19:00:00.000Z');
  });

  it('does not schedule a Short you cancelled again', () => {
    const cancelled = short();
    const existing: Existing[] = [
      { ...cancelled, slotAt: '2026-10-03T12:00:00.000Z', state: 'cancelled' },
    ];
    expect(plan([cancelled], existing)).toEqual([]);
  });
});

describe('planPosts format rotation (16h)', () => {
  it('does never post two twists in a row, putting a single between them', () => {
    const shorts = [short({ format: 'twist' }), short({ format: 'twist' }), short(), short()];
    const mix = { twists: 2, compilations: 1 };
    expect(plan(shorts, [], { mix }).map((p) => p.nn)).toEqual([
      shorts[0]?.nn,
      shorts[2]?.nn,
      shorts[1]?.nn,
      shorts[3]?.nn,
    ]);
  });

  it('does keep each format to its daily cap per channel', () => {
    const shorts = [short({ format: 'compilation' }), short(), short({ format: 'compilation' })];
    const slots = ['10:00', '12:00', '19:00'];
    const days = plan(shorts, [], { slots }).map((p) => [p.nn, p.slotAt.slice(0, 13)]);
    // Today's 19:00 could take it after a single, but the second compilation waits for tomorrow.
    expect(days).toEqual([
      [shorts[0]?.nn, '2026-10-03T10'],
      [shorts[1]?.nn, '2026-10-03T12'],
      [shorts[2]?.nn, '2026-10-04T10'],
    ]);
  });

  it('does not put a twist right before a twist already scheduled', () => {
    const later = short({ format: 'twist' });
    const existing: Existing[] = [
      { ...later, slotAt: '2026-10-03T19:00:00.000Z', state: 'scheduled' },
    ];
    const shorts = [short({ format: 'twist' }), short()];
    expect(plan(shorts, existing)[0]).toMatchObject({
      nn: shorts[1]?.nn,
      slotAt: '2026-10-03T12:00:00.000Z',
    });
  });

  it('does post a twist after a twist that went out more than 16 hours before', () => {
    const earlier = short({ format: 'twist' });
    const existing: Existing[] = [
      { ...earlier, slotAt: '2026-10-02T19:00:00.000Z', state: 'published' },
    ];
    const twist = short({ format: 'twist' });
    expect(plan([twist], existing)[0]).toMatchObject({
      nn: twist.nn,
      slotAt: '2026-10-03T12:00:00.000Z',
    });
  });

  it('does not post a format whose cap is 0', () => {
    expect(plan([short({ format: 'twist' })], [], { mix: { twists: 0, compilations: 1 } })).toEqual(
      [],
    );
  });
});

describe('waitingShorts', () => {
  const waiting = (candidates: Candidate[], existing: Existing[] = []) =>
    waitingShorts({ candidates, existing, channels: base.channels }).map((c) => c.nn);

  it('lists postable Shorts that have no post yet, freshest stream first', () => {
    const old = short({ streamAt: '2026-09-30T00:00:00Z' });
    const fresh = short({ streamAt: '2026-10-02T00:00:00Z' });
    const posted = short();
    const existing: Existing[] = [
      { ...posted, slotAt: '2026-10-03T12:00:00.000Z', state: 'scheduled' },
    ];
    expect(waiting([old, fresh, posted], existing)).toEqual([fresh.nn, old.nn]);
  });

  it('leaves out Shorts that can never get a slot', () => {
    const posted = short();
    const repeat = short({ spans: [{ start: posted.spans[0]?.start ?? 0, end: 9999 }] });
    const existing: Existing[] = [
      { ...posted, slotAt: '2026-10-02T12:00:00.000Z', state: 'published' },
    ];
    const held = short({ gate: 'held' });
    const otherChannel = short({ niche: 'vtubers' });
    expect(waiting([repeat, held, otherChannel], existing)).toEqual([]);
  });
});
