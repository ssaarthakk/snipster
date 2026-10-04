// Where Snipster's read-only files are (Phase 12): in the repo while developing, and in the
// installed app's resources folder, whose path the app passes in SNIPSTER_RESOURCES when it starts
// the daemon. Every lookup goes through here, so a bundled daemon never depends on its own location.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));

// Each folder by its name in the installed resources folder (electron-builder.yml), and where it
// is in the repo.
const RESOURCES = {
  worker: 'worker',
  styles: 'styles',
  prompts: 'packages/core/src/llm/prompts',
  fonts: 'assets/fonts',
} as const;

type Env = Readonly<Record<string, string | undefined>>;

export function resourcePath(name: keyof typeof RESOURCES, env: Env = process.env): string {
  const installed = env.SNIPSTER_RESOURCES;
  return installed ? join(installed, name) : join(REPO, RESOURCES[name]);
}
