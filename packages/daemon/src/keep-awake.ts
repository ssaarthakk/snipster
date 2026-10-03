// While a job runs the PC must not sleep (product-plan §10 nightly window). Windows keeps the
// system awake while a thread holds ES_CONTINUOUS | ES_SYSTEM_REQUIRED; a small PowerShell holds
// it, and stopping that process lets Windows sleep again. The display may still turn off.
import { startProcess } from '@snipster/core';

const SCRIPT = [
  '$p = Add-Type -Name Power -Namespace Snipster -PassThru -MemberDefinition \'[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);\'',
  // PowerShell reads 0x80000001 as a negative Int32, which the uint parameter refuses.
  "[void]$p::SetThreadExecutionState([Convert]::ToUInt32('80000001', 16))",
  'while ($true) { Start-Sleep -Seconds 60 }',
].join('; ');

export const keepAwakeArgs = () => ['-NoProfile', '-NonInteractive', '-Command', SCRIPT];

// Returns the function that lets the PC sleep again. Only Windows has this; elsewhere it's a no-op.
export function keepAwake(): () => void {
  if (process.platform !== 'win32') {
    return () => {};
  }
  const stop = startProcess('powershell.exe', keepAwakeArgs());
  return () => void stop();
}
