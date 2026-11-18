// The research score (16g), pure: 100 × (0.55 momentum + 0.30 outlier + 0.15 engagement), each a
// percentile among the results, so the weights compare like with like.
import type { ResearchShort } from '@snipster/shared';

export type FoundShort = Omit<ResearchShort, 'url' | 'ageH' | 'score'> & {
  readonly channelId: string;
  readonly publishedAt: string;
};

const HOUR_MS = 3_600_000;
const OUTLIER_CAP = 1000;

// Where `value` ranks among `all`, 0–1; ties share the middle of their ranks.
export function percentile(value: number, all: readonly number[]): number {
  if (all.length < 2) {
    return 1;
  }
  const below = all.filter((v) => v < value).length;
  const same = all.filter((v) => v === value).length;
  return (below + (same - 1) / 2) / (all.length - 1);
}

// `channelAverage`: each channel's views per video; a channel missing from it counts as average.
export function scoreShorts(
  found: readonly FoundShort[],
  channelAverage: ReadonlyMap<string, number>,
  now: Date,
): ResearchShort[] {
  const rows = found.map((f) => {
    const ageH = Math.max(0, (now.getTime() - Date.parse(f.publishedAt)) / HOUR_MS);
    const ratio = f.views / (channelAverage.get(f.channelId) || f.views || 1);
    return {
      f,
      ageH,
      momentum: Math.log10(f.views + 1) - 0.75 * Math.log10(ageH + 2),
      outlier: Math.log10(Math.min(ratio, OUTLIER_CAP) + 0.1),
      engagement: (f.likes + 3 * f.comments + 40) / (f.views + 1000),
    };
  });
  const all = (key: 'momentum' | 'outlier' | 'engagement') => rows.map((r) => r[key]);
  const [momentum, outlier, engagement] = [all('momentum'), all('outlier'), all('engagement')];
  return rows
    .map(({ f, ageH, ...r }) => {
      const score =
        0.55 * percentile(r.momentum, momentum) +
        0.3 * percentile(r.outlier, outlier) +
        0.15 * percentile(r.engagement, engagement);
      const { channelId: _, publishedAt: __, ...shown } = f;
      return {
        ...shown,
        url: `https://www.youtube.com/shorts/${f.id}`,
        ageH: Math.round(ageH),
        score: Math.round(100 * score),
      };
    })
    .sort((a, b) => b.score - a.score);
}
