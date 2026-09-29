// Test helpers for Claude steps: a temp job folder with analysis files, and a fake `claude`
// (process boundary) that replays queued answers.
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import { type Row, transcriptOf } from '../test-transcript.ts';

export async function jobWithAnalysis(rows: readonly Row[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-job-'));
  const transcript = transcriptOf(rows);
  const end = rows.at(-1)?.[1] ?? 0;
  await writeJson(join(dir, 'transcript.json'), transcript);
  await writeJson(join(dir, 'signals.json'), {
    sentences: transcript.sentences.map((s) => ({
      index: s.index,
      loudnessLufs: -20,
      wordsPerSecond: 2,
      speakerSwitch: false,
      smile: 0,
      surprise: 0,
    })),
  });
  await writeJson(join(dir, 'audio_events.json'), { events: [] });
  await writeJson(join(dir, 'shots.json'), { shots: [{ index: 0, start: 0, end }] });
  await writeJson(join(dir, 'metadata.json'), {
    title: 'Episode',
    description: '',
    channel: 'Channel',
    uploadDate: null,
  });
  await writeJson(join(dir, 'probe.json'), {
    durationS: end,
    width: 1920,
    height: 1080,
    fps: 30,
    reencoded: false,
  });
  return dir;
}

// Ranking calls prefer the earlier clip of each pair; every other call gets the next queued answer.
export function fakeClaude(answers: unknown[]) {
  const prompts: string[] = [];
  const run: Runner = async (_command, args, options) => {
    const prompt = options?.input ?? '';
    prompts.push(prompt);
    const ranking = args.join(' ').includes('compare candidate clips');
    const output = ranking ? pickEarlier(prompt) : answers.shift();
    const event = { type: 'result', is_error: false, structured_output: output };
    return { code: 0, stdout: `${JSON.stringify(event)}\n`, stderr: '' };
  };
  return { run, prompts };
}

function pickEarlier(prompt: string) {
  const pairs = [...prompt.matchAll(/Pair (\d+): A = (c\d+), B = (c\d+)/g)];
  return {
    verdicts: pairs.map(([, pair, a, b]) => ({
      pair: Number(pair),
      winner: (a ?? '') < (b ?? '') ? 'A' : 'B',
      close: false,
      reason: 'earlier is better',
    })),
  };
}

export const stepContext = (run: Runner) => ({
  run,
  workerDir: 'worker',
  ytDlp: 'yt-dlp',
  log: () => {},
});
