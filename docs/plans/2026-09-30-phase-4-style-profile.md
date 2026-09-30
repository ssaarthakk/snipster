# Plan: Phase 4 – niche style profiles (Twitch streamers, VTubers)

## Context
Phase 3 made finished Shorts that you rated well for both niches:
- CaseOh: 1 Good / 4 OK;
- Baelz: 3 Good / 2 OK;
- Calli: 2 Good / 1 OK / 1 Bad.

What's still weak is editorial: a few hooks were "normal", two endings felt cut off, and the design prompt is generic.

You'll run **two channels, each covering many creators**:
- **streamers:** clips of famous Twitch/Kick streamers (CaseOh, Kai Cenat, xQc, Jynxzi, IShowSpeed…);
- **vtubers:** clips of famous VTubers (Hololive EN/JP, Ironmouse, Nijisanji EN…).

Phase 4 (product-plan §8, §14) teaches Snipster each niche's style from the most-viewed Shorts in that niche. It samples across many creators, so the profile describes the *niche*, not one creator.

Your choices:
- **References:** the most-viewed clip Shorts in the niche.
- **Captions:** your clean captions stay. The profile shapes only Claude's editorial choices, so there's no image analysis.
- **Where the profile is used:** the design step (hooks, length, pacing, titles, 3 real examples), and the third discovery pass, which becomes a niche lens.
- **Eval set:** CaseOh, Baelz and Calli stay (see "Eval expansion").

## Design (no new dependencies; reuses the Phase 1–3 steps)

**1. Style sources (checked in): `styles/streamers.json` and `styles/vtubers.json`**
```json
{ "channels": [{ "name": "Kai Cenat Live", "url": "https://www.youtube.com/@KaiCenatLive/shorts" }, …],
  "recent": 100, "perChannel": 4 }
```
- **As built (2026-09-30):** the plan was to use the Shorts search filter per creator. A live test showed yt-dlp returns 0 results for most queries: YouTube serves a layout it can't parse, and only "kai cenat" worked. Plain `ytsearch` mostly returns long compilations.
  - Sources are therefore **channel `/shorts` tabs**, which list reliably with view counts.
  - For each channel, take the `perChannel` most-viewed of its latest `recent` Shorts, so the references reflect the current style.
- **Channels:** found with YouTube's channel search and scored by the median views of their latest 100 Shorts.
  - **streamers:** Kai Cenat Live (979K median), Clips Delivery (311K, Jynxzi and others), Jynxzi Live (212K), CaseOh (176K), CaseOh Moments (101K), SpeedKaiClip (49K, Speed and Kai), Live Speedy (48K), Adin Live (41K).
  - **vtubers:** Kumi (179K), Average VTuber Enjoyer (122K, many HoloEN), hololive English (86K), ironmouse (79K), hololive English Shorts (75K), Sashimi Clips (33K), IronMouseClips (22K).
- **No duration filter:** a `/shorts` tab holds only Shorts, and flat listings don't report durations.

**2. `pnpm snip style <niche>`** (daemon `cli.ts`) builds `styles/<niche>.profile.json`. The profile is checked in, so eval runs are reproducible and you can read or edit it.
1. **List** (`core/src/style/list.ts`): the yt-dlp args builder, plus a Zod parse of `--flat-playlist --dump-single-json` (id, title, views), plus the pure `pickReferences` (top N per channel, deduplicated by id).
   - Reference downloads pause a few seconds between videos.
   - A live test hit YouTube's bot check (429, then "confirm you're not a bot") after ~40 listing requests.
2. **Analyze each reference** as a cached mini job: a new `referenceSteps` in `pipeline.ts` runs `clipSteps` (fetch, audio, transcribe) plus `shotsStep`. These are the steps the eval already uses for official Shorts.
   - A failed download is skipped; the build needs ≥ 10 references.
   - The references stay in the jobs folder for analysis only and are never reposted.
3. **Measure** (`core/src/style/measure.ts`, pure), per reference:
   - length;
   - cuts per 10 s;
   - words per second;
   - time to the first word;
   - median kept pause.

   These are aggregated as a median and p25–p75.
4. **One Claude call** (`style-system.md`, `style.md`, through `runLlm`). The input is each reference's creator, title, views, measurements and transcript. It returns:
   - `momentTypes`: which moments go viral in this niche (rage, food, chat interactions, lore gaffes…), with examples;
   - `hookPatterns`: 3–6, each with a real opening line;
   - `titlePatterns`: 3–5, for example how titles name the creator;
   - `notes`: pacing, structure, and how much context a viewer who doesn't know the creator needs;
   - `examples`: 3 reference indices from different creators, each with a note on why it works.

   Code attaches the transcript and title.
