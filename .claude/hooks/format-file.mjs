// Formats only the edited file. Formatter crashes are ignored; unfixable lint errors go back to Claude.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { block, projectDir, projectPath, readInput } from './lib.mjs';

const input = await readInput();
const file = input.tool_input?.file_path ?? '';
const rel = projectPath(file);
if (!existsSync(file) || rel.startsWith('/') || /^[a-z]:/i.test(rel)) {
  process.exit(0);
}

const run = (command) =>
  spawnSync(command, { shell: true, cwd: projectDir(), encoding: 'utf8', timeout: 60_000 });

function report(result, tool) {
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status === 1 && /error|×/i.test(output)) {
    block(`${tool} found problems it could not fix in ${rel}:\n${output.slice(-3000)}`);
  }
}

if (/\.(ts|tsx|js|mjs|cjs|json|jsonc|css)$/.test(rel)) {
  report(run(`pnpm exec biome check --write --no-errors-on-unmatched "${rel}"`), 'Biome');
} else if (rel.startsWith('worker/') && rel.endsWith('.py')) {
  const target = `"${rel.slice('worker/'.length)}"`;
  run(`uv run --directory worker ruff format ${target}`);
  report(run(`uv run --directory worker ruff check --fix ${target}`), 'Ruff');
}
