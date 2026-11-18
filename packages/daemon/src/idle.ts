// How long the PC has had no keyboard or mouse input (15d: live cuts render only on an idle PC).
// Windows' GetLastInputInfo, read by a small PowerShell; refreshed by the live loop each minute,
// so the runner's sync check reads the last answer.
import { runProcess } from '@snipster/core';

const SCRIPT = [
  'Add-Type -Name Idle -Namespace Snipster -MemberDefinition \'[StructLayout(LayoutKind.Sequential)] public struct Info { public uint cbSize; public uint dwTime; } [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Info i); public static uint Seconds() { var i = new Info(); i.cbSize = 8; GetLastInputInfo(ref i); return ((uint)System.Environment.TickCount - i.dwTime) / 1000; }\'',
  '[Snipster.Idle]::Seconds()',
].join('; ');

let idleS = process.platform === 'win32' ? 0 : Number.POSITIVE_INFINITY;

export const idleMinutes = () => idleS / 60;

export async function refreshIdle(): Promise<void> {
  if (process.platform !== 'win32') {
    return;
  }
  const { code, stdout } = await runProcess(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
    { timeoutMs: 30_000 },
  );
  const seconds = Number(stdout.trim());
  if (code === 0 && Number.isFinite(seconds)) {
    idleS = seconds;
  }
}
