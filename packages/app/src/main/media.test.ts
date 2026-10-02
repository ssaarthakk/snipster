import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mediaFile, parseRange, shortsFolder } from './media.ts';

const jobs = join('C:', 'Snipster', 'jobs');

describe('mediaFile', () => {
  it("maps a Short's video and thumbnail to its job folder", () => {
    expect(mediaFile(jobs, 'snipster-media://jobs/d086bc3ca425/shorts/01.mp4')).toBe(
      join(jobs, 'd086bc3ca425', 'shorts', '01.mp4'),
    );
    expect(mediaFile(jobs, 'snipster-media://jobs/d086bc3ca425/shorts/12.jpg')).toBe(
      join(jobs, 'd086bc3ca425', 'shorts', '12.jpg'),
    );
  });

  it('serves nothing outside the Shorts of a job folder', () => {
    for (const url of [
      'snipster-media://jobs/../snipster.db',
      'snipster-media://jobs/d086bc3ca425/../../daemon.json',
      'snipster-media://jobs/d086bc3ca425/%2e%2e/%2e%2e/daemon.json',
      'snipster-media://jobs/d086bc3ca425/shorts/01.edl.json',
      'snipster-media://jobs/d086bc3ca425/source.mp4',
      'snipster-media://other/d086bc3ca425/shorts/01.mp4',
      'file:///C:/Snipster/jobs/d086bc3ca425/shorts/01.mp4',
    ]) {
      expect([url, mediaFile(jobs, url)]).toEqual([url, null]);
    }
  });
});

describe('shortsFolder', () => {
  it("opens only a job's Shorts folder", () => {
    expect(shortsFolder(jobs, 'd086bc3ca425')).toBe(join(jobs, 'd086bc3ca425', 'shorts'));
    expect(shortsFolder(jobs, '..')).toBeNull();
  });
});

describe('parseRange', () => {
  it('reads the byte range a video player asks for', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
  });

  it('refuses a range it cannot serve', () => {
    for (const header of ['bytes=1000-', 'bytes=5-2', 'items=0-1', 'bytes=-500', 'garbage']) {
      expect([header, parseRange(header, 1000)]).toEqual([header, null]);
    }
  });
});
