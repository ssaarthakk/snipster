// Step cache: a step is skipped when its manifest matches its current inputs and its outputs exist.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Step = {
  readonly name: string;
  // Bump when the step's code changes in a way that changes its output.
  readonly version: number;
  // Settings that affect the output (Claude steps include their prompt text here).
  readonly params?: unknown;
  // Paths relative to the job folder.
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly run: (jobDir: string) => Promise<void>;
};

const manifestPath = (jobDir: string, step: Step) => join(jobDir, 'manifests', `${step.name}.json`);

// Size + mtime instead of content hashes: hashing multi-GB source videos on every run is too slow.
export async function fingerprint(jobDir: string, step: Step): Promise<string> {
  const inputs = await Promise.all(
    step.inputs.map(async (path) => {
      const info = await stat(join(jobDir, path));
      return [path, info.size, info.mtimeMs];
    }),
  );
  const key = JSON.stringify({ version: step.version, params: step.params ?? null, inputs });
  return createHash('sha256').update(key).digest('hex');
}

export async function isFresh(jobDir: string, step: Step, current: string): Promise<boolean> {
  const path = manifestPath(jobDir, step);
  if (!existsSync(path)) {
    return false;
  }
  const saved = (await readFile(path, 'utf8')).trim();
  const outputsExist = step.outputs.every((output) => existsSync(join(jobDir, output)));
  return saved === current && outputsExist;
}

export async function writeManifest(jobDir: string, step: Step, current: string): Promise<void> {
  await mkdir(join(jobDir, 'manifests'), { recursive: true });
  await writeFile(manifestPath(jobDir, step), `${current}\n`);
}
