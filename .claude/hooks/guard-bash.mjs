import { block, readInput } from './lib.mjs';

const { tool_input: { command = '' } = {} } = await readInput();
const RULES = [
  [/\b(npm|npx|yarn)\b/, 'Use pnpm (pnpm <script>, pnpm exec <tool>, pnpm --filter <pkg> ...).'],
  [/\bpip3?\b|python -m pip/, 'Use uv (uv add / uv run) inside worker/.'],
  [/\brm\s+-[a-z]*r/i, 'Do not delete recursively. Remove specific files, or ask the human.'],
  [
    /\bRemove-Item\b.*-Recurse|\brd\s+\/s/i,
    'Do not delete recursively. Remove specific files, or ask the human.',
  ],
  [/--no-verify/, 'Do not skip git hooks. Fix the failing check instead.'],
  [/git\s+push\s+.*(-f\b|--force)/, 'Force-push is not allowed.'],
  [/git\s+reset\s+--hard/, 'Do not discard work with reset --hard. Ask the human.'],
];
for (const [re, msg] of RULES) {
  if (re.test(command)) {
    block(`Blocked: ${msg}`);
  }
}
