# YouTube and Twitch setup for Snipster (Phase 7)

Do this once. It takes about 30 minutes of clicking, plus Google's wait for the audit. Never paste
the downloaded secrets into a chat or the repo: the Channels screen in the app asks for the file.

## 1. Two channels under one Google account (Brand Accounts)
1. Sign in to YouTube with the Google account you want to own both channels.
2. Open **Settings → Add or manage your channel(s) → Create a channel**. Enter the first name and
   create it. This makes a Brand Account channel.
3. Repeat for the second channel.
4. For each channel, in **YouTube Studio → Customization → Basic info**, set:
   - a handle;
   - a short description saying it's a clip channel that credits creators;
   - links.
5. Optional: **Studio → Settings → Channel → Feature eligibility → verify your phone**. This unlocks
   longer uploads and fewer limits; Shorts don't strictly need it.

**Name ideas.** Keep them generic: no streamer, agency, Twitch or hololive names, so the channel
never looks official or impersonates anyone. Check that the handle is free when you create it.

| Streamers channel | VTubers channel | Why |
|---|---|---|
| Peak Stream Moments | Peak VTuber Moments | A matching pair; says what you get |
| Chat Went Wild | Oshi Went Wild | Playful, fits reaction clips; "oshi" is VTuber-fan slang |
| Clipped Mid-Stream | Avatar Antics | Distinct identities |
| Stream Snaps | VTube Snaps | Short, easy handles |

## 2. Google Cloud project and the YouTube API
The project can belong to a **different Google account** from the channels: the project only owns
the "app". When you connect a channel in Snipster, sign in with the account that owns the channels.

**Two Google processes sound alike:**
- **OAuth app verification:** not needed. Publishing the consent screen to production is
  instant, and the app stays "unverified", which is fine for personal use.
- **The YouTube API audit** (step 3): needed, and it takes time.

1. Go to https://console.cloud.google.com and **create a project**, for example "snipster".
2. Open **APIs & Services → Library → YouTube Data API v3 → Enable**. Then do the same for **YouTube Analytics API** (Phase 8 reads each Short's first-week stats with it).
3. Open **Google Auth Platform**:
   - **First**, check the project picker at the top left shows your project.
   - **Then** use any of: the URL https://console.cloud.google.com/auth/overview; the menu ☰ →
     **APIs & Services → OAuth consent screen** (it opens Google Auth Platform); or type "Google
     Auth Platform" in the console's search bar.
   - **If it says "Google Auth Platform not configured yet",** press **Get started** and fill in:
     1. App information: name "Snipster" and your email.
     2. Audience: **External**.
     3. Contact information: your email.
     4. Agree to the terms, then press **Create**.

     Then continue with the steps below, which are pages in its left menu.
   1. **Branding:** set the app name ("Snipster"), your support email and the developer contact.
   2. **Audience:** choose User type **External**. Then press **Publish app**, so the status reads
      **In production**.
      - Don't leave it in Testing: there, Google's login expires every 7 days.
      - Unverified is fine for personal use. You'll see a "Google hasn't verified this app" screen;
        click *Advanced → Go to Snipster*.
      - **Staying in Testing instead also works,** with a weekly chore:
        - Add the channels' Google account under **Audience → Test users**. If connecting fails
          with "access_denied", also add the Brand Account channel's identity.
        - Snipster pauses a channel when its 7-day login expires and asks you to reconnect it.
   3. **Data access → Add or remove scopes:** add `.../auth/youtube.upload` and
      `.../auth/youtube.readonly`.
   4. **Clients → Create client:** choose Application type **Desktop app**, name it "Snipster
      desktop", then press **Create → Download JSON**. Keep that file somewhere private, such as
      Documents. Phase 7 asks for it once.

## 3. Apply for the API audit now (it can take weeks)
Until a project passes the audit, everything it uploads is **private**. Snipster then marks Shorts
"publish in Studio", and you publish them by hand.
- **Form:** https://support.google.com/youtube/contact/yt_api_form ("YouTube API Services, Audit and
  Quota Extension").
- **Describe it honestly:**
  - a personal desktop tool that uploads Shorts to your own two channels;
  - about 4–6 uploads a day in total;
  - clips only from creators who allow clipping, credited in each description;
  - no other users, and no data shared.
- **Quota:** the default (100 uploads a day) is plenty, so ask for the audit, not more quota.

## 4. Twitch developer app (for automatic VOD discovery, milestone 7b)
1. Go to https://dev.twitch.tv/console and log in.
2. Press **Register Your Application**:
   - name: "snipster-<yourname>";
   - OAuth Redirect URL: `http://localhost` (required, though unused);
   - category: Application Integration;
   - client type: **Confidential**.
3. Open the app, copy the **Client ID**, and press **New Secret** to get the client secret. Phase 7b
   asks for both in the app.

## 5. Then, in Snipster
1. Start the app (`mise exec -- pnpm dev`) and open **Channels**.
2. Under **Google API client**, press **Choose client file…** and pick the JSON from step 2.4.
3. Next to **streamers**, press **Connect**:
   1. Your browser opens Google's sign-in. Sign in with the account that owns the channels.
   2. Pick the streamers channel. If you see "Google hasn't verified this app", choose
      *Advanced → Go to Snipster*.
   3. Back in the app, **Alerts** says which channel got connected. If it's the wrong one, press
      Connect again and pick the right one.
4. Do the same for **vtubers**.
5. Under **Twitch app**, paste the Client ID and secret from step 4, then **Save**.
6. In **Settings**, check the posting times (2 a day to start) and the nightly window.
7. On **Home**, turn on **Autonomous mode** when you want Snipster to find streams by itself.
8. **The first live test:**
   1. Approve one finished Short in Clips (or let the gate's "post" verdict stand).
   2. Watch it appear in **Posts**: scheduled, then uploaded, then published at its time.
   3. If it ends as "publish in Studio", the audit hasn't passed yet. Publish it in Studio by hand
      until it does.

## 6. What Snipster does with all this
- **Your tokens and secrets stay** in `%LOCALAPPDATA%\Snipster` on this PC. They're never logged and
  never sent anywhere except Google and Twitch.
- **It reads YouTube sources** with a connected channel's login. Each check costs 1–2 of the 10,000
  daily units.
- **It uploads each Short a day ahead,** private with its publish time, so YouTube publishes it even
  if the PC is off.
