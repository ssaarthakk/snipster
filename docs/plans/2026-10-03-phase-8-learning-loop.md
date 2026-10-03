# Phase 8: the learning loop

## Goal
Measure how each posted Short does in its first 7 days. Once a week per channel, Claude rewrites that niche's style profile from your own winners and losers. Old versions stay available for rollback, and a Stats screen shows all of it. (product-plan §6 S13, §12 Stats, §13 live metric)

## Smallest design that works
1. **Stats pull** (daemon, once a day; `core/youtube/analytics.ts`):
   - **Which posts:** every `published` post at least 2 days old whose 7-day window isn't final yet.
   - **The query:** one YouTube Analytics `reports` query per video: `ids=channel==MINE`, `filters=video==ID`, from the publish day to min(publish + 6, today), Pacific dates. Metrics: views, engagedViews, averageViewPercentage, averageViewDuration, likes, subscribersGained.
   - **Saving:** the result is upserted into `post_stats`.
   - **Final:** a row is final once today ≥ publish + 10, which covers the 7 days plus YouTube's 48–72 h delay. After that it isn't queried again.
   - **Pure:** `statsWindow(publishAt, now)` → `{start, end, final}`; `parseReport(json)` (`rows` can be missing).
   - **Scope:** the docs list `youtube.readonly`, which the tokens already have. I'll check that with one live call while building. If the call is refused (403), I'll add `yt-analytics.readonly`, and an alert will ask you to reconnect the channel.
2. **Labels** (pure, `core/learn/label.ts`):
   - **Pool:** a niche's latest 60 final posts.
   - **Order:** by average view %, then engaged views.
   - **Labels:** the top 25% are winners and the bottom 25% are losers.
   - **Learning starts** only at 20 or more final posts.
3. **Learn** (`core/learn/learn.ts`): one `runLlm` call with the new prompt `prompts/learn.md`.
   - **When it runs** for a niche:
     - 20 or more final posts;
     - at least 7 days since the active version;
     - at least 5 new final posts since then.
   - **Input:**
     - the active profile's moment types, hook and title patterns, and notes;
     - for each winner and loser:
       - title, hook text and spoken words (the render EDL's caption words);
       - length, creator and stats;
       - the design step's `why`.
   - **Output:** the existing `styleAnswerSchema(count)`, reused. The new profile is the active one with these replaced: patterns, notes, and 3 examples from your winners (their Short URLs). The pacing stats stay as they are.
   - **Saving:** a `style_versions` row, which becomes active, with an alert. A usage-limit error waits for the next look.
4. **Active profile:** job-runtime reads `activeProfile(db, niche)`: the active version, or else the checked-in `styles/<niche>.profile.json`.
   - Each job records `style_version` (null means the checked-in profile), so stats can be grouped by version.
   - The CLI and eval keep reading the checked-in files, so evals stay reproducible.
5. **API:**
   - `GET /stats`: posts with their stats and label, plus each version's average view %;
   - `GET /styles`: the versions per niche;
   - `PUT /styles/:niche/active {versionId | null}`: rollback;
   - `POST /styles/:niche/learn`: Learn now, with the same 20-post guard.
6. **Stats screen**, per channel:
   - each posted Short: first-7-day views, average view %, likes, subscribers gained, and a winner or loser badge;
   - each style version: its date, how many posts it learned from, its Shorts' average view %, and **Use this version**;
   - **Learn now**.

## Files to touch
- **Existing:**
  - `shared/src/{api,style,index}.ts`
  - `core/src/db/{open,jobs}.ts` (migration 4: `post_stats`, `style_versions`, `jobs.style_version`)
  - `core/src/youtube/oauth.ts` (only if the scope is needed)
  - `core/src/index.ts`
  - `daemon/src/{job-runtime,loops,api,alerts}.ts`
  - `app/src/main/daemon-calls.ts`
  - `app/src/preload/{api,index}.ts`
  - `app/src/renderer/src/App.tsx`
  - docs
- **New:**
  - `shared/src/stats.ts`
  - `core/src/youtube/analytics.ts`
  - `core/src/db/{stats,styles}.ts`
  - `core/src/learn/{label,learn}.ts`
  - `core/src/llm/prompts/learn.md`
  - `daemon/src/{stats-pull,learner,api-stats}.ts`
  - `app/src/renderer/src/screens/Stats.tsx`

## Tests to write (first, run red)
- **`statsWindow`:** not queried before day 2; the window ends at today, then at publish + 6; final from publish + 10; Pacific day edges.
- **`parseReport`:** maps the columns by name and returns no row when `rows` is missing.
- **Stats pull:**
  - stores and updates a post's stats;
  - skips locked, rejected and final posts;
  - a 403 raises the reconnect alert;
  - an expired token raises the existing alert.
- **Labels:** none under 20; top and bottom 25% with ties broken by engaged views; only the latest 60 are used.
- **Learner:**
  - learns when the rules above are met, otherwise does nothing;
  - the new version becomes active with your examples, and the pacing is unchanged;
  - a usage limit leaves the active version alone.
- **Active profile:** the checked-in file by default; the active version after learning; the file again after rollback to null; a job records its version.
- **API:** auth; the rollback round trip; Learn now refused under 20; `/stats` merges the stats and labels.
- **Fixtures:**
  - `fixtures/youtube/analytics-{video,empty,forbidden}.json`;
  - `fixtures/llm/learn.json` (replayed, never the real CLI).

## Out of scope
- Tuning the posting slots from analytics (the data is too thin yet).
- Claude calls per day (no `llm_calls` table).
- Re-rendering old jobs with a new profile.
- Learning pacing or caption settings.
- Live view counts from the Data API.
- Learning across niches.

## New dependencies
None (plain `fetch`, as in Phase 7).
