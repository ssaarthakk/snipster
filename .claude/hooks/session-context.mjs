// SessionStart: stdout becomes context for Claude.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { projectDir } from './lib.mjs';

const cwd = projectDir();
const progressFile = join(cwd, 'docs', 'PROGRESS.md');

// Body of a `## title` section: the lines up to the next `## ` heading.
function section(markdown, title) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${title}`);
  if (start === -1) {
    return '(missing)';
  }
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines
    .slice(start + 1, end === -1 ? undefined : end)
    .join('\n')
    .trim();
}

const lines = [];
if (existsSync(progressFile)) {
  const progress = readFileSync(progressFile, 'utf8');
  lines.push(`Current phase: ${section(progress, 'Current phase')}`);
  lines.push(`Next task: ${section(progress, 'Next task')}`);
}
const log = spawnSync('git log --oneline -5', { shell: true, cwd, encoding: 'utf8' });
if (log.status === 0 && log.stdout.trim()) {
  lines.push(`Recent commits:\n${log.stdout.trim()}`);
}
lines.push(
  'Golden rules: KISS, YAGNI, rule-of-three DRY, files ≤300 lines, no new deps without /add-dependency, run pnpm check before done.',
);
process.stdout.write(`${lines.join('\n')}\n`);
