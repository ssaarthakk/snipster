import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NarrationFileSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import type { Comfy } from '../narration/comfy.ts';
import type { Runner } from '../proc.ts';
import { NARRATION_FILE, type Narrator, narrateStep } from './narrate.ts';
import { stepContext } from './test-job.ts';

let jobDir = '';
beforeEach(async () => {
  jobDir = await mkdtemp(join(tmpdir(), 'snipster-narrate-'));
  await mkdir(join(jobDir, 'shorts'));
  const shorts = [
    { nn: '01', candidateId: 'c1', error: null },
    { nn: '02', candidateId: 'c2', error: null },
    { nn: '03', candidateId: 'c3', error: 'skipped: dull' },
  ];
  await writeJson(join(jobDir, 'shorts', 'index.json'), { shorts });
  const intent = (lines: string[]) => ({
    hook: null,
    segments: [{ from: 0, to: 10 }],
    hookText: null,
    skip: null,
    keepPauses: [],
    meta: { title: 'T', description: '', hashtags: [] },
    thumbnailWord: 0,
    narration: lines.map((text) => ({ at: 'start', text })),
    why: '',
  });
  await writeJson(join(jobDir, 'shorts', '01.intent.json'), intent(['He had no idea.']));
  await writeJson(join(jobDir, 'shorts', '02.intent.json'), intent(['He had no idea.', 'Wait.']));
  await writeJson(join(jobDir, 'shorts', '03.intent.json'), intent(['Never spoken.']));
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

// The worker (process boundary): writes each clip and a 1.2 s answer per line.
function fakeWorker(events: string[], fail = false) {
  const run: Runner = async (_command, args, options) => {
    const [request = '', result = ''] = args.slice(-2);
    const { lines } = JSON.parse(await readFile(request, 'utf8')) as {
      lines: { text: string; file: string }[];
    };
    events.push(`speak ${lines.map((l) => l.text).join(' | ')}`);
    if (fail) {
      options?.onLine?.('{"type":"error","msg":"Breeze failed"}');
      return { code: 1, stdout: '', stderr: '' };
    }
    for (const line of lines) {
      await writeFile(line.file, 'flac');
    }
    const words = [{ text: 'Narrated', start: 0, end: 1.2 }];
    await writeJson(result, { lines: lines.map(() => ({ durationS: 1.2, words })) });
    options?.onLine?.('{"type":"result","command":"speak"}');
    return { code: 0, stdout: '', stderr: '' };
  };
  return run;
}

function narrator(events: string[]): Narrator {
  const comfy: Comfy = {
    url: 'http://127.0.0.1:8388',
    start: async () => {
      events.push('start');
      return async () => {
        events.push('stop');
      };
    },
  };
  return { voice: { reference: 'C:/voice/reference.flac', text: 'Hi.', key: '9-100' }, comfy };
}

const readNarration = async () =>
  NarrationFileSchema.parse(JSON.parse(await readFile(join(jobDir, NARRATION_FILE), 'utf8')));

describe('narrateStep', () => {
  it('does speak each distinct line once, with ComfyUI running only around it', async () => {
    const events: string[] = [];
    await narrateStep(stepContext(fakeWorker(events)), narrator(events)).run(jobDir);
    expect(events).toEqual(['start', 'speak He had no idea. | Wait.', 'stop']);
    const { lines } = await readNarration();
    expect(lines.map((l) => [l.text, l.durationS])).toEqual([
      ['He had no idea.', 1.2],
      ['Wait.', 1.2],
    ]);
    expect(lines[0]?.file).toMatch(/^narration\/[0-9a-f]{16}\.flac$/);
  });

  it('does keep the clips spoken in the same voice on a rerun', async () => {
    const events: string[] = [];
    const step = narrateStep(stepContext(fakeWorker(events)), narrator(events));
    await step.run(jobDir);
    await step.run(jobDir);
    expect(events).toHaveLength(3);
    expect((await readNarration()).lines).toHaveLength(2);
  });

  it('does speak every line again for a new voice', async () => {
    const events: string[] = [];
    await narrateStep(stepContext(fakeWorker(events)), narrator(events)).run(jobDir);
    const other = { ...narrator(events), voice: { ...narrator(events).voice, key: '9-200' } };
    await narrateStep(stepContext(fakeWorker(events)), other).run(jobDir);
    expect(events.filter((e) => e.startsWith('speak'))).toHaveLength(2);
  });

  it('does write an empty narration without starting ComfyUI when there is no narrator', async () => {
    const events: string[] = [];
    await narrateStep(stepContext(fakeWorker(events)), null).run(jobDir);
    expect(events).toEqual([]);
    expect(await readNarration()).toEqual({ lines: [] });
  });

  it('does stop ComfyUI when speaking fails', async () => {
    const events: string[] = [];
    const step = narrateStep(stepContext(fakeWorker(events, true)), narrator(events));
    await expect(step.run(jobDir)).rejects.toThrow('Breeze failed');
    expect(events.at(-1)).toBe('stop');
  });
});
