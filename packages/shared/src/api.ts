import { z } from 'zod';

// Contract between the daemon's local HTTP API and its clients (the app, the CLI).

const CheckResultSchema = z.object({
  name: z.string(),
  ok: z.boolean(),
  // Optional checks (GPU, NVENC) only degrade speed; they never block jobs.
  required: z.boolean(),
  detail: z.string(),
});
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const StatusResponseSchema = z.object({ checks: z.array(CheckResultSchema) });
export type StatusResponse = z.infer<typeof StatusResponseSchema>;

export const CreateJobRequestSchema = z.object({ url: z.string().trim().min(1) });

// Written by the daemon to <data dir>/daemon.json so clients can find and authenticate to it.
export const DaemonInfoSchema = z.object({
  port: z.number().int().positive(),
  token: z.string().min(16),
  pid: z.number().int().positive(),
});
export type DaemonInfo = z.infer<typeof DaemonInfoSchema>;

export const DAEMON_INFO_FILE = 'daemon.json';
