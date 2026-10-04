// How the installed app starts the daemon (Phase 12): its own executable runs as plain Node, the
// daemon finds its read-only files in the app's resources, the bundled tools (ffmpeg, uv) come
// first on the PATH, and the worker's Python and packages live in the data folder, where an app
// update leaves them. uv's download cache stays its own (shared), so a PC that already has PyTorch
// doesn't download it again. In development none of this applies: the daemon runs on mise's Node.
import { join } from 'node:path';

type Env = Readonly<Record<string, string | undefined>>;

// Windows spells it Path; whatever the spelling, there must be exactly one.
const pathKey = (env: Env) =>
  Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'Path';

export function daemonEnv({
  resources,
  dataDir,
  base,
}: {
  readonly resources: string;
  readonly dataDir: string;
  readonly base: Env;
}): Record<string, string | undefined> {
  const key = pathKey(base);
  const bin = join(resources, 'bin');
  return {
    ...base,
    [key]: base[key] ? `${bin};${base[key]}` : bin,
    ELECTRON_RUN_AS_NODE: '1',
    SNIPSTER_RESOURCES: resources,
    UV_PROJECT_ENVIRONMENT: join(dataDir, 'worker-env'),
    UV_PYTHON_INSTALL_DIR: join(dataDir, 'python'),
    UV_PYTHON_PREFERENCE: 'only-managed',
    // The worker's sources are read-only in the install folder: use its lock file as it is.
    UV_FROZEN: '1',
  };
}
