// git commit-msg hook (via lefthook): one line, `type: summary`, max 50 chars; strips bodies and trailers.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  process.exit(0);
}
const TRAILERS = /^(co-authored-by:|claude-session:|.*generated with \[?claude)/i;
const subject =
  readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#') && !TRAILERS.test(l)) ?? '';

const VALID = /^(feat|fix|refactor|perf|test|docs|chore|ci)(\([a-z0-9-]+\))?: \S.{0,48}$/;
if (!VALID.test(subject) || subject.length > 50) {
  process.stderr.write(
    `Commit message must be one line, "type: summary", max 50 chars. Got: "${subject}"\n`,
  );
  process.exit(1);
}
writeFileSync(file, `${subject}\n`);
