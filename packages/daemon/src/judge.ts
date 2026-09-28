// `pnpm eval judge`: a local page to rate every video's candidates Good / OK / Bad (product-plan
// §13). Candidates are shown in time order without scores, so the ranking cannot bias you.
import { createReadStream, existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { clock, previewFile, rate, ratingFor, readJson } from '@snipster/core';
import { MergedSchema, MetadataSchema, RateRequestSchema } from '@snipster/shared';
import { loadJudgments, readEvalSet, saveJudgments, type Video } from './eval-files.ts';
import { print } from './job-console.ts';
import { jobDirOf } from './paths.ts';

const page = new URL('./judge.html', import.meta.url);

// Only videos whose previews exist (made by `pnpm eval`).
async function judgeable(): Promise<Video[]> {
  const { episodes } = await readEvalSet();
  return episodes.filter((v) => existsSync(join(jobDirOf(v.url), 'previews', 'index.json')));
}

async function candidatesOf(video: Video) {
  const jobDir = jobDirOf(video.url);
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  return { jobDir, candidates };
}

async function videoList() {
  return Promise.all(
    (await judgeable()).map(async (video) => {
      const { jobDir, candidates } = await candidatesOf(video);
      const { title } = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
      const judgments = await loadJudgments(video.id);
      return {
        id: video.id,
        kind: video.kind,
        title,
        candidates: candidates.map((c) => {
          const rated = ratingFor(c.spans, judgments);
          return {
            id: c.id,
            at: clock(c.spans[0]?.start ?? 0),
            seconds: Math.round(c.durationS),
            rating: rated?.rating ?? null,
            note: rated?.note ?? '',
            preview: `/preview/${video.id}/${c.id}.mp4`,
          };
        }),
      };
    }),
  );
}

async function saveRating(body: string): Promise<void> {
  const request = RateRequestSchema.parse(JSON.parse(body));
  const video = (await judgeable()).find((v) => v.id === request.video);
  const candidate =
    video && (await candidatesOf(video)).candidates.find((c) => c.id === request.candidate);
  if (!video || !candidate) {
    throw new Error(`Unknown candidate ${request.video}/${request.candidate}`);
  }
  const entry = {
    spans: candidate.spans,
    rating: request.rating,
    note: request.note.trim(),
    ratedAt: new Date().toISOString(),
  };
  await saveJudgments(video.id, rate(await loadJudgments(video.id), entry));
}

// Range requests let the browser seek inside a preview.
async function sendVideo(req: IncomingMessage, res: ServerResponse, path: string) {
  const { size } = await stat(path);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (!range) {
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': size,
      'Accept-Ranges': 'bytes',
    });
    createReadStream(path).pipe(res);
    return;
  }
  const [, from = '', to = ''] = range;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  res.writeHead(206, {
    'Content-Type': 'video/mp4',
    'Content-Length': end - start + 1,
    'Content-Range': `bytes ${start}-${end}/${size}`,
    'Accept-Ranges': 'bytes',
  });
  createReadStream(path, { start, end }).pipe(res);
}

async function previewPath(videoId: string, candidateId: string): Promise<string | null> {
  const video = (await judgeable()).find((v) => v.id === videoId);
  const known = video && (await candidatesOf(video)).candidates.some((c) => c.id === candidateId);
  return video && known ? join(jobDirOf(video.url), previewFile(candidateId)) : null;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function route(req: IncomingMessage, res: ServerResponse, origin: string) {
  const url = new URL(req.url ?? '/', origin);
  const preview = /^\/preview\/([a-z0-9-]+)\/(c\d+)\.mp4$/.exec(url.pathname);
  const json = (data: unknown) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(await readFile(page));
  } else if (req.method === 'GET' && url.pathname === '/api/videos') {
    json(await videoList());
  } else if (req.method === 'GET' && preview?.[1] && preview[2]) {
    const path = await previewPath(preview[1], preview[2]);
    return path ? sendVideo(req, res, path) : notFound(res);
  } else if (req.method === 'POST' && url.pathname === '/api/rate') {
    // Other websites open in the browser must not be able to write ratings.
    if (req.headers.origin !== origin) {
      res.writeHead(403).end();
      return;
    }
    await saveRating(await readBody(req));
    json({ ok: true });
  } else {
    notFound(res);
  }
}

const notFound = (res: ServerResponse) => res.writeHead(404).end();

export async function serveJudge(): Promise<void> {
  const videos = await judgeable();
  if (!videos.length) {
    print('No previews yet: run `pnpm eval` first.');
    return;
  }
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  server.on('request', (req, res) => {
    route(req, res, origin).catch((error: unknown) => {
      print(`judge: ${String(error)}`);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
      }
      res.end(String(error));
    });
  });
  print(`Rate the clips at ${origin}  (${videos.length} videos; Ctrl+C to stop)`);
}
