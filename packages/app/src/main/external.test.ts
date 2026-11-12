import { describe, expect, it } from 'vitest';
import { isAllowedExternal } from './external.ts';

describe('isAllowedExternal', () => {
  it('opens Google sign-in, YouTube, source channels and the setup consoles in your browser', () => {
    for (const url of [
      'https://accounts.google.com/o/oauth2/v2/auth?client_id=x',
      'https://studio.youtube.com/video/abc/edit',
      'https://www.youtube.com/shorts/abc',
      'https://console.cloud.google.com/apis/library',
      'https://dev.twitch.tv/console',
      'https://www.twitch.tv/caseoh_',
      'https://twitch.tv/caseoh_',
      'https://kick.com/xqc',
      'https://www.kick.com/xqc',
    ]) {
      expect([url, isAllowedExternal(url)]).toEqual([url, true]);
    }
  });

  it('refuses anything else, plain http, and look-alike hosts', () => {
    for (const url of [
      'http://accounts.google.com/',
      'https://accounts.google.com.evil.example/',
      'https://example.com/',
      'https://kick.com.evil.example/',
      'file:///C:/Windows/System32/calc.exe',
      'not a url',
    ]) {
      expect([url, isAllowedExternal(url)]).toEqual([url, false]);
    }
  });
});
