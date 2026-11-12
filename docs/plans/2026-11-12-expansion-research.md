# Expansion research: Instagram, Kick, TikTok, and effects

Checked on 2026-11-12. These findings back the user's choices: Phase 14 adds Kick and Instagram Reels
(`docs/plans/2026-11-12-phase-14-kick-instagram.md`), TikTok is skipped, and effects become the
optional test 13m.

## Instagram (Meta API)
- **Cost and posting:**
  - The API is free.
  - It can post Reels (`media_type=REELS`).
  - Limit: 100 API-published posts per 24 h per account.
  - Needs an Instagram professional account (Creator or Business).
  - Source: developers.facebook.com/documentation/instagram-platform/content-publishing
- **Access:** Standard Access works for accounts that have a role on our own app. App Review is only
  needed to post for other people.
- **Upload:** "We cURL media used in publishing attempts, so the media must be hosted on a publicly
  accessible server." The resumable upload from a local file is "Only for apps that have implemented
  Facebook Login for Business". That needs the Instagram account linked to a Facebook Page.
- **Money in India:**
  - No per-view pay.
  - Gifts on Reels are available in India: 500 followers, $0.01 per Star. Instagram's share and the
    app-store fee are taken when the viewer buys Stars.
  - Bonuses are invite-only.
  - Source: help.instagram.com/738469380549477
- **Reach:** since 2024, Instagram doesn't recommend accounts that mostly repost content they didn't
  make or meaningfully change. When it finds a duplicate, it shows the original instead. Source:
  Engadget, on Adam Mosseri's announcement. There is no official threshold for "meaningful".

## Kick
- **Official API (docs.kick.com):** free OAuth. It covers channels, livestreams, chat, events and
  moderation. It has **no VOD or clip endpoints**.
- **VODs and clips with view counts:** come only from Kick's website API (unofficial, behind
  Cloudflare) or a paid third party (SocialFetch, 1 credit per call).
- **Download:** yt-dlp has `kick:vod` and `kick:clips`, but they break often:
  - #14444: HTTP 403;
  - #17764: slow since Sept 2026;
  - #17917: NOT_FOUND, fixed on Oct 26, 2026.

## TikTok from India
- **Ban:** banned in India since 29 Jun 2020. The government reaffirmed the ban in Aug 2025, and no
  order had restored the app as of Oct 2026.
- **Creator Rewards:**
  - Open only to creators "based in" the US, UK, Germany, Japan, South Korea, France, Mexico or
    Brazil, "and have an account registered there".
  - Only views from those countries count.
  - Also needs 18+, 10k followers and 100k views in 30 days.
  - Sources: TikTok Creator Academy, and support.tiktok.com ("Be based in one of the countries where
    the Creator Rewards Program is available").
- **PayPal or a VPN doesn't change this:**
  - Eligibility depends on where you live, not on the payout method.
  - Which payout methods appear depends on the account's region. TikTok sets that region when the
    account is created, and creators report it can't be changed afterwards.
  - Payout needs ID verification and a payout method in the eligible country. Faking those is
    misrepresentation, and the account and earnings are lost.
- **Posting API:** unaudited apps can post only as `SELF_ONLY` (private), for up to 5 users a day.
  Source: developers.tiktok.com content-sharing-guidelines.
- **Verdict:** there is no legitimate TikTok payout for a creator based in India. Skipped.

## Effects (flashes, B&W, AI effects)
- **Dost & Huang (2026)**, N=242, one 20-second talking-head clip, with an unedited control and cuts
  at three paces.
  - Intent to keep watching rose from 2.5 to about 4.0 out of 7 with overlapping jump cuts at a low
    or medium pace (one cut every 3–5 s).
  - At a high pace (one cut every 2 s) the score was only 2.9.
  - Limits: self-reported, not real watch time; one talking-head clip; cuts were tested, not effects.
- **Lang's research on TV viewers:** each cut or sudden movement grabs attention for a moment, but a
  high rate of them on dense footage overloads viewers.
- **TikTok Creative Codes:** text overlays that people read increase view time.
- **No data** on flashes or B&W.
- **Verdict:** 13i–13k already add moderate motion. Effects stay off, except as the optional A/B
  test 13m.