5. **Schema:** `StyleProfileSchema` in `packages/shared/src/style.ts`: `builtAt`, `references` (url, creator, title, views), `stats`, plus the Claude fields.

**3. Using the profile in a job**
- **Picking the niche:** each video in `eval/set.json` gets `style: "streamers" | "vtubers"`. For single runs, `pnpm snip run <url> --style <niche>`.
  - The daemon loads the profile and validates it.
  - `pipelineSteps(source, ctx, { cam, style })` takes one options object.
- **Design** (`steps/design.ts`, `prompts/design.md`): the prompt gets a "This channel's style" block with the hook and title patterns, the measured length and pacing, the notes, and the 3 examples.
  - Length and pacing are clamped to the existing 15–45 s code bounds.
  - The existing "not clickbait the clip can't back up" rule stays above the block.
  - Titles name the creator: the metadata already has the channel name, and pass 1 names the speakers.
  - The profile goes into the step's `params`, so a profile change reruns design and render only.
- **Discovery:** with a profile, the `shorts` lens renders a new `lens-niche.md` from `momentTypes` and `hookPatterns`. Without a profile, the generic lens is used. The story and emotion passes stay cached.
- **What stays the same:** code bounds, captions, and the punch-in cadence (4 s).
  - `pnpm snip style` prints the niche's measured pacing next to ours.
  - If the references cut much faster, that's a follow-up decision for you.

**4. Docs**
- product-plan §8: the references come from per-creator search plus optional channels, there's no caption or image analysis, and the profile guides prompts only.
- ADR-0007: "a niche style profile guides Claude; captions and render constants stay user-set".
- PROGRESS.md.

## Eval expansion (recorded in PROGRESS.md, not done now)
The eval stays at CaseOh, Baelz and Calli. If you later say something isn't working that a wider eval would catch, add 1–2 more creators per niche:
- for example, a creator only the profile has seen;
- or a Short that overfits to CaseOh or Hololive habits.

Candidates: a Kai Cenat or Jynxzi VOD, and an Ironmouse or Kobo VOD (finished, not live, 2–4 h).

## Files
- **New:**
  - `packages/shared/src/style.ts`
  - `packages/core/src/style/{list,measure,profile}.ts` + tests
  - `llm/prompts/{style-system,style,lens-niche}.md`
  - `styles/{streamers,vtubers}.json`
  - `fixtures/llm/style.*.json`, plus a small flat-playlist JSON fixture
  - ADR-0007
- **Changed:**
  - `core/src/pipeline.ts` (options object, `referenceSteps`)
  - `steps/design.ts`, `steps/discover.ts`, `prompts/design.md`
  - `daemon/src/{cli,eval,eval-files}.ts`
  - `shared/src/moments.ts` (EvalSet `style`)
  - `eval/set.json` (CaseOh → streamers; Baelz and Calli → vtubers), docs

## Tests
- **List:** flat-playlist JSON → validated entries; top N per creator; the > 90 s skip; deduplication across creators.
- **Measure:** fixture shots and ASR words → cuts per 10 s, words per second, first-word time, pauses; aggregation.
- **Profile:** a replayed Claude answer → a written profile with the examples attached. Bad example indices trigger the repair retry. Fewer than 10 references fails with a clear error.
- **Design:** the style block is in the prompt only when a profile is given. The step's params change with the profile.
- **Discover:** the `shorts` lens uses `lens-niche` with a profile and the generic lens without one.

## Verification
1. `pnpm check` is green.
2. `pnpm snip style streamers` and `pnpm snip style vtubers`: about 50–60 short downloads and 1 Claude call each. I show you both profiles to sanity-check.
3. `pnpm eval` with the styles. Only the niche lens, rank, design and render rerun.
4. You rate the new Shorts, and we compare against Phase 3 (6 Good of 14).
   - **Success bar:** more Good Shorts, and no "normal" hooks called out.
   - We tune the prompts, then `/commit`.

## Risks
- **YouTube's bot check** can block search or downloads. The fetch step updates yt-dlp and retries. With ≥ 10 references the build continues; cookies stay a Phase 7 item.
- **Hololive's clipping rules** (hololivepro.com/en/terms), noted in PROGRESS.md for Phase 7 posting:
  - credit the source URL and title at the top of the description;
  - upload only after the VOD is public;
  - no Content ID.

  Other VTuber agencies and streamers have their own rules, so check them per creator before posting.

## Out of scope
- caption and look analysis from frames;
- music and SFX;
- your own analytics (Phase 8);
- per-creator profiles;
- the Sources settings screen (Phase 6).
