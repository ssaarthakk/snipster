import { DaemonEventSchema, type Job } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { createEventHub } from './events.ts';

const job: Job = {
  id: 'j1',
  url: 'u',
  sourceId: null,
  status: 'running',
  createdAt: 't',
  freedAt: null,
  stepStates: {},
};

describe('the event hub', () => {
  it('sends each event to every open stream as a server-sent event', () => {
    const hub = createEventHub();
    const a: string[] = [];
    const b: string[] = [];
    hub.subscribe((chunk) => a.push(chunk));
    hub.subscribe((chunk) => b.push(chunk));
    hub.publish({ type: 'job', job });
    const expected = `data: ${JSON.stringify({ type: 'job', job })}\n\n`;
    expect([a, b]).toEqual([[expected], [expected]]);
  });

  it('sends log lines and step progress as events the app can check', () => {
    const hub = createEventHub();
    const got: string[] = [];
    hub.subscribe((chunk) => got.push(chunk));
    hub.publish({ type: 'log', jobId: 'j1', line: '▶ fetch started' });
    hub.publish({ type: 'progress', jobId: 'j1', step: 'fetch', fraction: 0.5, detail: 'half' });
    const parsed = got.map((chunk) => DaemonEventSchema.parse(JSON.parse(chunk.slice(6))));
    expect(parsed.map((e) => e.type)).toEqual(['log', 'progress']);
  });

  it('stops sending to a stream that closed', () => {
    const hub = createEventHub();
    const got: string[] = [];
    const close = hub.subscribe((chunk) => got.push(chunk));
    close();
    hub.publish({ type: 'job', job });
    expect(got).toEqual([]);
  });
});
