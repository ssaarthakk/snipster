// Test helpers for Claude steps: a temp job folder with analysis files, and a fake `claude`
// (process boundary) that replays queued answers.
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StyleProfile } from '@snipster/shared';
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
    })),
  });
  await writeJson(join(dir, 'audio_events.json'), { events: [] });
  await writeJson(join(dir, 'clips.json'), []);
  await writeJson(join(dir, 'chat.json'), { rate: [] });
  // A full-mode job: Shorts take their sound from the 48 kHz wav (ffmpeg is faked in these tests).
  await writeFile(join(dir, 'audio_48k.wav'), '');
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
// `prompts` holds what Claude sees per call: the system prompt file, then the prompt; `models` the
// model each call asked for.
export function fakeClaude(answers: unknown[]) {
  const prompts: string[] = [];
  const models: string[] = [];
  const run: Runner = async (_command, args, options) => {
    models.push(String(args[args.indexOf('--model') + 1]));
    const system = readFileSync(String(args[args.indexOf('--system-prompt-file') + 1]), 'utf8');
    prompts.push(`${system}\n\n${options?.input ?? ''}`);
    const ranking = system.includes('compare candidate clips');
    const output = ranking ? pickEarlier(options?.input ?? '') : answers.shift();
    const event = { type: 'result', is_error: false, structured_output: output };
    return { code: 0, stdout: `${JSON.stringify(event)}\n`, stderr: '' };
  };
  return { run, prompts, models };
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

// A niche style profile as `pnpm snip style` writes it.
export function testProfile(notes = 'Payoff in the last 3 seconds.'): StyleProfile {
  const spread = (median: number) => ({ p25: median * 0.8, median, p75: median * 1.2 });
  const reference = {
    url: 'https://www.youtube.com/shorts/abc',
    channel: 'Clips',
    title: 'He lost it 😭',
    views: 9_800_000,
  };
  return {
    niche: 'streamers',
    builtAt: '2026-09-30T12:00:00.000Z',
    references: [reference],
    stats: {
      lengthS: spread(25),
      cutsPer10s: spread(2),
      wordsPerSecond: spread(3),
      firstWordS: spread(0.2),
      pauseS: spread(0.4),
    },
    momentTypes: ['rages after a close loss', 'misreads chat', 'eats something wild'],
    hookPatterns: [{ pattern: 'yells mid-sentence', example: 'NO WAY he just did that' }],
    titlePatterns: [{ pattern: 'creator name + reaction', example: 'CaseOh Lost It 😭' }],
    notes,
    examples: [{ ...reference, transcript: 'no way no way', why: 'Instant scream.' }],
  };
}
