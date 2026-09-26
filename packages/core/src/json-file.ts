// Job-folder JSON files: validated on read like any other external data.
import { readFile, writeFile } from 'node:fs/promises';
import type { z } from 'zod';

export async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(JSON.parse(await readFile(path, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${path} does not match its schema: ${parsed.error.message}`);
  }
  return parsed.data;
}

export async function writeJson(path: string, data: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(data)}\n`);
}
