import { describe, expect, it } from 'vitest';
import { loginCommand, loginCommandFor, runKeyArgs } from './login-item.ts';

const NODE = String.raw`C:\Users\me\AppData\Local\mise\installs\node\24.21.0\node.exe`;
const LAUNCHER = String.raw`C:\NoCodeHere\Snipster\packages\daemon\src\start.ts`;

describe('the login item', () => {
  it('starts the daemon launcher with this Node, without a console window', () => {
    expect(loginCommand(NODE, LAUNCHER)).toBe(`conhost.exe --headless "${NODE}" "${LAUNCHER}"`);
  });

  it('starts the installed app in its daemon mode, where it was installed (Phase 12)', () => {
    const app = String.raw`C:\Users\me\AppData\Local\Programs\Snipster\Snipster.exe`;
    // Installed, the daemon runs on the app's own executable (ELECTRON_RUN_AS_NODE).
    expect(loginCommandFor({ execPath: app, installed: true, launcher: LAUNCHER })).toBe(
      `"${app}" --daemon`,
    );
    expect(loginCommandFor({ execPath: NODE, installed: false, launcher: LAUNCHER })).toBe(
      loginCommand(NODE, LAUNCHER),
    );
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
