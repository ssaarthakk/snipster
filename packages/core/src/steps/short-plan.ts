// Each Short's format and narrator are rolled by code (user decision, 2026-11-18): formats evenly,
// a narrator on about half. Seeded by the job and the Short, so a resumed job rolls the same.
// Claude still tells a rolled reveal or guess as a single when the moment doesn't fit it.
import { createHash } from 'node:crypto';
import { FORMATS, type ShortPlan } from '@snipster/shared';

const NARRATED_SHARE = 0.5;

// Two independent numbers in [0, 1) from one seed.
function dice(seed: string): [number, number] {
  const hash = createHash('sha256').update(seed).digest();
  return [hash.readUInt32BE(0) / 2 ** 32, hash.readUInt32BE(4) / 2 ** 32];
}

export function rollPlan(jobId: string, nn: string): ShortPlan {
  const [formatDie, voiceDie] = dice(`${jobId}/${nn}`);
  const format = FORMATS[Math.floor(formatDie * FORMATS.length)] ?? 'single';
  // A guess asks the viewer on its freeze, so it always has a narrator.
  return { format, narrated: format === 'guess' || voiceDie < NARRATED_SHARE };
}

// The prompt's lines for the plan (design.md's {plan}).
export function planBlock({ format, narrated }: ShortPlan): string {
  const told =
    format === 'single'
      ? 'Format: "single".'
      : `Format: "${format}" if this moment fits it; if it doesn't, "single".`;
  const voice = narrated
    ? 'Narrator: yes, 1–4 lines.'
    : 'Narrator: none on this Short; `narration` is [].';
  return `- ${told}\n- ${voice}`;
}
