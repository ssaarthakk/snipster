// Anti-bloat feedback: files ≤ 300 lines, functions ≤ 50 lines, ≤ 4 parameters.
// Heuristic parsing on purpose: good enough to nudge, cheap enough to run on every edit.
import { existsSync, readFileSync } from 'node:fs';
import { block, projectPath, readInput } from './lib.mjs';

const MAX_FILE_LINES = 300;
const MAX_FUNCTION_LINES = 50;
const MAX_PARAMS = 4;
const CODE = /\.(ts|tsx|js|mjs|cjs|py)$/;
const GENERATED = /(^|\/)(dist|out|coverage|node_modules|\.venv)\/|\.d\.ts$/;
const TEST = /\.test\.tsx?$|(^|\/)tests?\/|(^|\/)test_[^/]*\.py$/;
const OPEN = '([{<';
const CLOSE = ')]}>';

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// Index of the bracket closing the one at `start` (same bracket kind only).
function matching(text, start) {
  const open = text[start];
  const close = CLOSE[OPEN.indexOf(open)];
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === open) {
      depth++;
    } else if (text[i] === close) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return text.length - 1;
}

function countParams(text, openParen) {
  const inner = text.slice(openParen + 1, matching(text, openParen)).trim();
  if (!inner) {
    return { count: 0, end: openParen + 1 };
  }
  let depth = 0;
  let commas = 0;
  for (const [i, ch] of [...inner].entries()) {
    const arrow = ch === '>' && inner[i - 1] === '=';
    depth += OPEN.includes(ch) ? 1 : CLOSE.includes(ch) && !arrow ? -1 : 0;
    commas += depth === 0 && ch === ',' ? 1 : 0;
  }
  const names = inner.split(',').filter((p) => !/^\s*(self|cls|\*|\/)?\s*$/.test(p));
  return { count: Math.min(commas + 1, names.length), end: matching(text, openParen) };
}

const TS_START =
  /function\s*\*?\s*(\w+)\s*(?:<[^>]*>)?\s*\(|(?:const|let)\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:<[^>]*>)?\(/g;

// Brackets inside quoted strings (e.g. '{') must not count. The output has the same length and
// line breaks, so positions and line numbers stay valid. A string also ends at a line break, which
// keeps an apostrophe in a comment from swallowing the rest of the file.
function blankStrings(text) {
  const out = text.split('');
  let quote = '';
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (!quote) {
      quote = ch === "'" || ch === '"' ? ch : '';
    } else if (ch === quote || ch === '\n') {
      quote = '';
    } else {
      out[i] = ' ';
      if (ch === '\\' && out[i + 1] !== '\n') {
        i += 1;
        out[i] = ' ';
      }
    }
  }
  return out.join('');
}

function tsFunctions(source) {
  const text = blankStrings(source);
  const found = [];
  for (const m of text.matchAll(TS_START)) {
    const openParen = m.index + m[0].length - 1;
    const { count, end } = countParams(text, openParen);
    const rest = text.slice(end + 1);
    // \x7b is "{", written as an escape so this regex does not unbalance the brace matching above.
    const body = /^\s*(?::[^\x7b=]*)?(=>)?\s*\x7b/.exec(rest);
    const lines = body
      ? lineAt(text, matching(text, end + 1 + body[0].length - 1)) - lineAt(text, m.index) + 1
      : 1;
    found.push({ name: m[1] ?? m[2], params: count, lines });
  }
  return found;
}

function pyFunctions(text) {
  const lines = text.split('\n');
  const found = [];
  for (const m of text.matchAll(/^([ \t]*)(?:async\s+)?def\s+(\w+)\s*\(/gm)) {
    const indent = m[1].length;
    const start = lineAt(text, m.index);
    let end = start;
    for (let i = start; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() && line.length - line.trimStart().length <= indent) {
        break;
      }
      if (line.trim()) {
        end = i + 1;
      }
    }
    const { count } = countParams(text, m.index + m[0].length - 1);
    found.push({ name: m[2], params: count, lines: end - start + 1 });
  }
  return found;
}

const input = await readInput();
const file = input.tool_input?.file_path ?? '';
const rel = projectPath(file);
if (!CODE.test(rel) || GENERATED.test(rel) || !existsSync(file)) {
  process.exit(0);
}

const text = readFileSync(file, 'utf8');
const total = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
if (total > MAX_FILE_LINES) {
  block(
    `${rel} has ${total} lines (limit ${MAX_FILE_LINES}). Split it by responsibility before continuing.`,
  );
}
if (TEST.test(rel)) {
  process.exit(0);
}

const functions = rel.endsWith('.py') ? pyFunctions(text) : tsFunctions(text);
const problems = functions.flatMap((f) => [
  ...(f.lines > MAX_FUNCTION_LINES
    ? [`${f.name}: ${f.lines} lines (limit ${MAX_FUNCTION_LINES})`]
    : []),
  ...(f.params > MAX_PARAMS
    ? [`${f.name}: ${f.params} parameters (limit ${MAX_PARAMS}; use an options object)`]
    : []),
]);
if (problems.length > 0) {
  block(`Size limits exceeded in ${rel}. Split or simplify:\n- ${problems.join('\n- ')}`);
}
