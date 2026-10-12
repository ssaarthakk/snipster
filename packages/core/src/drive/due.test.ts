import { describe, expect, it } from 'vitest';
import { dueUploads } from './due.ts';

const short = (nn: string, over: object = {}) => ({
  jobId: 'j1',
  nn,
  allowed: true,
  post: false,
  decision: 'approved' as const,
  ...over,
});

describe('dueUploads', () => {
  it('picks only approved Shorts from allowed sources with posting off', () => {
    const shorts = [
      short('01'),
      short('02', { decision: null }),
      short('03', { decision: 'rejected' }),
      short('04', { post: true }),
      short('05', { allowed: false }),
    ];
    expect(dueUploads(shorts, new Map()).map((s) => s.nn)).toEqual(['01']);
  });

  it('skips a Short already uploaded or failed 5 times, and retries one failed fewer', () => {
    const uploads = new Map([
      ['j1/01', { link: 'https://drive.google.com/file/d/f/view', attempts: 0 }],
      ['j1/02', { link: null, attempts: 5 }],
      ['j1/03', { link: null, attempts: 4 }],
    ]);
    const shorts = [short('01'), short('02'), short('03')];
    expect(dueUploads(shorts, uploads).map((s) => s.nn)).toEqual(['03']);
  });
});
