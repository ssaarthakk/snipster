import { DEFAULT_SETTINGS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { openDb } from './open.ts';
import { readSettings, writeSettings } from './settings.ts';

describe('settings', () => {
  it('gives the defaults until settings are saved', () => {
    expect(readSettings(openDb(':memory:'))).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps saved settings across reads', () => {
    const db = openDb(':memory:');
    const settings = {
      ...DEFAULT_SETTINGS,
      shortsPerVideo: 4,
      models: { ...DEFAULT_SETTINGS.models, rank: { model: 'sonnet', effort: 'medium' as const } },
    };
    writeSettings(db, settings);
    expect(readSettings(db)).toEqual(settings);
  });

  it('refuses settings outside the allowed ranges', () => {
    const db = openDb(':memory:');
    expect(() => writeSettings(db, { ...DEFAULT_SETTINGS, shortsPerVideo: 0 })).toThrow();
    expect(readSettings(db)).toEqual(DEFAULT_SETTINGS);
  });
});
