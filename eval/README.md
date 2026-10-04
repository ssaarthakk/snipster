# Eval set

The eval measures clip quality by **your ratings** (product-plan §13):

1. Add videos to `set.json`.
2. Run `pnpm eval`. Each video goes through ranking, and each candidate gets a plain 720p preview.
3. Run `pnpm eval judge`. Open the printed local URL and rate each clip Good / OK / Bad. Clips appear in time order without scores, so the ranking can't bias you.
4. Run `pnpm eval` again. The report lands in `reports/<date>.md`. `pnpm eval <id> <id>` runs only those videos (ids from `set.json`).

`set.json`:

```json
{
  "episodes": [
    {
      "id": "short-stable-name",
      "url": "https://www.youtube.com/watch?v=…",
      "kind": "podcast | interview | challenge | vlog | stream | …",
      "clips": []
    }
  ]
}
```

- `id`: lowercase letters, digits and dashes. Ratings are saved in `judgments/<id>.json`.
- Mix kinds: at least one talk-driven video and one action-driven video.
- Ratings are keyed by time span. After a prompt change, candidates covering the same moments keep their ratings, so you only rate what's new.
- Reruns are cheap: every step is cached, and only steps whose prompts changed call Claude again.
- `clips` is optional. List the creator's own Shorts cut from this video, if there are any. The report then also shows how many of them we found.

**Report columns**
- **Top 5 / Top 8:** average rating of the rated clips the ranking put there (Good = 1, OK = ½, Bad = 0).
- **Agreement:** the share of differently rated pairs that the ranking orders the way you do.
- **Lens columns:** average rating of the clips each discovery pass found.

Keep a prompt change only if these don't drop.
