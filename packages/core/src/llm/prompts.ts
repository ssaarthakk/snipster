// Product prompts live in prompts/*.md with {placeholders} (.claude/rules/llm.md).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resourcePath } from '../resources.ts';

export const promptText = (name: string): string =>
  readFileSync(join(resourcePath('prompts'), `${name}.md`), 'utf8').trim();

// Values are inserted in one pass, so braces inside a transcript are never read as placeholders.
export function renderPrompt(name: string, values: Readonly<Record<string, string | number>>) {
  return promptText(name).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) {
      throw new Error(`Prompt "${name}" needs a value for {${key}}`);
    }
    return String(value);
  });
}
