// Refuses to finish a turn while the quick checks fail.
import { spawnSync } from 'node:child_process';
import { block, projectDir, readInput } from './lib.mjs';

const input = await readInput();
if (input.stop_hook_active) {
  process.exit(0); // avoid infinite loops: block at most once per stop
}

const cwd = projectDir();
const status = spawnSync('git status --porcelain', { shell: true, cwd, encoding: 'utf8' });
if (status.status !== 0 || !status.stdout.trim()) {
  process.exit(0); // not a repo yet, or nothing changed
}

const check = spawnSync('pnpm check:fast', {
  shell: true,
  cwd,
  encoding: 'utf8',
  timeout: 280_000,
});
if (check.status !== 0) {
  const out = `${check.stdout ?? ''}${check.stderr ?? ''}`.slice(-4000);
  block(`Checks are failing. Fix them before finishing:\n${out}`);
}
