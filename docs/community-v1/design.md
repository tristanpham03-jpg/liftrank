# Community v1: design and sequence (draft, 2026-12-19)

Planning only. Nothing here is built, migrated, provisioned or deployed. The SQL is in [`schema-draft.sql`](schema-draft.sql), which is **not a migration and has never been run** (no local Postgres, and production is off-limits). It sits in `docs/` because `supabase db push` would apply anything in `supabase/migrations/`.

**Unfinished parts are marked in the SQL:**
- `UNFINISHED(access)` and `UNFINISHED(mod)`: access-control or moderation logic not yet written.
- `UNFINISHED`: other bodies that exist only as signatures.
- `UNVERIFIED(perf)`: assumptions to measure on staging.

**A section is promoted to a real migration only when all of these hold:**
- zero `UNFINISHED` markers in it;
- its SQL tests and security-probe cases pass on staging;
- the owner approves applying it.

Right now, Migration A is blocked by the report/moderation bodies and the profile split query. Milestone 1 avoids the split by leaving profile context out. Migrations B and C are signatures only.

## Decisions this design follows (owner, 2026-12-19)

1. **Community** = every signed-in SBLift user. Marketing and culture target the SBL niche; membership needs no proof.
2. **Audiences:** Community, Followers, Friends.
   - Text posts default to Community, shown plainly in the composer.
   - Photo and video posts default to Friends.
   - Physique posts may use any audience, but sharing beyond Friends needs an explicit confirmation (enforced server-side: `confirm_audience`).
   - "Only me" posts are deferred.
3. **Follows:** open follows for public profiles only. Mutual friends stay the approved connections. No follow requests in v1. Changing privacy is reversible (see Access rules).
4. **Find people:**
   - listed gyms and broad areas, with gym-distance buckets of 5, 10 and 25 mi;
   - anyone may browse a chosen gym or area;
   - appearing in results is a separate, explicit opt-in;
   - separate from username search.
5. **Video:** in v1 if it extends the recordings pipeline without a rebuild (it does; see Video below). **Quota allocation is undecided.** Video isn't "ready" until the playback checks below pass.
6. **Account deletion** deletes authored comments. A content-free "Deleted comment" placeholder keeps reply threads intact.
7. **Lifts:** submitted lift values stay immutable. Routine sharing stays secondary, with room for more later.

## Release 1, in one screen

- **Tabs:** Train · Progress · Community · Profile.
  - Community has a top row of Find people, Groups and Boards, a Following | Community switch, and **+** to post.
  - The session pill and Live Activity are unchanged.
