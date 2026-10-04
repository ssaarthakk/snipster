import { describe, expect, it } from 'vitest';
import { ago, alertLook } from './alerts.ts';

describe('alertLook', () => {
  it('links each alert to the screen that fixes it', () => {
    expect(alertLook('reconnect').action).toEqual({
      label: 'Open Accounts',
      screen: 'settings',
      section: 'accounts',
    });
    expect(alertLook('studio').action).toEqual({ label: 'Open Posts', screen: 'posts' });
    expect(alertLook('job-failed').action).toEqual({ label: 'Open Queue', screen: 'queue' });
    expect(alertLook('disk').action).toEqual({ label: 'Open Queue', screen: 'queue' });
    expect(alertLook('style-vtubers').action).toEqual({ label: 'Open Stats', screen: 'stats' });
    expect(alertLook('discovery').action).toEqual({ label: 'Open Sources', screen: 'sources' });
  });

  it('gives news that needs nothing done no button', () => {
    expect(alertLook('summary').action).toBeNull();
    expect(alertLook('connected').action).toBeNull();
  });

  it('marks failures red, things to do amber and good news green', () => {
    expect(alertLook('job-failed').tone).toBe('bad');
    expect(alertLook('upload-failed').tone).toBe('bad');
    expect(alertLook('reconnect').tone).toBe('warn');
    expect(alertLook('claude-login').tone).toBe('warn');
    expect(alertLook('connected').tone).toBe('ok');
  });

  it('treats a kind it does not know as something to look at', () => {
    expect(alertLook('something-new')).toEqual({ tone: 'warn', icon: 'warn', action: null });
  });
});

describe('ago', () => {
  const now = new Date('2026-10-04T12:00:00Z');
  const at = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

  it('says how long ago, in the largest whole unit', () => {
    expect(ago(at(0.5), now)).toBe('Just now');
    expect(ago(at(12), now)).toBe('12 min ago');
    expect(ago(at(125), now)).toBe('2 h ago');
    expect(ago(at(60 * 24 * 5 + 30), now)).toBe('5 days ago');
    expect(ago(at(60 * 24), now)).toBe('1 day ago');
  });
});
