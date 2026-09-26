import { relative } from 'node:path';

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

// Project-relative POSIX path; absolute paths outside the project stay absolute.
export function projectPath(file = '') {
  const rel = toPosix(relative(projectDir(), file));
  return rel.startsWith('..') ? toPosix(file) : rel;
}