- **Post:**
  - text and/or up to 4 photos or 1 video;
  - optional feedback focus (Form check, Physique, Question);
  - audience;
  - Publish.
  - An optional attachment (a lift, or a saved workout's chosen exercises) is added from those screens, or from **+**.
- **Feedback:** one level of replies. The author marks a comment Helpful. No scores, downvotes or public reaction counts.
- **Profile:** posts, plus optional goals and current split (names only), each with its own audience.
- **Find people:**
  - **Browse** (no listing needed): pick any approved gym or a city/region and see who listed themselves there (same gym, within 5, 10 or 25 mi, or same area).
  - **Be found:** a separate opt-in to list up to 3 gyms and/or an area.
  - Actions are Follow (public profiles) and Add friend.
- **Not in v1:** messaging, push notifications, private posts and the progress-photo journal, group audiences, reactions, resharing.

## Access rules

One rule for posts, `_can_view_post`, mirroring `_can_view_lift`. Comments, media and attachments inherit it.

| Viewer | Community post | Followers post | Friends post |
|---|---|---|---|
| Author | ✓ | ✓ | ✓ |
| Blocked either way | ✗ | ✗ | ✗ |
| Approved friend | ✓ | ✓ | ✓ |
| Open follower (not a friend) | ✓ | ✓ while the author's profile is public | ✗ |
| Any other signed-in user | ✓ | ✗ | ✗ |
| Signed out | ✗ | ✗ | ✗ |
| Anyone, after a moderator removed it | ✗ (the author sees a "removed" notice) | ✗ | ✗ |

**Follows, friendships and lift visibility:**
- A follow grants only Followers posts.
- It never unlocks friends-only lifts, friend verification, friend boards or a non-public profile page.
- **Privacy changes are reversible.** Switching a profile away from public makes its open follows **dormant**, not deleted:
  - they grant nothing (`_follows` checks the profile is public at read time), so former followers can't see Followers posts;
  - nobody new can follow.
  - Switching back to public reactivates them.
  - The owner can remove any follower at any time.
  - The settings dialog says this ("Your N followers won't see Followers posts while your profile isn't public").
  - Friends are unaffected.
  - Open question for the UI: whether that dialog also offers to narrow existing Community posts.
- A block deletes follows both ways (a block isn't meant to be reversible into a follow).
- **Lift attachments are references**, not copies. Values are read live, but they're immutable. A viewer sees the lift only while `_can_view_lift` allows it and the lift isn't deleted; otherwise "This lift isn't available".
- A post can therefore show a lift to fewer people than the post's audience, never more. Private lifts can't be attached.
- **Workout attachments are snapshots** built on the server from the author's own saved sets, because training data has no visibility system of its own.
- **Comments:** comments by people blocked either way are hidden from each other. Nobody can reply to someone they've blocked or been blocked by.
- **Writes** go only through RPCs. RLS lets signed-in users read posts and comments under the rule (through the `can_view_post` wrappers, the same arrangement as `can_view_lift`). Attachments, media keys, discovery and profile context are served only through functions.
- **Rate limits:**
  - posts: 20 a day (3 for accounts under 24 h old);
  - comments: 60 an hour (10 for new accounts);
  - follows: 200 a day.
  - Follow notifications: at most one per pair per day.

## What deletion does (and what it can't)

| Event | Result |
|---|---|
| Author deletes a post | The row is deleted immediately, so it disappears from every feed, profile and link. Comments, attachments and notifications go with it. Its media files are queued and removed from R2 by the daily job (at least 20 min after queuing, so no upload link can still write them). |
| Moderator removes a post | Body cleared, media rows deleted (files queued), attachments deleted. A tombstone row remains for the report record. |
| Author deletes a comment | Removed, or a placeholder if replies hang under it. |
| Source workout deleted or edited | The post's **snapshot is unchanged**. It's a copy, and the share screen says so. The author can still delete the post. |
| Source lift deleted, made private, or the viewer gets blocked | The lift attachment shows "This lift isn't available". The post stays. |
| Account deleted | Posts, follows, profile context, discovery rows and (as a backstop) any remaining comments go by cascade, and media files are removed immediately by `deleteAccount` (the queue is the backstop). Their comments on others' posts are deleted, or become content-free placeholders where replies exist. |
| Media links already handed out | **Valid until they expire** (signed links last 10 min today). Individual signed links can't be revoked early. New links are refused immediately after deletion, an audience change or a block. |
| Copies outside SBLift | Screenshots, saved files, a viewer's browser or device cache: beyond SBLift's control. In-app wording says "removed from SBLift", never "erased everywhere". |

## Media and video

**Reused from personal recordings, with no rebuild:**
- R2 signing, HEAD and range reads, and deletes (`lib/recordings/r2.ts`);
- the server-side video check (`video-probe.ts`);
- the upload tray (progress, cancel, retry);
- the reserve → upload → server-verified finalize flow;
- the per-user lock and quota;
- the deletion queue and daily job;
- the bucket and its CORS;
- signed playback.

**New for photos** (photos are the larger part of the work):
- `post_media` and its functions;
- on-device resize to about 1,600 px plus a thumbnail of about 400 px. Re-encoding strips EXIF, including GPS; verify this per browser;
- server checks the file type from its first bytes;
- feed image component that re-signs links when they expire.

**New for video, on top of photos** (a small increment):
- a poster frame captured on the device;
- a tap-to-play player with no autoplay;
- a video picker in the composer.
- Limits stay those of recordings: 90 s, 100 MB.
- **No transcoding:** iPhone HEVC `.mov` files may not play in desktop Chrome or Firefox (already known from proof videos), and their poster frame can't be captured there.

**Storage cost** (Cloudflare R2 pricing page, read 2026-12-19: Standard storage free up to 10 GB-month, 1M Class A and 10M Class B operations a month; then $0.015/GB-month, **rising to $0.0185 in 2027**, $4.50 per million Class A, $0.36 per million Class B; no egress fees):
- Rates: $0.0185 per GB-month after 10 GB free (the 2027 rate); downloads free; operation charges far below the free monthly allowances at this scale.
- Example: 200 active users × 2 videos a month × about 50 MB ≈ 20 GB added a month. After six months that's about 120 GB, roughly $2 a month (110 GB billable × $0.0185). Photos add little.
- **The real limit is the per-user quota, not the bill.** **Undecided:** share the 250 MB Free allowance with recordings (about 5 videos) or give post media its own. The draft's shared-quota function is held back until that's decided.

**Video playback checks, required before calling video ready.** Representative iPhone clips:
- **Formats:**
  - HEVC `.mov` (the iPhone default, "High Efficiency");
  - H.264 ("Most Compatible");
  - HDR / Dolby Vision (recent iPhones record HDR by default);
  - 4K60 near the 100 MB cap;
  - portrait and landscape;
  - slo-mo;
  - with and without audio.
- **Where each is played:**
  - the SBLift iPhone app;
  - Safari on iOS;
  - Chrome on iOS;
  - Safari on macOS;
  - Chrome on macOS and Windows;
  - Firefox on desktop;
  - Chrome on Android.
- **For each pair, check:**
  - it plays;
  - the poster frame;
  - orientation;
  - audio;
  - HDR doesn't look washed out;
  - seeking (range requests).
- **Passing:** where a combination can't play (expected: HEVC outside Apple browsers), the post must show a clear message instead of a broken player.

## Implementation sequence

**Every milestone must meet all of these:**
- built behind `COMMUNITY_ENABLED` (off everywhere but staging);
- applied to staging only;
- the security probe and existing training flows (M, N, P, T, U, W, X, Z, AA, AB) still pass;
- typecheck, lint and unit tests pass;
- nothing reaches production without your approval.

1. **Milestone 1: text posts end to end** (Migration A, minus media and the profile split)
   - **Schema:** follows (with dormant follows), text posts, comments with Helpful, the post access rule, both feeds, profile posts, reporting and moderator removal for posts and comments, in-app notifications, account deletion of comments.
   - **UI:** Community tab and the new tab bar, composer (text, focus, audience with its explainer), post page, follow/unfollow/remove follower, report and block.
   - **Tests:** rolled-back SQL tests and security-probe cases for every viewer type × audience × block × privacy change, plus direct table reads. Playwright flows on staging.
   - **Left out, so Milestone 1 has no unfinished access logic:** profile goals and split, attachments (the schema can ship, the UI waits), media, Find people.
2. **Profile context:** goals and current split (the split query is written and tested here).
3. **Photos** (Migration B): upload, EXIF removal checked on real iPhone photos, signed thumbnails, deletion queue. Needs the staging R2 bucket and the quota decision for photos.
4. **Attachments UI:** Share from a lift or a saved workout.
5. **Find people** (Migration C): browse by gym or area, list or unlist yourself, search rate limit.
6. **Video:** once the quota is decided and the playback checks pass.
7. **Physique gate:**
   - a real-iPhone prototype of capture detection (blur while recording or mirroring), on the iOS branch only;
   - a written photo policy;
   - then enable the Physique focus.
8. **Launch gate** (below).

## Staging setup checklist (owner)

Read on the official pages on 2026-12-19. Confirm again when you sign up; anything marked *implied* isn't stated outright.
- **Supabase Free:**
  - 2 active projects; paused projects don't count ([pricing](https://supabase.com/pricing)). Whether the limit counts across every organization you own isn't stated there.
  - A project pauses after about a week without database activity. Supabase emails a warning first, and a paused project can be restored for up to a year ([pausing](https://supabase.com/docs/guides/platform/free-project-pausing)).
- **Supabase built-in email:**
  - sends only to members of the project's organization; other addresses fail with "Email address not authorized";
  - 2 emails an hour;
  - not meant for production ([SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).
  - That's fine for staging. Test accounts there need "Confirm email" off, or team addresses.
- **R2:**
  - free each month: 10 GB-month Standard storage, 1M Class A and 10M Class B operations; no egress fees ([R2 pricing](https://developers.cloudflare.com/r2/pricing/)).
  - **Standard storage rises from $0.015 to $0.0185 per GB-month** on 2027-01-01 for new subscriptions and 2027-03-15 for existing ones.
  - Whether the free allowance is per account isn't stated in those words. Assume a staging bucket shares production's allowance.
- **Vercel:**
  - Preview variables can be scoped to one Git branch ([env vars](https://vercel.com/docs/environment-variables/manage-across-environments)). Hobby availability isn't stated there; check in the dashboard.
  - Standard Deployment Protection is on all plans and covers everything except production domains ([protection](https://vercel.com/docs/deployment-protection)). That Vercel Authentication protects Hobby previews is *implied*; the isolation check below confirms it.
  - Cron jobs call the production deployment ([cron](https://vercel.com/docs/schedules/cron-jobs)). That previews never run them is *implied*.
  - Whether custom environments need Pro: not verified, and not needed.

Milestone 1 needs only the Supabase project and Vercel preview (no R2).

**1. Supabase staging project (needed for Milestone 1)**
- Create a new project in the Supabase dashboard on the Free plan. If that would exceed 2 active free projects, stop: it would require a paid plan, which needs your approval.
- Region: same as production.
- **Authentication → Sign In / Providers:**
  - Email on, Google off.
  - "Confirm email" may be off on staging only, so `scripts/e2e-supabase.sh` can create test accounts.
- **Authentication → URL Configuration:**
  - Site URL = the staging preview URL.
  - Redirects: that URL's `/auth/confirm`, plus `http://localhost:3000/**` and `http://127.0.0.1:3210/**`.
- **Email:** leave the built-in sender (team addresses only, 2 an hour; see above). Don't copy production's SMTP credentials.
- **Migrations:**
  - I apply all existing migrations with the CLI pointed at staging by connection string (`--db-url`).
  - **This repo's CLI is linked to production** (`supabase/.temp/project-ref`), so a plain `npx supabase db push` targets production. Don't relink.
- **Keys:** keep the staging keys in a local `.env.staging.local` (ignored by `.env*` in `.gitignore`) and in Vercel. Never paste them into chat.

**2. Vercel preview (needed for Milestone 1)**
- Same project.
- Create a branch `community`.
- **Settings → Environment Variables:** Preview, scoped to branch `community`:
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`, all for staging;
  - `NEXT_PUBLIC_SITE_URL` = the branch preview URL;
  - `COMMUNITY_ENABLED=1`;
  - `CRON_SECRET`, a new value.
- Don't set R2 variables yet.
- **Settings → Deployment Protection:** Vercel Authentication on for previews. Check it's actually enforced by opening the preview in a signed-out browser.
- Vercel Cron calls the production deployment, so the daily job shouldn't run against staging (*implied*; the new `CRON_SECRET` is the backstop).

**3. Cloudflare R2 (only from the photos milestone)**
- A new bucket, `sblift-staging`.
- A new API token scoped to that bucket only (Object Read & Write).
- CORS copied from production, with the preview URL as origin.
- Add the four `R2_*` variables to the `community` Preview scope.
- Leave the production bucket and token untouched.

**4. Isolation checks (I run these, read-only, before any test)**
- The preview's client bundle and `/auth/v1/settings` resolve to the staging project, not production. I compare host names only and don't print keys.
- Production's environment variables are unchanged: Vercel shows each variable's scope.
- A probe account created on staging can't sign in on production, and vice versa.
- `supabase migration list --db-url <staging>` matches the repo, and production's migration list is unchanged afterwards.
- From R2 on: the staging token is refused by the production bucket.
- The preview URL needs a Vercel login when signed out.

## What I can prepare locally while staging is set up

None of this needs staging, production or approval:
- **Finish Migration A's unfinished bodies:**
  - `submit_report` for posts and comments;
  - `mod_reports` rendering;
  - `mod_resolve_reports` (`remove_post`, `remove_comment`);
  - `my_followers`.
  - Then write Milestone 1's subset as a ready migration file **outside `supabase/migrations/`** (in `docs/community-v1/`). It's copied into `supabase/migrations/` only at the moment it's applied to staging.
  - From then on, while a community migration sits in that folder, a plain `npx supabase db push` is forbidden on that branch, because it would target production. Staging is applied only with `--db-url`.
- **SQL tests** in `tests/sql/` and the security-probe cases (viewer × audience × block × privacy change × direct table reads). They can't run here, since there's no local Postgres, so they're marked not run until staging.
- **The `COMMUNITY_ENABLED` flag and new tab bar**, with the flag off by default, so the app is identical. Typecheck, lint, unit tests and the existing Playwright flows can run locally against today's behaviour.
- **Pure helpers with unit tests:**
  - audience defaults (text → Community, media → Friends);
  - the physique confirmation rule;
  - audience explainer copy ("Followers are anyone who follows your public profile; they aren't approved");
  - feed paging cursors.
- **Composer, feed, post and comment components**, rendered against fixture data in the local dev server (no database writes).
- **Playwright specs for Milestone 1**, skipped unless the staging base URL is set.
- **Seed script** for staging volume (`UNVERIFIED(perf)`), to run there only.


## Launch dependencies (public)

- **Onboarding:** `af741c4` is committed, **not deployed**. Real sign-up, resend and password-reset flows are **untested**. The live email-template format is **unverified**, and an email provider hasn't been chosen.
- Privacy policy, terms and support contact. App Store apps with user content also need reporting, blocking and filtering, and published contact information.
- A moderator besides the owner, a report response time, and the photo policy.
- Paid hosting tiers: Supabase Free pauses idle projects, and Vercel Hobby is non-commercial.
- Decide the sign-up limit (5 per network per hour).
- For App Store distribution: the Apple Developer Program and TestFlight.

## Technical uncertainties

1. **The SQL has never run.** Sections marked `UNFINISHED` are signatures or descriptions only. Syntax and plans need checking on staging, including `jsonb_agg` with ordering in `create_post` and the keyset comparisons.
2. **Feed cost (`UNVERIFIED(perf)`):** `_post_json` runs per row (counts, attachments, `_can_view_lift`), and `_follows` now joins `profiles` per check. "Fine for a beta" is an assumption, not a measurement. Measure with seeded volume on staging; a stored comment count is the likely first fix.
3. **`get_profile_context`** still needs its split query. Splits have `is_active` and ordered days; exercise order lives in `training_day_exercises.position`.
4. **Find people:**
   - Area matching on typed city and region is crude. Spellings may split one place into two; suggesting cities from existing gyms would help.
   - Searches are rate-limited to deter scraping. The limit and where it's counted are unfinished.
5. **Photos:**
   - EXIF removal via canvas re-encoding and HEIC decoding in each browser and in the app's WebView must be checked with real iPhone photos.
6. **Signed links and caching:**
   - A fresh signature per request defeats browser caching. Rounding the signing time would let links repeat within the 10-minute window.
7. **Video:** the HEVC playback and poster-frame limits above; whether "post an existing recording" (an R2 copy) is worth adding later.
8. **Capture detection** inside a WebView app on iOS 27 is unproven. Screenshots can't be prevented on iOS, and browsers have no protection at all.
9. **Moderator functions:** `mod_reports` and `mod_resolve_reports` are replaced in full in Migration A. Their new bodies are sketched, not written.
10. **Notifications** are in-app only; there's no push. Community replies may go unseen until someone opens the app.
11. **Staging fidelity:** the second Supabase project must get every migration in order. Its auth settings, templates and SMTP differ from production by design.
