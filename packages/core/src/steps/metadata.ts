// Title, description and channel: discovery reads them to know what kind of video this is and
// to name the speakers (product-plan §6 S5).
import { join, parse } from 'node:path';
import type { Metadata } from '@snipster/shared';
import { z } from 'zod';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';
import { isUrl } from './fetch.ts';

const InfoSchema = z.looseObject({
  title: z.string(),
  description: z.string().nullish(),
  channel: z.string().nullish(),
  uploader: z.string().nullish(),
  upload_date: z.string().nullish(),
});

async function youTubeMetadata(ctx: WorkerContext, url: string): Promise<Metadata> {
  const args = ['--dump-single-json', '--skip-download', '--no-playlist', url];
  const result = await runChecked(ctx.run, ctx.ytDlp, args, { timeoutMs: 5 * 60_000 });
  const info = InfoSchema.parse(JSON.parse(result.stdout));
  return {
    title: info.title,
    description: info.description ?? '',
    channel: info.channel ?? info.uploader ?? null,
    uploadDate: info.upload_date ?? null,
  };
}

export function metadataStep(source: string, ctx: WorkerContext): Step {
  return {
    name: 'metadata',
    version: 1,
    params: { source },
    inputs: [],
    outputs: ['metadata.json'],
    run: async (jobDir) => {
      const metadata: Metadata = isUrl(source)
        ? await youTubeMetadata(ctx, source)
        : { title: parse(source).name, description: '', channel: null, uploadDate: null };
      await writeJson(join(jobDir, 'metadata.json'), metadata);
    },
  };
}
