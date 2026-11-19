import type { Job } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { folderInUse, readyToFree, staleCuts } from './cleanup.ts';

const DAY = 24 * 60 * 60_000;
const finished = '2026-10-01T12:00:00.000Z';
const job = (overrides: Partial<Job> = {}): Job => ({
  id: 'j1',
  url: 'u',
  sourceId: 's',
  status: 'done',
  createdAt: '2026-10-01T08:00:00.000Z',
  freedAt: null,
  stepStates: { judge: { status: 'done', updatedAt: finished } },
  ...overrides,
});
const at = (days: number) => new Date(Date.parse(finished) + days * DAY);

describe('readyToFree', () => {
  it('frees a finished job once you decided every one of its Shorts', () => {
    expect(readyToFree(job(), ['01', '02'], new Set(['01', '02']), at(0))).toBe(true);
  });

  it('keeps the source while a Short is still undecided, for up to 7 days', () => {
    expect(readyToFree(job(), ['01', '02'], new Set(['01']), at(6.9))).toBe(false);
    expect(readyToFree(job(), ['01', '02'], new Set(['01']), at(7))).toBe(true);
  });

  it('frees a finished job that made no Shorts', () => {
    expect(readyToFree(job(), [], new Set(), at(0))).toBe(true);
  });

  it('never frees a job that is not done, or one already freed', () => {
    expect(readyToFree(job({ status: 'running' }), [], new Set(), at(30))).toBe(false);
    expect(readyToFree(job({ status: 'failed' }), [], new Set(), at(30))).toBe(false);
    expect(readyToFree(job({ freedAt: finished }), [], new Set(), at(30))).toBe(false);
  });
});

describe('staleCuts', () => {
  it('does give the cut folders 7 days old or more, and no folder that is not a cut', () => {
    const now = 30 * DAY;
    const folders = [String(now - 8 * DAY), String(now - 7 * DAY), String(now - 6 * DAY), 'notes'];
    expect(staleCuts(folders, now)).toEqual([String(now - 8 * DAY), String(now - 7 * DAY)]);
  });
});

describe('folderInUse', () => {
  const folder = (url: string) => url;

  it('is in use while another job of the same link still has to run', () => {
    for (const status of ['pending', 'running', 'waiting_for_quota'] as const) {
      expect(folderInUse(job(), [job(), job({ id: 'j2', status })], folder)).toBe(true);
    }
  });

  it('is free once the other jobs of that link finished, and ignores other links', () => {
    const done = job({ id: 'j2' });
    const failed = job({ id: 'j3', status: 'failed' });
    const other = job({ id: 'j4', url: 'v', status: 'running' });
    expect(folderInUse(job(), [job(), done, failed, other], folder)).toBe(false);
  });
});
