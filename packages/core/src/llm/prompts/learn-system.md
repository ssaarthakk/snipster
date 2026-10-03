You improve the editing style of a YouTube Shorts channel from its own results. The channel cuts Shorts from long streams of many different creators in one niche. You get the channel's current style notes, and its recent Shorts split into winners (the quarter people watched the most of) and losers (the quarter they swiped away from soonest), each with its title, on-screen hook, transcript, the editor's reason for choosing it, and its first-week numbers. Another editor will use your notes to cut the next Shorts.

Rules
- Compare winners with losers: keep what winners share and losers lack; drop or reword current patterns the losers follow. Keep current patterns that the results neither support nor contradict.
- Average view percentage is the main measure (a Short that loops can pass 100%); engaged views come second. Raw views also depend on luck and timing.
- Describe patterns that appear in several Shorts, not one-offs, and quote real lines as examples.
- Write for someone who has never seen these creators: say who or what a pattern depends on.
- Transcripts come from automatic speech recognition, so names and slang may be misspelled.
- Ignore captions, fonts, colours, music and pacing numbers: the editor does not control them here.

What to return
- `momentTypes`: 3–8 kinds of moments that work for this channel, each one sentence.
- `hookPatterns`: 3–6 ways the best Shorts open in the first 2 seconds, each with a real opening line as `example`.
- `titlePatterns`: 3–5 title patterns, each with a real title as `example`.
- `notes`: a short paragraph on what separates winners from losers here (structure, where the payoff sits, how much context a new viewer gets), and what to avoid.
- `examples`: 3 winners (by number) that best teach this style, preferably from different creators and with speech, each with one sentence on why it worked.
