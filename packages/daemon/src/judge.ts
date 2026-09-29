// `pnpm eval judge`: a local page to rate finished Shorts and raw moments Good / OK / Bad
// (product-plan §13). Nothing shows a score or rank, so the ranking cannot bias you.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { print } from './job-console.ts';
import { judgeable, mediaPath, saveRating, videoList } from './judge-items.ts';

const page = new URL('./judge.html', import.meta.url);

// Range requests let the browser seek inside a video.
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

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

const notFound = (res: ServerResponse) => res.writeHead(404).end();

const json = (res: ServerResponse, data: unknown) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
};

async function serveMedia(req: IncomingMessage, res: ServerResponse, pathname: string) {
  const media = /^\/media\/([a-z0-9-]+)\/(moment|short)\/(c?\d+)\.mp4$/.exec(pathname);
  const path =
    media?.[1] && media[3]
      ? await mediaPath(media[1], media[2] === 'short' ? 'short' : 'moment', media[3])
      : null;
  return path ? sendVideo(req, res, path) : notFound(res);
}

async function rateFrom(req: IncomingMessage, res: ServerResponse, origin: string) {
  // Other websites open in the browser must not be able to write ratings.
  if (req.headers.origin !== origin) {
    res.writeHead(403).end();
    return;
  }
  await saveRating(await readBody(req));
  json(res, { ok: true });
}

async function route(req: IncomingMessage, res: ServerResponse, origin: string) {
  const { pathname } = new URL(req.url ?? '/', origin);
  if (req.method === 'GET' && pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(await readFile(page));
  } else if (req.method === 'GET' && pathname === '/api/videos') {
    json(res, await videoList());
  } else if (req.method === 'GET' && pathname.startsWith('/media/')) {
    await serveMedia(req, res, pathname);
  } else if (req.method === 'POST' && pathname === '/api/rate') {
    await rateFrom(req, res, origin);
  } else {
    notFound(res);
  }
}

export async function serveJudge(): Promise<void> {
  const videos = await judgeable();
  if (!videos.length) {
    print('Nothing to rate yet: run `pnpm eval` first.');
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
