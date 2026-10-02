// The daemon's live events (GET /events): every open app window gets each update as a
// server-sent event, so the queue screen updates without polling.
import type { ServerResponse } from 'node:http';
import type { DaemonEvent } from '@snipster/shared';

export type EventHub = ReturnType<typeof createEventHub>;

export function createEventHub() {
  const streams = new Set<(chunk: string) => void>();
  return {
    // Returns a function that closes the stream.
    subscribe(write: (chunk: string) => void): () => void {
      streams.add(write);
      return () => streams.delete(write);
    },
    publish(event: DaemonEvent) {
      const chunk = `data: ${JSON.stringify(event)}\n\n`;
      for (const write of streams) {
        write(chunk);
      }
    },
  };
}

// Keeps an idle stream open through proxies and sleeping laptops.
const PING_MS = 25_000;

export function serveEvents(response: ServerResponse, hub: EventHub): void {
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  response.write(': connected\n\n');
  const close = hub.subscribe((chunk) => response.write(chunk));
  const ping = setInterval(() => response.write(': ping\n\n'), PING_MS);
  response.on('close', () => {
    clearInterval(ping);
    close();
  });
}
