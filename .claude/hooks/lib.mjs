import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
  }
  return JSON.parse(raw || '{}');
}

// Exit 2 = block; stderr goes back to Claude.
export function block(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

export const toPosix = (p = '') => p.replaceAll('\\', '/');

export const projectDir = () => process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

// A terminal opened before mise was installed has a stale PATH, so also look where winget puts it.
function findMise() {
  if (spawnSync('mise --version', { shell: true, stdio: 'ignore' }).status === 0) {
    return 'mise';
  }
  const packages = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  const dir = existsSync(packages)
    ? readdirSync(packages).find((name) => name.startsWith('jdx.mise_'))
    : undefined;
  const exe = dir ? join(packages, dir, 'mise', 'bin', 'mise.exe') : '';
  return exe && existsSync(exe) ? `"${exe}"` : undefined;
}

// Run a project command with the mise-pinned toolchain. Hooks inherit Claude Code's PATH, which may
// not include mise shims; a global pnpm would then self-switch to a different install.
export function runTool(command, timeout) {
  const mise = findMise();
  const full = mise ? `${mise} exec -- ${command}` : command;
  return spawnSync(full, { shell: true, cwd: projectDir(), encoding: 'utf8', timeout });
}

// Project-relative POSIX path; absolute paths outside the project stay absolute.
export function projectPath(file = '') {
  const rel = toPosix(relative(projectDir(), file));
  return rel.startsWith('..') ? toPosix(file) : rel;
}
