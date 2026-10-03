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

  it('fills in posting and autonomy defaults for settings saved before Phase 7', () => {
    const db = openDb(':memory:');
    const { posting: _p, autonomy: _a, ...phase6 } = DEFAULT_SETTINGS;
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
      'app',
      JSON.stringify(phase6),
    );
    expect(readSettings(db)).toEqual(DEFAULT_SETTINGS);
  });

  it('refuses a posting slot that is not a time of day', () => {
    const db = openDb(':memory:');
    const posting = { ...DEFAULT_SETTINGS.posting, slots: ['25:00'] };
    expect(() => writeSettings(db, { ...DEFAULT_SETTINGS, posting })).toThrow();
  });

  it('checks for new streams every 6 hours unless you choose otherwise', () => {
    const db = openDb(':memory:');
    const { checkEveryHours: _c, ...autonomy } = DEFAULT_SETTINGS.autonomy;
    const saved = { ...DEFAULT_SETTINGS, autonomy };
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('app', JSON.stringify(saved));
    expect(readSettings(db).autonomy.checkEveryHours).toBe(6);
    const hourly = { ...DEFAULT_SETTINGS.autonomy, checkEveryHours: 1 };
    writeSettings(db, { ...DEFAULT_SETTINGS, autonomy: hourly });
    expect(readSettings(db).autonomy.checkEveryHours).toBe(1);
    const never = { ...DEFAULT_SETTINGS.autonomy, checkEveryHours: 0 };
    expect(() => writeSettings(db, { ...DEFAULT_SETTINGS, autonomy: never })).toThrow();
  });

  it('does not start at login until you turn it on', () => {
    const db = openDb(':memory:');
    const { startAtLogin: _s, ...older } = DEFAULT_SETTINGS;
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('app', JSON.stringify(older));
    expect(readSettings(db).startAtLogin).toBe(false);
  });
});
