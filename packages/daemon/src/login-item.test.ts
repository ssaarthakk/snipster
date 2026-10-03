import { describe, expect, it } from 'vitest';
import { loginCommand, runKeyArgs } from './login-item.ts';

const NODE = String.raw`C:\Users\me\AppData\Local\mise\installs\node\24.21.0\node.exe`;
const LAUNCHER = String.raw`C:\NoCodeHere\Snipster\packages\daemon\src\start.ts`;

describe('the login item', () => {
  it('starts the daemon launcher with this Node, without a console window', () => {
    expect(loginCommand(NODE, LAUNCHER)).toBe(`conhost.exe --headless "${NODE}" "${LAUNCHER}"`);
  });

  it('adds or removes the current user’s Run entry (no admin rights needed)', () => {
    const key = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`;
    expect(runKeyArgs('cmd')).toEqual([
      'add',
      key,
      '/v',
      'Snipster daemon',
      '/t',
      'REG_SZ',
      '/d',
      'cmd',
      '/f',
    ]);
    expect(runKeyArgs(null)).toEqual(['delete', key, '/v', 'Snipster daemon', '/f']);
  });
});
