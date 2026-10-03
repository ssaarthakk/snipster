// YouTube Analytics API v2 (product-plan §6 S13): one posted Short's numbers over a range of
// Pacific days. It has its own quota, separate from the Data API's 10,000 units.
import type { PostStats } from '@snipster/shared';
import { z } from 'zod';
import type { Http } from '../http.ts';
import { apiError } from './api.ts';

const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
// engagedViews keeps the old "watched enough" count; since 2025 a Short's views count every replay.
const METRICS = {
  views: 'views',
  engagedViews: 'engagedViews',
  avgViewPct: 'averageViewPercentage',
  avgViewS: 'averageViewDuration',
  likes: 'likes',
  subsGained: 'subscribersGained',
} as const;

export type VideoStats = Omit<PostStats, 'final' | 'capturedAt'>;

const ReportSchema = z.object({
  columnHeaders: z.array(z.object({ name: z.string() })),
  // Missing when YouTube has no numbers for the range yet.
  rows: z.array(z.array(z.union([z.number(), z.string()]))).default([]),
});

type Query = { readonly videoId: string; readonly start: string; readonly end: string };

export async function videoStats(
  http: Http,
  token: string,
  query: Query,
): Promise<VideoStats | null> {
  const params = new URLSearchParams({
    ids: 'channel==MINE',
    startDate: query.start,
    endDate: query.end,
    metrics: Object.values(METRICS).join(','),
    filters: `video==${query.videoId}`,
  });
  const response = await http(`${REPORTS}?${params}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw await apiError(response, 'YouTube Analytics');
  }
  const report = ReportSchema.parse(await response.json());
  const [row] = report.rows;
  if (!row) {
    return null;
  }
  const column = (name: string) =>
    Number(row[report.columnHeaders.findIndex((h) => h.name === name)] ?? 0);
  return {
    views: column(METRICS.views),
    engagedViews: column(METRICS.engagedViews),
    avgViewPct: column(METRICS.avgViewPct),
    avgViewS: column(METRICS.avgViewS),
    likes: column(METRICS.likes),
    subsGained: column(METRICS.subsGained),
  };
}
