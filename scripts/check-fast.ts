// Quick gate on changed files only. Runs from the Stop hook, so it must stay fast (< ~60 s).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

type Step = { readonly name: string; readonly command: string };

const JS_FILE = /\.(ts|tsx|js|mjs|cjs|json|jsonc|css)$/;
const TS_FILE = /\.(ts|tsx)$/;
const PACKAGE_DIR = /^packages\/([^/]+)\//;

function git(args: string): string {
  const result = spawnSync(`git ${args}`, { shell: true, encoding: 'utf8' });
  return result.status === 0 ? result.stdout : '';
}

function changedFiles(): string[] {
  const fromStatus = git('status --porcelain -uall')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).split(' -> ').at(-1) ?? '')
    .map((path) => path.replace(/^"|"$/g, ''));
  const fromDiff = git('diff --name-only HEAD').split('\n');
  const all = new Set([...fromStatus, ...fromDiff].filter(Boolean));
  return [...all].filter((file) => existsSync(file));
}

const quote = (files: readonly string[]): string => files.map((f) => JSON.stringify(f)).join(' ');

function typecheckSteps(files: readonly string[]): Step[] {
  const packages = new Set(files.flatMap((f) => PACKAGE_DIR.exec(f)?.[1] ?? []));
  const steps = [...packages].map((pkg) => ({
    name: `typecheck ${pkg}`,
    command: `pnpm --filter ./packages/${pkg} typecheck`,
  }));
  if (files.some((f) => f.startsWith('scripts/') || f === 'vitest.config.ts')) {
    steps.push({ name: 'typecheck root', command: 'pnpm exec tsc -p .' });
  }
  return steps;
}

function workerSteps(): Step[] {
  const uv = 'uv run --directory worker';
  return [
    { name: 'ruff', command: `${uv} ruff check .` },
    { name: 'pyright', command: `${uv} pyright` },
    { name: 'pytest', command: `${uv} pytest -m "not heavy" -q` },
  ];
}

function planSteps(files: readonly string[]): Step[] {
  const steps: Step[] = [];
  const jsFiles = files.filter((f) => JS_FILE.test(f));
  if (jsFiles.length > 0) {
    steps.push({
      name: 'biome',
      command: `pnpm exec biome check --no-errors-on-unmatched ${quote(jsFiles)}`,
    });
  }
  steps.push(...typecheckSteps(files));
  const tsFiles = files.filter((f) => TS_FILE.test(f) && PACKAGE_DIR.test(f));
  if (tsFiles.length > 0) {
    steps.push({
      name: 'vitest',
      command: `pnpm exec vitest related --run --passWithNoTests ${quote(tsFiles)}`,
    });
  }
  if (files.some((f) => f.startsWith('worker/'))) {
    steps.push(...workerSteps());
  }
  return steps;
}

const failed = planSteps(changedFiles()).filter((step) => {
  process.stdout.write(`\n▶ ${step.name}\n`);
  return spawnSync(step.command, { shell: true, stdio: 'inherit' }).status !== 0;
});

if (failed.length > 0) {
  process.stderr.write(`\ncheck:fast failed: ${failed.map((s) => s.name).join(', ')}\n`);
  process.exit(1);
}
process.stdout.write('\ncheck:fast passed\n');
