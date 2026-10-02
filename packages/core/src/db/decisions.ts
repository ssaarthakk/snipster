import type { DatabaseSync } from 'node:sqlite';
import { type Decision, DecisionSchema } from '@snipster/shared';

type DecisionInput = { jobId: string; nn: string; decision: Decision | null };

// null clears the decision.
export function setDecision(db: DatabaseSync, { jobId, nn, decision }: DecisionInput): void {
  if (decision === null) {
    db.prepare('DELETE FROM clip_decisions WHERE job_id = ? AND nn = ?').run(jobId, nn);
    return;
  }
  db.prepare(
    `INSERT INTO clip_decisions (job_id, nn, decision, decided_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (job_id, nn) DO UPDATE SET decision = excluded.decision,
       decided_at = excluded.decided_at`,
  ).run(jobId, nn, decision, new Date().toISOString());
}

// Keyed "jobId/nn".
export function listDecisions(db: DatabaseSync): Map<string, Decision> {
  const rows = db.prepare('SELECT job_id, nn, decision FROM clip_decisions').all();
  return new Map(
    rows.map((row) => [
      `${String(row.job_id)}/${String(row.nn)}`,
      DecisionSchema.parse(row.decision),
    ]),
  );
}
