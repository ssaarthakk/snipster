import { block, projectPath, readInput } from './lib.mjs';

const PROTECTED = [
  /(^|\/)\.env(\.|$)/,
  /pnpm-lock\.yaml$/,
  /uv\.lock$/,
  /(^|\/)\.git\//,
  /^fixtures\/.*\.(mp4|wav)$/,
  /^fixtures\/golden\//,
];

const input = await readInput();
const file = projectPath(input.tool_input?.file_path ?? '');
if (!file.endsWith('.env.example') && PROTECTED.some((re) => re.test(file))) {
  block(
    `Blocked: ${file} is protected. Lockfiles change only via pnpm/uv commands; fixtures and .env are human-managed.`,
  );
}
