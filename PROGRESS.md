# SBLift (formerly LiftRank): Progress

_Last updated: 2026-11-29 · Done: Phases 1–7 + friend verification · **Deployed (unlisted) at https://liftrank-roan.vercel.app** · Finishing launch setup (see "Deployment status")_

## New person experience (2026-12-24): on staging, NOT live

- **Setup, last step ("Find your people"):** up to five Suggested people with Follow (hidden when there are none), a personal invite link instead of the plain sign-up address, Create a group, Done.
- **Community feed:** until your first post, a card on top asks how long you've lifted and what you're working on; closing it is remembered on the device for a year (a cookie the server sets). With no posts at all: "Be the first to post" and Invite friends. The composer opened from either asks the same question as its placeholder.
- **Invited people** used to skip gym, first lift and people. Now adding the friend, or "Not now", carries on with setup (`/f/[token]?new=1`, set only by `chooseUsername`).
- **Also:** following the only suggested person no longer empties the list under your finger (`suggested-people.tsx`, also on Find people). Invite texts (friends and groups) say "train together", not "who’s stronger". People who join through a group link still skip this last step.
- **Production has no Community posts yet**, so nobody is suggested there until someone with a public profile posts. No database changes.
- **Checked:** Flow AN (new), A, AD, AF, AK, AM, B, E, G, I on staging; empty screens looked at. **Not checked:** a real phone, dark mode.

## Pin-loaded and plate-loaded machines (2026-12-23): LIVE

- **What:** every machine now has both versions: 23 added exercises (91 → 114), including a plate-loaded lat pulldown. Existing exercises keep their name, history and board. Each version is its own exercise because the logged number differs (stack number vs all the plates). Smith and other cable exercises are unchanged.
- **How:** pairs live in `src/lib/exercise-loading.ts`; the added one shares the original's muscles, weekly volume and similar exercises, is listed right after it in a category, and is its first close alternative. The label "Machine" is now "Pin-loaded". Searching "pin loaded" or "plate loaded" works.
- **Also fixed:** the exercise picker says so when a search under a category finds nothing (it was blank); long names wrap instead of pushing the star off the screen.
- **Data:** `docs/community-v1/pin_plate.sql`, on staging and production as `20261224000300_pin_plate_loaded.sql`. No illustrations for the added ones.
- **Checked:** `pin_plate.test.sql`, `lib.test.ts`, Flows A, AD, E, K, M, N, P, Q, U, W on staging. Flows A and P were updated for the Community tabs. **Not checked:** signed-in production, a real phone.

## Likes and verified badges (2026-12-23): LIVE

- **Likes:** a heart on every post, in feeds and on the post. Anyone who can see a post can like it; nobody can list who did. One bell row per post ("Sam and 4 others liked your post"), new again at most once an hour. Never sent to phones. Settings → App → Likes turns the bell row off. No page revalidation on a like, so the feed doesn't move.
- **Verified badge:** a solid disc with a tick after the name on posts, comments, profiles, people lists and messages. Not on leaderboards, where a tick means a verified lift. A moderator gives or removes it at the bottom of a profile. Changing the visible name or username removes it (Settings says so).
- **How badges show:** `verified_people()` is loaded once by the app layout and shared through `VerifiedProvider`; meant for a short list (hundreds at most).
- **Data:** `docs/community-v1/likes_badges.sql`, applied to production as `20261224000100_likes_badges.sql` (staging got the author's-own-like count fix separately as `20261224000200`). No new keys.
- **Checked:** `likes_badges.test.sql`, `community.test.ts`, Flow AM, plus AD, AE, AF, AH, AI, AL, H, R on staging. **Not checked:** signed-in production, a real phone, the badge in dark mode.

## Notifications for friend requests, comments and follows (2026-12-23): LIVE

- **What:** friend requests and their acceptance (invite links too), new followers, comments on your post, replies to your comment. The name and what they did, never a comment's words. "Marked helpful" and lift notifications stay under the bell only.
- **Who is told:** the database, from the row already under the bell, so settings, blocks and post audiences apply. Taken back within 7 s: nothing is sent.
- **Limits, from one person to another:** requests, acceptances and follows once a day each; comments and replies six an hour. The rest wait under the bell. `push_log` remembers this even when the notification itself is deleted.
- **In the app:** one switch per device, now "Notifications on this device" (messages included), offered in the inbox and under the bell. New switches for New followers and Comments and replies; off means neither the bell nor the phone.
- **Data:** `docs/community-v1/push_activity.sql`, applied to staging and production as `20261223000100_push_activity.sql`. No new keys.
- **Checked:** `push_activity.test.sql`, `payload.test.ts`, Flow AL (all five actions through the app; one comment really delivered through Google to Chrome), AD, AI, D, F, H, R on staging. **Not checked:** a real iPhone or Android phone.

## Message notifications (2026-12-23): LIVE

- **What:** standard Web Push. On Android, computers, and iPhones where SBLift was added to the Home Screen from Safari. **Not in the installed iPhone app** (`ios-app/`): Apple allows push only with a paid developer account, and the app is signed with a free one. Settings there says how to get them instead. Don't add the push entitlement: it breaks free signing.
- **In the app:** an offer in the Messages inbox, and Settings → App → "Notifications on this device" (this device only, saved at once). Asked only on a tap.
- **What it says:** the sender's name and up to 140 characters. A request says only "Sent you a message request". Nothing for messages already read, unsent, declined or blocked. Sent after 7 s, so an open chat doesn't buzz.
- **How:** `public/sw.js` (notifications only, no caching), `lib/push/*`, `docs/community-v1/push.sql`. The database decides who is told, once per message. Addresses are limited to the real push services. Signing out forgets all of the account's devices.
- **Keys:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, different per environment; without both, nothing about notifications appears. Changing them turns notifications off for everyone.
- **Applied:** `20261222000800_push.sql` on staging and production; production has its own keys in Vercel.
- **Checked:** `push.test.sql`, `payload.test.ts`, Flow AL on staging, including a real delivery through Google to Chrome (`REAL_PUSH=1`). **Not checked:** a real iPhone or Android phone, and Apple's service.

## Messages (2026-12-23): LIVE

- **What:** `/community/messages`, from the icon beside the bell and from any profile. Friends write freely; anyone else sends one request that waits for Accept (or a reply). Declined: closed, and the sender only ever sees "waiting". Unsend, delete the chat for yourself, block, report. Text only.
- **Privacy:** only the two people can read a chat (row-level security and functions using `auth.uid()`). Moderators see only a reported message, never the chat. Messages are not end-to-end encrypted; don't claim it. Blocking hides the chat from both. Deleting an account deletes its chats for both people (Settings says so).
- **Limits:** 20 messages a minute; 15 new requests a day (3 on an account's first day).
- **How it updates:** an open chat asks every 5 s, the inbox every 15 s, the badge every 60 s, only while on screen. No phone notifications: none exist in the app yet.
- **Data:** `docs/community-v1/messages.sql`, applied to production as `20261222000500_messages.sql` (it includes the one-send-at-a-time lock, which staging got separately as `20261222000600`). It replaces the three report functions.
- **Checked:** `messages.test.sql`; `messages.test.ts`; Flows AI, AD, AG, H, R on staging. Checked in the iOS Simulator (Safari, on-screen keyboard): opens at the newest message, the field sits above the keyboard, the keyboard stays up between messages. **Not checked:** a real iPhone or the installed app.

## SBL near me (2026-12-23): LIVE

- **What:** `/community/near`, from Find people. Off until someone turns on "Show me here", then they pick what shows: their gym, or only its city. Groups: at this gym, elsewhere in the city, within 25 miles. "Look elsewhere" searches around another gym without changing yours.
- **Privacy:** never a phone location; only the approved gym on a public profile. Going private, blocking or switching off removes someone at once. City-only people never appear in gym or distance results (that would give the gym away). Distances only as 5/10/25 miles, measured from the gym being looked at. 120 searches an hour. Looking doesn't require being listed.
- **Data:** applied to staging and production as `20261222000400_near_me.sql`.
- **Checked:** `near_me.test.sql`; Flows AH, AF, AD, E on staging. Also fixed: the New post button was squashed at 320 px.

## Community message (2026-12-22): LIVE

- **What:** the first time someone opens the Community page on a device, one message: lift each other up, keep feedback kind and useful, don't screenshot or share other people's photos. A request, not protection; never claim screenshots are blocked. `components/community/community-welcome.tsx`, remembered in `localStorage`. Nowhere else in the app (owner's choice).
- Went live together with the photo-name removal; code only, no SQL.
- **Checked:** Flow AK, plus AD, AE, AI, AJ, H, R on staging. Other flows start with it already seen (`playwright.config.ts`).

## Photo privacy names: REMOVED at the owner's request (2026-12-22)

- The viewer's username across physique photos made posting feel policed. The code is taken out; photos show clean to whoever may see them, as before.
- Its SQL (`photo_privacy.sql`) never reached production and must not be applied. Staging had it, and got `20261222000700_photo_files_restore.sql`, which puts the original file rules back. Production needs no SQL.

## Finding people (2026-12-22): LIVE

- **What:** `/community/people` (search by username or any word of a name; Suggested), `/community/followers` (your followers and who you follow; remove a follower). Reached from the Community row and the follower count on your own profile. Nobody can open someone else's lists.
- **Suggested (owner's choice):** public profiles that post to Community, on by default, off in Settings → Profile. Never: you, friends, people you follow, blocks either way, anyone with a post removed by a moderator in the last 90 days. Order: most followers, then latest post.
- **Data:** `docs/community-v1/people.sql` (one setting `suggest_me`, read-only functions). Applied to staging and production as `20261222000200_find_people.sql`.
- **Checked:** `people.test.sql`; Flows AF, AD, AE, D, H, R on staging.

## 2026-12-22 Deleted account on another device: sign-in works again (LIVE)

- **Bug:** a deleted account's token stays valid for up to an hour. `/login` saw "signed in" and went Home; Home found no profile and went to `/login`, forever.
- **Now:** a signed-in visitor with no profile goes to `/login?ended=1`. There the proxy asks Auth and clears the session only on a definite answer (`user_not_found`, or the session is gone); outages and rate limits keep it. That page never redirects Home. Onboarding does the same.
- Tests: Flow AJ (staging) and `ended-session.test.ts`.

## Progress photos, the new profile and Compare (2026-12-22): LIVE

- **Approved design:** mock-up 1's profile (photo grid; tabs Photos, Posts, Lifts) with mock-up 2's Compare (two photos side by side, plus est. 1RM and weekly sets per muscle). Only with Community on; otherwise the profile is unchanged.
- **Data:** `docs/community-v1/progress.sql`: `progress_photos` (pose, date taken, audience; null = Only you, the default) and a private bucket `progress-photos` holding each photo and a 480 px copy (`-s`). One rule, `_can_view_progress_photo`, for the row and both files; a moderator only while a report is open. Beyond Friends needs an explicit yes. Applied to staging and production as `20261222000100_progress_photos.sql`; never edit it, any change is a new migration.
- **App:** `/photos/new`, `/u/<name>/photo/<id>`, `/photos/compare` (yours only), `/photos/file/…` (checks access on every request). `/community/u/<name>` now goes to the Posts tab. Account deletion, the daily job and moderation cover the new photos.
- **Compare's numbers:** the four weeks up to each photo (first four weeks of logging for someone who started around their first photo). Nothing is shown when the two overlap or one is empty. No sharing of the comparison yet.
- **Checked on staging:** `progress.test.sql` (owner, friend, follower, stranger, blocked, moderator, signed out, at every audience), Flows AD, AE, D, G, H, I, R, V; O, H, R with Community off; the daily job once with a leftover file. S and Y skipped (no recording storage on staging). Not checked on a real iPhone.
- **Released 2026-12-22:** migration applied to production first, then the code pushed to `main` as `d72956b`. Checked after: deployment Ready, `/login` loads, the photo pages send signed-out visitors to log in. Not checked: the signed-in screens on production, a real iPhone.

## 2026-12-21 Way back to Community from Friends, Groups and Boards

- With Community on, those three pages start with a row: Community (back), Friends, Groups, Boards (`PlacesNav`). It replaces Groups' Back link and the Groups button on Boards. Flow AD covers it at 320 px.

## 2026-12-21 Community is live in production (owner approved)

- Applied `20261221000100` and `20261221000200` to production, then set `COMMUNITY_ENABLED=1` (Production) and redeployed. Read-only checks after: RLS on for all four tables, `post-photos` bucket private, no Community function callable signed out, existing row counts unchanged.
- **To turn it off:** remove `COMMUNITY_ENABLED` from Production and redeploy. The tables can stay; the redesign stays on through `NEW_LOOK`.
- **Not checked:** picking photos (HEIC) on a real iPhone.

## 2026-12-21 Progress chart redrawn (staging; the redesign itself is live since 15:46)

- The owner's real data made the header chart a jagged black line on a heavy block. Now: a thinner curve that never passes the real values (monotone cubic), a light fading fill, ranges under the chart, one quiet pill style, and a scale of at least 25% of the best value so small dips look small.
- Only the header version (`field`) changed.

## 2026-12-21 Redesign goes live without Community (owner asked for it live)

- **`NEW_LOOK=1`** (server-only, read at build time too) turns on the redesign without Community; `newLook()` in `lib/community/flag.ts`. Community on always includes it. Where notes below say the layout is "behind COMMUNITY_ENABLED", it's now behind `newLook()`.
- **Tabs without Community:** Train · Progress · Boards · Friends · Profile. No Posts button or follower count on profiles.
- **Tests on staging with NEW_LOOK=1, Community off:** AB, B, D, H, M, M2, N, W, plus a run through every tab and a workout from Start to saved.
- **Community needs its database step first:** apply `20261221000100` and `20261221000200` to production, then set `COMMUNITY_ENABLED=1` and redeploy. A dry run lists exactly those two.
## 2026-12-22 One workout open on two devices keeps both sets of numbers (live since 16:15, commit `3a70feb` on main)

- **Before:** a save that met another device's newer copy overwrote it whole; End saved only what the ending device knew.
- **Now:** `saveDraft` never overwrites; it returns the other copy and the logger merges (`mergeDrafts` in `lib/session.ts`, a three-way merge per number against the last shared copy, kept as `synced`). Same set filled in on both: one device's whole set is kept (the one being typed on; on reopening, the server's), so no set is invented. Different exercises or left/right modes are never mixed: both are kept. Reopening with unsent changes merges too. End checks for the other device's changes first and asks for a look before saving. No schema change.
- "Updated from another device" no longer shows for this device's own slow save. After a merge it says "Saved, with changes from your other device".
- An open screen doesn't refresh by itself: it picks up the other device's sets at its next save, on End, or when reopened.
- **End could stick on "Saving…"** though the workout was saved (older bug, 1 in 45 on the previous code: the router never finished the page change). After 4 s it now loads the page directly.
- End and autosave take turns (`push`, `ending`), so tapping End mid-save no longer races it.
- Tests: unit tests incl. 3,000 random two-device cases checked on what End would save; Flows W4 (no false message), W5 (two sessions), W6 (stalled page change).
- Owner checked posting and deleting a photo on a real iPhone: works.

## 2026-12-21 Workout autosave: the last edit survives a reload during a save (live 2026-12-22, owner approved)

- **Bug (older than the redesign, also in production's code):** edit, autosave leaves, edit again, reload before the response arrives. The server was then one version ahead of the device's copy, so the newer device copy was dropped and the screen said "Saved". This was the occasional Flow W failure after `page.reload()`.
- **Fix, no schema change:** every edit stamps the draft with `edit: { by, n }` (which open logger, and its count). On load, `restoreLocal` in `lib/session.ts` keeps the device's copy when the server's copy is an earlier edit from the same logger. If another device saved last, the server's copy still wins. Drafts without a stamp behave as before.
- **Tests:** unit tests for `restoreLocal`; Flow W2 (save landed, response never arrived, reload) and W3 (another device saved in between).
- **Checks:** typecheck, lint, 161 unit tests; on staging Flow W 10/10, W2 and W3 5/5 each, M and M2 5/5 each. W2 fails on the old code (expected 9, got 8).
- **Second case, found in review:** leave the workout mid-save, come back, type again: the first screen's late save overwrote the newer number on the device and the server. A screen that was left no longer retries, schedules or writes over a newer copy (`left`, `sameEdit`). Flow W4 covers it; both W2 and this case failed on the old code.
- **Still open:** when a save conflicts, `saveDraft` retries and overwrites, so a delayed save from a closed page can replace another device's newer one unseen. The "Updated from another device" message can also show after this device's own slow save. Checking the `edit` stamp there would likely fix both.
- **Staging script in a fresh worktree** needs `.env.staging.local`, `supabase/.temp/project-ref` (the guard compares against it) and an `.env.local`, which can be empty: `hostedAdmin()` gives up without the file.

## 2026-12-21 Depth: icy header on Train and Progress, raised cards elsewhere (staging only, behind COMMUNITY_ENABLED)

- **Owner's pick from two mock-ups:** Train and Progress use the solid icy header with a white sheet over it; the workout screen and Profile use raised cards. The raised icy button is used on both. Community, Friends, Groups, Boards and Settings were never drawn; they got the raised cards too.
- **How it works (`globals.css`, "Depth"):** `.field` (header, with its own colours so anything on it stays readable) and `.sheet`. `comm:` = Community on. `flat:` and `.flush` now only apply inside `.sheet`; every other page is back to cards. This replaces the edge-to-edge lists described below.
- **Train:** day name in Archivo (wide), last seven days with the trained ones raised, Start first on the sheet. Sessions, My exercises and Change split are rows at the end.
- **Progress:** the exercise chart is the header (same picker, metrics, sides, ranges, scrubbing). "Welcome" only shows before the first workout.
- **Workout:** progress bar, pressed-in fields, and the rest timer as a dark bar showing how much rest is left. Start time is no longer shown here.
- **Profile:** your own top record shows its trend, from your lifts.
- **Removed (Community on):** the barbell and plate graphics (`plate-bar.tsx`, the logo's symbol, the record mark). The app icon still uses the plate.
- **Filler lines under page titles are gone. Not behind the flag:** this copy change reaches production when merged. "Groups are private…" moved next to the Create button.
- **Tests:** staging, Community on: AB, AD, B, D, E, G, H, I, M, N, Q, U, W. Community off: AB, M, O, P, Q, T, U, X, Z. M, Q and U now know both tab bars. No sideways scroll at 390 or 320 px.
- **Known bug, not from this change (saving code untouched):** Flow W fails about one run in five. If the page reloads while an autosave is still in flight, the server's version moves past the device copy's `base`, so `ActiveSession` drops the newer unsynced copy and the last edit is lost.
- **Not checked:** a real iPhone.

## 2026-12-21 One colour (icy blue), and Friends, Groups, Boards, Settings in the new look (staging only)

- **One colour for the app:** the colour picker in Settings is gone (owner's decision); Light / Dark stays. A colour someone saved before is ignored.
- **Two tokens** (`lib/looks.ts`): `accent-fill` #9BD8F9 for buttons, chips and badges, always with dark `accent-ink` on top; `accent` for text, icons and chart lines, #17648C in the light look and the icy blue in the dark one. Never put `accent-ink` on `accent`, or `accent-fill` on text.
- The purple, peach and pink glows are gone, including on share cards. The iPhone launch screen uses the new colours (`?v=2`, since it's cached for a year).
- **Not behind COMMUNITY_ENABLED,** on purpose: it's a brand choice for the whole app, so it reaches production when this branch is merged.
- **Friends, Groups, Boards, Settings, Notifications:** lists run edge to edge on phones (`.flush` / `flat:`, still only with Community on).
- **Not changed:** the app icons (navy) and the exercise drawings (a lavender highlight).

## 2026-12-21 Train, Progress and Profile join the new look (staging only, behind COMMUNITY_ENABLED)

- **How it's gated:** `flat:` (a Tailwind variant in `globals.css`: phones with `html[data-community]`) and `.flush` (a list or section that runs to both edges). With Community off neither applies, so production looks as before.
- **All phones, Community on:** the page takes the cards' colour and the coloured background glow is off in both looks.
- **Train:** days are underlined words instead of pills; lists and workout blocks run edge to edge. A workout shows a bar with one plate per set, loaded as sets are done (`LoadBar`).
- **Progress:** the four numbers sit in one band; next workout, volume, chart, improvements and history are full-width sections.
- **Profile:** `profile-head.tsx`: picture beside records / followers / friends, then name, bio, Posts and Share. Records are a grid joined by hairlines. Someone else's profile no longer lights up your own Profile tab.
- **Tests:** on staging, Flows AD, D, H with Community on; AA, AB, D, M–Q, T, U, W, X, Z with it off. No sideways scroll at 320 px on the three tabs.

## 2026-12-21 Community redesign and photos (staging only, behind COMMUNITY_ENABLED)

- **Layout:** phones get one plain sheet, edge to edge: posts divided by hairlines, photos full width, no cards or background glow. The feed switch is the page title (Community / Following); Friends, Groups and Boards are text links under it. The disabled "Find people" tile is gone until that exists. Post, composer and person pages share a compact title bar.
- **Tab bar (Community on):** docked, no highlight on Progress; the Profile tab is your picture, so the header no longer repeats it. The flag-off bar is unchanged.
- **Plate bar:** a post's bar gains a plate for each comment its author marked helpful (`plate-bar.tsx`).
- **Photos:** up to 4 per post, words optional, default audience Friends. Re-encoded on the device to 1,600 px (drops GPS and camera details). `docs/community-v1/photos.sql`: private bucket `post-photos` (Supabase Storage), `post_photos`, storage policies on the post's own rule. Applied to staging as `20261221000200`; NOT in `supabase/migrations/`.
- **No signed links:** measured on staging, a signed link still returned a deleted photo from the CDN cache whatever cache setting was used. Photos go through `/community/photo/…`, which checks access on every request and answers 304 when unchanged. Cost: photo traffic passes through Vercel.
- **Clean-up:** deleting a post or account, or a moderator removing a post, removes the files; the daily job removes unused ones after an hour.
- **Tests:** `photos.test.sql` (rolled back, staging), three unit tests, Flow AD (GPS gone, private, 404 after deletion; files gone after post deletion, moderator removal and account deletion). Daily job run once against staging: removed an aged unused photo, kept a fresh one. Flows O, R, T, Z also pass on a build with Community off (O and Z use the old tabs, so they only apply there).
- **Not checked:** photos picked on a real iPhone (HEIC), and photo loading speed on a real connection.

## 2026-12-21 Community staging is live (Supabase only); Milestone 1 tested there

- **Staging project:** `sblift-staging`, Free plan, same region as production. Keys are only in the git-ignored `.env.staging.local`. "Confirm email" on, Google off. The CLI stays linked to production; staging is always reached with `--db-url`.
- **Applied to staging only:** the 28 existing migrations, then `milestone1.sql` as version `20261221000100`, pushed from a temporary copy so the file isn't in `supabase/migrations/` (a plain `db push` would send it to production). When it's promoted, use `20261221000100_community_milestone1.sql`, unchanged. Any later change is a new migration.
- **Because `milestone1.sql` is now applied there,** `scripts/staging-sql-test.mjs` (which creates it from scratch) will fail with "already exists" on this project.
- **Fixed on first run:** two PL/pgSQL `if … case when … then` conditions in the rate limiter needed parentheses.
- **Checks run on staging:** SQL access tests pass, and five deliberate rule breaks were each caught. Browser flows AC, AD, B, D, E, G, H, I, R and V pass. Flow AD now also covers a moderator removing a post, and account deletion leaving a placeholder with other people's replies kept. Signed-in screens and the new tab bar viewed at phone width. All test accounts removed.
- **Preview:** GitHub branch `community` (pushed from `ui-refresh`; `main` untouched) deploys at `https://liftrank-git-community-tristanpham03-2144s-projects.vercel.app`.
  - Audit: production's Supabase URL, both keys, `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL` and the Google flag also apply to Preview, so **every other branch's preview uses the production database**. `community` overrides all six, plus `COMMUNITY_ENABLED=1`. `R2_*` is production-only, so video recordings are off there.
  - Verified: signed-out requests (branch alias, `/community`, the cron path, the deployment URL) redirect to Vercel login; the resolved variables name staging and not production; staging's Site URL and redirects point at the preview, "Confirm email" still on.
- **Not done:** cron check (24 hours after 2026-12-21), a signed-in look at the hosted preview, real email flows, feed performance with realistic data.

## 2026-12-19 Community Milestone 1, prepared locally (behind COMMUNITY_ENABLED; nothing applied, pushed or deployed)

- **Flag:** `COMMUNITY_ENABLED=1` turns on the Train · Progress · Community · Profile tab bar and the `/community` routes. Off (the default, and production): the proxy rewrites every `/community` path to the app's own not-found page (404, as before the routes existed), and the tabs, layout and notifications behave as before. `COMMUNITY_FIXTURES=1` uses labelled, in-memory development fixtures (refused on a Vercel production deployment). `/dev/community` previews the screens without sign-in.
- **Screens:** feeds (Following | Community, keyset paging), composer (feedback focus, audience with explainer, physique confirmation beyond Friends, server-made client id), post page (comments, one level of replies, Helpful, delete, report), person's posts with Follow, notifications for follows/comments/replies/Helpful. Moderation queue shows post and comment reports with Remove post / Remove comment. Profiles link to their posts (flag on only). Account deletion calls `prepare_community_deletion` whenever the database has it, whatever the flag says (a missing function is ignored), so a cascade never takes other people's replies.
- **SQL:** `docs/community-v1/milestone1.sql` (complete) and `milestone1.test.sql` (access-control and behaviour test, rolled back). Not executed at this point (run on staging 2026-12-21, above). Kept out of `supabase/migrations/`.
- **Staging guard:** `scripts/staging-guard.mjs` accepts only the allow-listed `SBLIFT_STAGING_REF` and refuses any ref matching production (the CLI link file, `.env.local`, `SBLIFT_PRODUCTION_REF`), refusing outright if it can't find a production ref. Used by `scripts/staging-sql-test.mjs`, `scripts/e2e-staging.sh` and Flow AD. `e2e-staging.sh` blanks every service variable the staging file doesn't set; a build with a fake staging file contained no production ref or host, and Next's loader keeps the blank values. It runs test-account cleanup on exit, guarded again. Staging keeps "Confirm email" on, like production: test accounts are created already confirmed, and real email flows get a separate manual pass.
- **Checks run:**
  - typecheck and lint: clean;
  - unit tests: 151/151, including the rule matrix, fixtures, cursor, flag and guard;
  - `next build`: compiles the four Community routes;
  - curl with the flag off: 404 on every `/community` path, `/friends` unchanged;
  - guard CLI against this machine's real production config: refused in every form tried;
  - Flow AD: skips without staging;
  - `/dev/community` checked in the browser at phone width: feeds, post and comments, and the composer's physique confirmation.
- **Not built yet:** the followers list with Remove follower (`my_followers` and `remove_follower` exist in SQL), the notice when making a profile non-public, and Find people. The flag-on tab bar hasn't been seen rendered (it needs a sign-in).
- **Not run:** the SQL (both files), `test:db` (skipped, no `TEST_DATABASE_URL`), Flow AD for real, existing Playwright flows (they need a Supabase target; production is off-limits), and the signed-in screens with fixtures (needs a sign-in, which only production offers today).

## 2026-12-19 Community v1: design and schema draft (planning only; nothing built, migrated or deployed)

- `docs/community-v1/design.md`: owner's decisions, release-1 scope, access rules, deletion behaviour, media and video costs, sequence, launch dependencies, uncertainties. `docs/community-v1/schema-draft.sql`: follows, posts, attachments (lift references through `_can_view_lift`; workout snapshots), comments, profile context, post media on R2 with the shared quota, Find people; **not a migration, never executed**. It's kept out of `supabase/migrations/` so `db push` can't apply it.
- Follows go dormant, not deleted, when a profile stops being public. Anyone may browse Find people by gym or area; being listed is a separate opt-in. The video quota is undecided; iPhone-video playback checks are required before video counts as ready. Unfinished SQL is marked `UNFINISHED`; performance assumptions are marked `UNVERIFIED(perf)`.
- Next: staging Supabase project plus a Vercel branch preview (owner; R2 isn't needed until photos), then Milestone 1, text posts end to end, behind `COMMUNITY_ENABLED`. The repo's Supabase CLI is linked to production: staging is applied with `--db-url` only.

## 2026-12-19 Onboarding reliability: emailed links, resend, reset (committed on `ui-refresh`; not pushed or deployed)

**App code, done locally:**
- `/auth/confirm` explains failed links (`lib/auth-links.ts`): expired or used → sign-in with "send a new link"; a sign-up link opened in another browser or app → "your email should now be confirmed: sign in", plus resend; reset links → Forgot password with the reason.
- "Send a new confirmation link" (`resendConfirmation`) on the sign-up success screen, after a sign-in refused for an unconfirmed email, and on failed-link pages. Same answer whether or not the email has an account; counts toward the per-IP sign-up limit (5/hour).
- `/reset-password` without a reset session explains itself and links to a new request.
- iPhone app (user agent `SBLiftApp/`): messages say links open in the browser, then come back and sign in; Google is never offered or accepted.
- Checks: typecheck, lint, 124 unit tests; Flow AC (failed links, creates no accounts) on local dev: 2 passed.

**Production configuration (checked read-only, or still needing approval):**
- Verified: Confirm email on; Google off in Supabase and in the env flag; the redirect allow-list accepts `/auth/confirm` (the October `/?code=` fallback is fixed); expired links arrive as `?error_code=otp_expired`; the live site gave one "expired or already used" message for every failure.
- Unverified: the live email templates (the code requests PKCE links, which only finish in the browser that asked; whether the token-hash template from SUPABASE_SETUP.md was ever pasted in is unknown), OTP expiry, email rate limits, SMTP deliverability.
- Needs approval: token-hash templates (`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding` for Confirm signup; `…&type=recovery&next=/reset-password` for Reset password); Universal Links (paid Apple team + `APPLE_TEAM_ID`); email provider; a higher per-IP sign-up limit (migration); enabling Google (web only).

**Untested (each writes to production or sends email):** real sign-up and confirmation, resend, password reset, sign-in of an unconfirmed account, all on web and in the app. Expected but unproven: a PKCE sign-up link opened in another browser still confirms the email.

## 2026-12-19 Data export, set types, optional rest timer

- Researched what popular lifting apps share that SBLift lacks; the owner picked set types, data export, and an optional rest timer.
- Export (no schema change): Settings → Account → Your data. `settings/export/route.ts` (`?kind=workouts|lifts`) reads your own rows through RLS in 1,000-row pages (PostgREST's cap), formats with `lib/export-csv.ts` (formula-looking text gets a leading apostrophe; UTF-8 BOM; CRLF). In the iPhone app the file goes to the share sheet (`nativeShareFile`), in a browser it downloads. Flow AA passed on local dev.
- Set types + rest timer need migration 0028 (`20261219000100_set_types_rest_timer.sql`, applied to hosted 2026-12-19 with the owner's OK): `training_sets.set_type` (normal/warmup/drop/failure), a trigger that keeps warm-ups unranked on every write, `finish_training_session` reads an optional `type`, `submit_training_set` refuses warm-ups, `user_settings.rest_timer_seconds` (null = off).
  - Logger: tap a set's number → Normal / Warm-up / Drop set / To failure. Warm-ups show "W"; other sets are numbered among themselves and pair with the same kind of set last time (`setLabels`, `pairWithPrevious`). Warm-ups get no change tag and are left out of Progress, weekly volume, Training Buddy tips and the submit-from-training list. Drop and failure are labels and count normally.
  - Rest timer: Settings → Training (Off by default). After each set: countdown with −15 / +15 / Skip, a haptic and "Rest's up" when it ends; off = the old "since last set" clock. Not on the Lock Screen yet (Live Activity still shows time since last set), and no alert while the app is in the background.
  - Code that reads `set_type` must deploy after the migration (now applied). Flows AB, Z, AA, M, N, P, T, U, W, X, H, Q passed on local dev against hosted (15 tests), AB and M again after the intro-text fix.

## 2026-12-18 What improved, in words; pill steps aside for pinned buttons

- The green ↑ is replaced by a change tag: a green "+10 lb" / "+1 rep" chip, with any drop in plain grey ("−2 reps"). `setImprovement` in `lib/training.ts` decides: shown when the set is heavier than the same set last time, or a better set overall (`beatsPrevious`); bodyweight: more reps. `components/training/change-tag.tsx` renders it.
- Live logger: the tag sits on a line under the set row (the row grid has no spare width). Saved workout (`training/sessions/[id]`): after the set, compared with the previous earlier day via `previousFor(..., session.local_date)`.
- Bug found by flow T (also on prod): the floating session pill covered pinned bottom buttons (Submit lift, Save settings, video selection bar). Those bars now carry `.bottom-action`, and `body:has(.bottom-action) .session-pill` hides the pill. Short forms without a pinned bar (New group) still need a scroll to bring their button above the pill; flow T now scrolls there.
- Checks: typecheck, lint, 116 unit tests; flows Z, M, N, P, T, W, X, H on local dev: 9 passed.
## 2026-12-17 Workout: improved-set arrow, floating current session: branch `ui-refresh`
- A green ↑ pops into the reps field when a set beats the same set last time: higher estimated 1RM for loaded lifts (more weight, or more reps at the weight), more reps for bodyweight; equal is not better. `beatsPrevious` in `lib/training.ts`, unit-tested.
- Floating "current session" pill above the tab bar on every page but the workout itself (bottom-right on desktop): day name, time since Start, sets done, Resume. Seeded by the app layout (one extra query, the active session), kept current by the workout screen (`lib/current-session.ts`), cleared on End/Discard and when the app returns to the foreground after the session ended elsewhere. Steps aside for the keyboard like the set timer. Pages get extra bottom padding while it shows.
- Checked: typecheck, lint, 115 unit; new Playwright flow Z (arrow, pill on soft and hard navigation, tap to resume, gone after End), plus flows M, M2, N, P, T, W, X locally: 8 passed, 4 skipped (iOS/WebKit setups). Not on a real iPhone yet.
- Palette experiments (`design-previews/palette-*.html`): the owner keeps the current colours.

## 2026-12-12 UI pass 2: branch `ui-refresh`
- Segmented controls share one sliding pill (`Glider` in `components/ui/motion.tsx`, `.glide` in CSS): Settings tabs and choices, Boards scope and Submit-lift mode (`TabLinks`, now a client component that moves on tap before the page arrives), Progress week, chart metric/side/range, lb/kg. Reduced motion snaps.
- Reactions: 44 px targets, emoji pops when added. Favorite star pops.
- Fix from pass 1: `Settled` no longer leaves `aria-busy` on for finished rows.
- Checked: typecheck, lint, 114 unit; full Playwright locally: 29 passed, 14 skipped, 1 failed (flow O, dev-server only; passes on a production build of the branch).
- Open question for the owner: Boards has a "Groups" header link and a "Groups" scope tab.

## 2026-12-12 UI pass 1 (the nine tips across the app): branch `ui-refresh`
- Primitives: `components/ui/motion.tsx` (`SwapIcon` blur crossfade, `usePulse`, `morph`/`morphBack` expand-in-place via View Transitions), `components/ui/menu-styles.ts`, CSS `pulse-ok`, `reveal-mask`, `menu-pop`, `swap-icon`, page dims while a menu is open; all with reduced-motion fallbacks.
- Doherty: friend requests (search, Friends rows, profile, notifications), unblock and library delete update instantly and roll back with an inline error; pending states carry `aria-busy`.
- Pulse: Settings saved pill (auto-clears), routine updated / alternative added in a workout, library saved/deleted, session-saved card (mask reveal + pulsing check, staggered PR prompts). Copy/share icons crossfade.
- Fitts/Hick: every dropdown menu has 44 px rows grouped by hairlines (no items removed); End and session options are 44 px.
- Every `window.confirm` replaced by the in-app confirmation (delete lift/set/day/group, leave group, remove/block friend, member actions, moderation).
- Not done: page-level rubber band (kept off on purpose, see 2e70a56); route-level shared-element transitions.
- Checked: typecheck, lint, 114 unit tests; full Playwright suite locally (R2 stand-in): 26 passed, 14 skipped (need other setups), 4 failed; 3 fixed (tests treated optimistic UI as server-confirmed), flow O fails only on the dev server and passes on a production build of the branch and on production.

## 2026-12-11 Video library: branch `ui-refresh`
- `/recordings`: every recording grouped by the workout it came from (its own session, else its set's session; otherwise "Other videos" by day), newest first, pages of 36. Not in the tab bar: reached from the profile (clapperboard icon), Settings → App → Video storage, and a workout's page ("N videos from this workout").
- Tap to watch (one signed link, on demand). Select mode: per-workout "Select all", then Save or Delete (one confirmation with the count and space freed; `deleteRecordings`, up to 50 per call, reuses `delete_recording`/`cancel_recording`; no migration).
- Save: the iPhone app's new `SBLiftNative.saveVideos` downloads and adds to Photos (add-only access, `NSPhotoLibraryAddUsageDescription`; iOS branch only; older app builds get "Update the SBLift app"). A phone browser fetches the files and then opens the share sheet ("Save N Videos", up to 10). A computer downloads them (`presignPlayback` with an attachment disposition).
- Checked: typecheck, lint, 114 unit tests (grouping and file names), Flow Y plus Flows S, M, U against the R2 stand-in (8 passed), iOS simulator build. Not checked: saving to Photos on a real iPhone, and real R2's CORS for the phone-browser fetch from production (R2 allows GET from the site, per docs/recordings-plan.md).

## 2026-12-11 Owner's list: set timer, save-to-routine, gym duplicates, settings tabs, records, motion: branch `ui-refresh`

- Set timer: a pill above the tab bar counts up from when the last set got weight and reps (`draft.lastSetAt`, set in the draft update so it survives reloads and devices). Hidden while typing. One-time explainer (tip key `intro:set-timer`, reuses `dismiss_training_tip`). Live Activity: `lastSetAt` in the content state; Lock Screen and expanded island show "m:ss since last set" with a system timer. Native builds (simulator), not tested on a phone.
- "Save to routine" bar moved to the top of the workout, shown as soon as the exercises differ from the routine.
- Gym duplicates (migration `20261211000200_gym_duplicates.sql`, no extensions): normalized name key + character-pair similarity. Fuzzy `search_gyms`, `similar_gyms` ("Is it one of these?" before adding), `submit_gym` reuses same-key gyms and follows merges, moderator `mod_similar_gyms` + `mod_merge_gym` (moves profiles, memberships, lifts, equipment; duplicate kept as rejected with `merged_into`). Applied to hosted 2026-12-11. Checked on hosted with throwaway users (15/15: fuzzy search, lookalikes, same-key reuse, non-moderator refused, merge into pending refused, merge moves primary gym and membership, duplicate kept as rejected, re-adding lands on the original; users and gyms removed). The SQL/DB test files still haven't run (no local Postgres).
- Settings: four tabs (Profile, Training, App, Account), `?tab=` opens one; Save appears only with unsaved changes. E2E specs point at the right tab.
- Profile records: top record as a hero with crown chip and mark watermark; the rest as a two-column tile grid; on your own profile, each shows its best friends/group board place.
- Motion: first-ever "Welcome, name" flows in letter by letter (once per device); a finished set's number becomes a green badge that pops in. Reduced motion: fades only.

## 2026-12-11 Catalog: cable supination, TNF reverse curl, cuffed lateral, standing crunch (migration applied, deployed `46d7887`)

- Migration `20261211000100_cable_supination_tnf_cuffed.sql` (catalog only): Bicep Supination becomes cable (stack); new TNF Reverse Curl (forearms), Cuffed Cable Lateral Raise (side delts, left/right), Standing Cable Crunch (abs), with aliases.
- Muscle tags, volume weights and similar-exercise pairs added in code; unit tests cover the catalog through 0026.
- Migration applied by the owner; code deployed to main as `46d7887`.

## 2026-12-11 Impeccable layout pass: branch `ui-refresh` (deployed `1b8409f`)

- PRODUCT.md added (Impeccable product context). Critique snapshots in `.impeccable/critique/`.
- Workout: header shows "N of M sets" instead of "Active session"; day name no longer uppercase; the side rail on exercise cards is gone; empty set fields are drawn hollow (dashed, no fill) so last time's grey numbers don't read as logged; the next set to do is tinted with its number in the accent (`data-next`, `aria-current="step"`).
- Training: the small header "Start" is gone; the full-width "Start <day>" is the one start button.
- Home: Weekly volume now leads the panels, then Sets per week, then Consistency (skeleton matches).
- Weekly volume bars are plain bars again (plate slices removed).
- Audit fixes: text-field focus uses the look's own ink (was white, invisible in the light look); set-field placeholders use `fg-3` (passes 4.5:1 in both looks); L/R, Notes, ⋯ and −/+ Set are full 44px targets; Home stat definitions are a visible line, not `title` tooltips; `pearl-text` is solid (no gradient text); new tokens `on-success`, `on-warning`, `scrim` replace hard-coded hex in components; reduced motion fades entrances and keeps colour/opacity transitions instead of a global 0.01ms kill. Detector: 0 findings.

## 2026-12-09 Consistency month calendar, plate-mark app icon (deployed)

- Consistency is a compact month calendar (Monday first, trained days filled, today ringed, arrows back to the first month trained); `ConsistencyCalendar` replaces the 12-week grid. Sets-per-week chart is shorter.
- App icon redrawn: white plate mark on navy (`src/app/icon.png`, `apple-icon.png`, `public/icons/*`, and the iPhone AppIcon on the branch; the phone build is reinstalled).

## 2026-12-09 Clearer numbers, Home "Up next", plate details: branch `ui-refresh` (deployed `b203223`, no migration)

- Weekly volume: "N sets logged so far"; this week is compared with last week up to the same weekday (`lastWeekSoFar`), never a whole week; group numbers are labelled as muscle credit. Overview counts a left + right pair as one set; "Days" is "Training days". Sets-per-week average covers finished weeks from the first logged one. The progression chart opens on the side trained most recently.
- Home: smaller welcome, "Up next" card (session in progress, or the next split day picked as Training picks it), empty activity collapses to one line, stats/consistency/weekly chart unboxed.
- Plates: plate logo (header, sidebar, web launch screen; logo links to Home), plate-face PR badge on the exercise page, volume drawn as plate slices. Home-screen app icon PNGs unchanged.
- Polish: square consistency cells with weekday/month labels, slimmer weekly bars with the current week in the accent, sidebar 216 px with one selected signal.

## 2026-12-08 Light-look fixes: menus, exercise page, progression chart (deployed)

- Sheets, menus, pickers and confirm dialogs use `--color-sheet` / `--color-menu` (set per look in `lib/looks.ts`) instead of hard-coded dark navy, so they're legible in the light look.
- Exercise page: subtitle removed; best card, trend line, history dates and the Best badge use the accent.
- Progress chart: accent line and fill, value gutter, Best marker, change with %, tap/drag to read a day, summary row (Best, Days logged, Best on).
- The iPhone build (light launch screen, opens on Home) is installed on the owner's phone; native changes stay on the branch.

## 2026-12-08 Volume by real muscle groups, sets drill-down, Progress becomes Home: branch `ui-refresh` (deployed `a8ed4f2`; migration `…20261208000100` APPLIED by the owner)

- Volume counts every exercise, not just isolations. Each exercise has weights in `src/lib/exercise-volume.ts`: 1 for a main mover, ½ for a helper. A set counts once per group, at its highest weight, and a left/right set counts ½.
- The back groups are Upper lats, Lower lats, Traps, Rear delts and Erectors. Close-grip lat work biases the upper lats; wide or regular grip biases the lower lats. SLDL counts 1 for erectors; sagittal rows count ½ for rear delts; wide-grip rows count rear delts and traps; Kelso counts traps; shoulder press is 1 front delt + ½ side delt.
- New exercise: Top-Half Shoulder Press (front delts only). Migration `20261208000100_top_half_shoulder_press.sql` applied by the owner on 2026-12-08.
- Tapping a muscle lists the exercises behind its number ("Name · N sets × ½ · total").
- Volume is removed from Training and kept on Progress.
- Progress is now the Home tab (route stays `/progress`; `/home` redirects there). It has a "Welcome, name" heading and an Activity box showing PRs from the last day, or "No new activity". Sign-in, `/`, the manifest and the iPhone start URL now go to `/progress`.

## 2026-12-08 Live Activity sets update immediately (deployed)

- The Lock Screen / Dynamic Island update was sent 400 ms after a set was logged; locking the phone straight away suspended the page first, so the count lagged until the app was reopened. Now sent immediately, and again when the app goes to the background (`active-session.tsx`).

## 2026-12-08 Weekly muscle volume, richer Progress, light look with accent colours: branch `ui-refresh` (NOT deployed, awaiting approval)

- **Weekly volume (Training and Progress):** sets per muscle group (Chest, Back, Shoulders, Arms, Legs, Core) for this week or last, the change from the week before, and a tap to open each group's muscles. Only exercises that train a muscle directly count, one set each (2 sets of leg extensions = 2 quad sets; bench adds chest, not triceps); a group counts a set once; a left/right pair is one set. Logic in `lib/muscle-volume.ts`, UI in `components/training/muscle-volume.tsx`. No new query on Training.
- **Progress:** adds Consistency (12-week grid, week streak), Sets per week (8 weeks) and the weekly volume breakdown.
- **Appearance:** a light look whose background, cards, lines and text are muted tints of an accent colour (13 accents: Sage, Forest, Ocean, Navy, Cobalt, Slate, Violet, Plum, Rose, Coral, Terracotta, Espresso, Graphite), plus the original dark look. Settings → Appearance (this device), or `?look=light|dark&accent=<id>`. **Defaults: `DEFAULT_LOOK` / `DEFAULT_ACCENT` in `src/lib/looks.ts` (light + navy).** iPhone app: status bar text follows the look. Saved per device (syncing across devices would need a `user_settings` column: a migration).
- **Tests:** unit 108; Flow X (seeded sets → exact numbers, drill-down, last week, appearance switching and persistence). Flows M, M2, O, W pass with the light look as default.

## 2026-11-29 iPhone app website integration DEPLOYED (`5afb7e7`); native app stays on branch `ios-app`

- **Deployed with the owner's approval:** only the website side of `ios-app` (bridge helpers, Live Activity sync/reconcile, AASA route, the app-only `/` → `/login` proxy rule, lint/typecheck/Vercel excludes, docs). `ios-app/` itself is not on main.
- **Before pushing:** Flow T in WebKit 10/10 (the earlier one-off failure did not reproduce), 0 stalls; typecheck, lint, unit 101/101 on main.
- **After deploying:** Vercel build succeeded; `/`, `/login`, `/signup` 200; protected pages redirect to sign-in; `/dev/native` and the AASA file 404 (no `APPLE_TEAM_ID`); the app user agent on `/` goes to `/login`, browsers still get the landing page; no `window.Capacitor` and no console errors in a browser.
- **Hosted suite against production:** 24 passed, 15 skipped (opt-in), 2 failed:
  - Flow U3 (delete a completed workout): intermittent, passed on rerun.
  - Flow R: every proxied 404 on Vercel has status 404, the not-found page and the `x-robots-tag: noindex` header, but not the `<meta name="robots">` tag the test also expects; passes on a local production build of the same code. The 404 rewrite code is unchanged since `1b19726`, so this is a Vercel-vs-local difference, not this deploy. Crawlers honour the header. Follow-up: assert the header or the tag in Flow R.
- **iPhone:** a Debug build signed with the owner's development team installed and launched on the owner's iPhone 17 Pro. Not on TestFlight or the App Store.

## 2026-11-29 Workout Live Activity (iPhone app), branch `ios-app` (website side deployed 2026-11-29; native not merged)

- **What:** an ActivityKit Live Activity for the active workout on the Lock Screen and in the Dynamic Island.
  - Native: widget extension `SBLiftWidgets` (`app.sblift.ios.widgets`, iOS 16.2+) plus the `SBLiftLiveActivity` Capacitor plugin.
  - Shows the workout name, a system-drawn elapsed timer (from the real start), the current exercise, sets done/total and a progress bar.
  - Tapping it opens the active workout. No push, no notifications, no new permission.
- **Website (additive):**
  - `src/lib/live-activity.ts`: `workoutProgress` plus bridge calls (nothing happens in browsers).
  - `active-session.tsx`: syncs on start, on a completed set and on an exercise change; ends on save or discard.
  - `LiveActivityKeeper` in the app shell: on open or foreground, ends activities whose session ended elsewhere.
  - `activeSessionId` server action.
- **Simulator results:** start, Dynamic Island (compact and expanded), Lock Screen, set updates, tap to open, force-quit then relaunch (same activity, no duplicate), save, discard, ended elsewhere then reconciled, and turned off in Settings all worked.
- **Tests:** 8 new unit tests (101 total).
- **Limits and device-only checks:** in `docs/ios-app.md` → Live Activity.

## 2026-11-24 iPhone app (Capacitor), branch `ios-app` (website side deployed 2026-11-29; native not merged)

- **What:** `ios-app/`, a Capacitor 8 shell (bundle ID `app.sblift.ios`) that loads the site. Guide, test results and limitations: `docs/ios-app.md`. Plan: `docs/ios-capacitor-plan.md`.
- **Native side:**
  - launch screen and launch cover until the first page loads; offline page that retries;
  - navigation pinned to the site; edge-swipe back; `sblift://` links;
  - Universal Links (Release only, needs a paid team); background grace period;
  - `SBLiftNative.shareFile`; permissions text; privacy manifest; temporary icon from the existing mark.
- **Website changes (additive, browsers unchanged):**
  - `src/lib/native.ts`: haptics on + Set, workout saved or failed, and upload done; native share for links and images in the app;
  - `/.well-known/apple-app-site-association`: a 404 until `APPLE_TEAM_ID` is set;
  - proxy: the app's signed-out `/` goes to `/login`, except `/?deleted=1`;
  - `/dev/native` checks page (dev only);
  - `ios-app/` excluded from lint, typecheck and the Vercel upload.
- **Simulator (iPhone 18 Pro, iOS 27.2):** sign-in, persistence, onboarding, workout, background and force-quit recovery, real R2 upload, playback and delete, share sheets, haptic bridge, swipe-back, links, offline, sign-out and account deletion all worked (details in `docs/ios-app.md`). Two throwaway accounts (`iosa_*`), both removed.
- **Fixed during testing:**
  - `allowNavigation` needs hostnames (with a port, the app sent pages to Safari);
  - the offline page's status line never showed (`var status` is `window.status`);
  - `/dev/native` hydration mismatch.
- **Needs the owner:** a physical iPhone run (free Apple ID is enough); the Developer Program for TestFlight; then `APPLE_TEAM_ID` in Vercel for Universal Links (production change; approval needed).

## 2026-11-23 Pre-launch security audit (migration `…2400` APPLIED with the owner's approval; deployed)

- **0024 applied:**
  - **Process:** dry run (only 0024 pending), then a fingerprint of 48 tables and function grants, then push. All identical afterwards; `auth_attempts` is new and empty.
  - **Checks:** direct analytics inserts revoked; `log_event` for signed-in users; throttle functions service-role only; every definer function still has `search_path=""`.
- **Verification after applying:** unit 88/88; hosted suite 26 passed + Flow V 3/3 (V3: the 11th wrong password is refused, and so is the correct one until the window passes); probe 131/131; 0 stalls. Test rows in `auth_attempts` cleared.


- **Report:** `docs/security-audit-2026-11-23.md`.
- **Severity:** 0 Critical/High, 3 Medium, 6 Low, 2 Info. No cross-user data access anywhere (probe 131/131, owner footprint byte-identical).
- **Fixed in code:**
  - open redirect after sign-in (`safeNext`, confirmed on the deployed code, Flow V1);
  - common-password blocklist;
  - constant-time cron secret check;
  - session filter uses the database id.
- **Waiting for migration 0024:** login and sign-up throttling (`auth_attempts`, service-role functions; app fails open) and analytics via a validated, capped, rate-limited `log_event` (direct inserts revoked). Rolled-back SQL test passes.
- **Also on this branch:** templates use one sternal-chest slot per day (Pec Deck default; flat presses and fly as swaps), per the owner.
- **Tests:** unit 88/88; hosted suite 25 passed (Flow V1/V2 included; V3 waits for 0024); iPhone 8/8; 0 stalls; bucket empty.

## 2026-11-23 Approved default templates and Similar Exercises corrections (DEPLOYED, `4004231`)

- **Deployed:** `training-quality` fast-forwarded into main (bug fixes, My Exercises groups, accents, upload verify change, templates, Similar Exercises).
- **Production checks** (owner's session, read-only, nothing imported or started):
  - Change split lists saved splits first, and the templates without FBEOD; U/L offers 2× / 3× / Rotate.
  - Lat Pulldown's Similar Exercises show Pull-Up as close, and the close-grip pulldown and lat row as related ("Train both").
  - My Exercises shows muscle chips and collapsible sections; the Training header wraps, with past performance in lavender.
  - No console errors.
- **Signed out and data:**
  - Sign-in redirects and real 404s are unchanged; the iPhone web-app tag is present.
  - Owner data unchanged: 3 splits, 15 sessions, 388 sets.


- **Templates** (`src/lib/training.ts`), following the owner's rules (`docs/training-quality-review.md`):
  - **Rules applied:** every back day has a wide-grip (frontal) lat pulldown, a wide-grip or T-bar row, and a close-grip row or pulldown, with Kelso instead of rear-delt flys. Triceps are a cable extension plus a JM press. Biceps are a recline curl plus a reverse cable curl. The hinge is the stiff-leg deadlift.
  - **Sets:** 2 per exercise everywhere.
  - **Full Body:** one day, every muscle group, 1 set each. "Full Body Every Other Day" is folded in; saved fbeod splits keep working.
  - **Frequency:** U/L and A/P offer 2×, 3× or rotate.
  - **A/P placement:** triceps on Anterior, biceps on Posterior (the owner's arrangement).
  - **Swaps:** become routine slots (`templateDayEntries`). All 35 slugs were checked active in the live catalog.
- **Similar Exercises** (`src/lib/exercise-relations.ts`):
  - every pair has its own short reason (the generic phrases are gone);
  - wide vs close-grip pulldowns and rows, pull-up vs chin-up, and triceps extension vs JM press are "related" (train both), not swaps;
  - pulldown ↔ pull-up, wide row ↔ T-bar, close row ↔ close pulldown ↔ close lat row and hammer ↔ reverse cable curl are close;
  - the pushdown note is corrected.
  - Pending (needs a catalog row, i.e. a migration): Seated Calf Raise.
- **Owner's unused duplicate A/P split deleted:**
  - **Checks:** inactive, 0 workouts, 0 sets.
  - **Removal:** one guarded transaction.
  - **After:** the active split (2 days, 25 exercises), 15 workouts and 388 sets are unchanged.
- **Tests:**
  - **Rule unit tests:** they check every template against the rules above and prove the 30-entry day limit holds.
  - **Session-focused flows** use a fixed test routine (`useTestRoutine`), so they no longer depend on template contents.
  - **Flow U4:** imports the new templates through the chooser and checks the exact exercises, order, sets, swap slots and frequency options.

## 2026-11-23 Training quality update (branch `training-quality`; NOT pushed; migration `…2300` APPLIED with the owner's approval)

- **0023 applied:**
  - **Process:** dry run (only 0023 pending), then fingerprints of all 48 tables and the untouched functions' grants (`training_splits` on its original columns), then push. Every fingerprint is identical afterwards (6 splits, 10 days, 15 sessions, 393 sets, 6 lifts unchanged).
  - **Checks:** the old 4-argument import is gone; delete is for signed-in users only; the internal PR helper isn't callable by users.
  - **`scripts/check-import-concurrency.mjs`:** 4 simultaneous identical imports → 1 split, its days once; the deployed app's 4-argument call still works.
  - **Browser tests:** Flow U3 (delete a workout, keep/delete recordings, camera mark) passes; Flows M, P, T and S pass.
- **On-device compression:** investigated, not implemented (`docs/recordings-plan.md`).


**Bugs fixed (root causes):**
- **Duplicate splits:**
  - **Cause:** picking a template always called `import_training_split`, which always inserted a new split and days. Only the easy-to-miss "Your earlier splits" list reused one, and a fast double tap or a retry imported twice. Production data had two A/P splits for one account; they're left as they are, holding history.
  - **Fix (migration 0023):** idempotent imports keyed by a client request id (unique per user).
  - **Fix (chooser):** saved splits are listed first with "Switch"; picking a template you already have offers "Switch to your saved …" before "Start a fresh copy"; a synchronous double-tap guard. "Add day" gets the same guard.
  - **Before 0023:** the action falls back to the old call, so the code ships safely before or after the migration.
- **Camera mark after deleting a recording:** the exercise page's per-set marks were server-rendered once. Deleting or moving a recording updated only the list, and the 2-minute page cache kept stale copies. Fix: history rows follow upload events (removed, linked, moved, via a new `updated` event), and delete/move revalidate cached pages.
- **Dismissed Training Buddy tip returning:**
  - **Cause:** dismissing didn't invalidate the cached and prefetched Training page, so returning by tab showed the old copy. Separately, the weekly-consistency tip's key included the day count, so every extra training day made it "new".
  - **Fix:** dismissing revalidates; dismissals are remembered client-side for cached copies; the consistency tip is once per week; PR tips come back only for a newer workout with new PRs.
- **Long split names on narrow screens:** three links shared one row with the title at 320 px. Now the title and name use the full width (the name wraps to 2 lines) and the links take their own row. Exercise names in the day preview wrap instead of being cut.
- **Delete a completed workout** (`delete_training_session`, migration 0023, plus a control on the workout page):
  - **Ownership:** owner only, and completed workouts only.
  - **Recordings:** need an explicit keep or delete choice (refused without one).
  - **What stays and goes:** leaderboard entries stay (the FK is cleared, numbers kept); the routine and other workouts stay. Later workouts' stored PR summaries are recomputed; history, best and graphs are derived and update themselves.

**UI:**
- **My Exercises:** search, a muscle filter (secondary muscles marked), Favorites, Recent, then collapsible muscle sections (one home per exercise, from its first primary muscle; `lib/exercise-groups.ts`). Open sections are remembered in the tab.
- **Accents:** ice for structure (exercise-block rail, the Next day); lavender for past performance (Best, "last …", ghost values in inputs); green for live and improving (the active-session dot, Progress wins).

**Upload performance:** profiled per stage (`tests/e2e/upload-perf.spec.ts`; numbers in `docs/recordings-plan.md`). The wait is upload bandwidth × file size (11–14 Mbit/s here; 90 MB ≈ 56 s of transfer); the app's own work is about 1–2 s. Verification now gets the size and the first bytes in one R2 request, and the in-browser duration check waits at most 1.5 s.

**Proposals for review (nothing replaced):** `docs/training-quality-review.md`, covering templates (Full Body merged), the exercise-function audit and Similar Exercises corrections, and the split-import plan.

**Tests:**
- Unit 85/85; lint; typecheck.
- SQL `tests/sql/2300_*`, rolled back on the hosted DB: all pass; nothing applied.
- Full hosted suite with recordings: 20/20 after the fixes, plus reruns of N and U; 0 stalls.
- iPhone 8/8; Flow T in WebKit; real-R2 smoke test.
- Flow U3 (delete a workout) waits for 0023.
- Test files left in the bucket by the profiling run were removed; the bucket is empty.

## 2026-11-22 Back navigation, iPhone startup, Free storage 250 MB (migration `…2200` applied with the owner's approval; deployed)

- **0022 applied:** dry run (only 0022 pending) → fingerprints of all 44 tables, function grants, recordings, storage accounts, the R2 cleanup queue and the Pro plan → push → only `storage_plans.free` changed (524288000 → 262144000). Concurrency rerun on the real Free plan (`--free`): 4 × 100 MB at once → 2; then 3 × 30 MB → 1 (230/250 MB). Flow S passes against 250 MB.


**Back on nested pages** (`components/nav/back-button.tsx`, `nav-history.tsx`, `lib/nav-history.ts`):
- One Back control (44 px, chevron + "Back") on all 17 nested pages, through `PageHeader`'s `back` prop or placed directly (lift, group, other people's profiles). Main tabs and your own profile have none.
- Returns to the page you actually came from (history back: same URL and filters, the cached render, the server-saved active workout). Opened directly, it goes up to the page's parent and replaces itself, so it never bounces.
- Per-tab in-app history in sessionStorage (survives reload; ignored if it no longer describes the tab). Scroll is remembered per entry (only scrolls you caused) and restored on back, cancelled the moment you touch.
- Finished forms leave history: saving an edit and deleting a lift go back to the page behind (`returnTo`), creating a group and ending a workout replace instead of push.
- Tests: `lib/nav-history.test.ts`; Flow T (Chromium and WebKit): workout state + scroll, direct open, URL filters, group form, lift edit ("Saved." then Back to the list), browser back, reload, delete.

**iPhone home-screen startup:** production HTML had the 12 launch images (correct PNG sizes, dark, public) but not `apple-mobile-web-app-capable`: Next 16 emits only `mobile-web-app-capable` for `appleWebApp.capable`, and iOS uses launch images only with the Apple-prefixed tag. Added via `metadata.other`; Flow R asserts it. Separately, WebKit bug 311569 (open) can show a brief white frame between the launch image and first paint on iOS 26 in dark mode; not fixable from the page. iOS captures launch images when the app is added to the Home Screen: remove and re-add after deploying. Not verified on a device (no full Xcode here for the simulator).

**Free video storage 500 → 250 MB** (`…2200_free_video_storage_250mb.sql`, awaiting approval): one row in `storage_plans`; Pro stays 5 GB. Rolled-back test `tests/sql/2200_*`: existing recordings kept for a user at 300 MB, uploads refused until the new file fits, reservations counted, Pro unchanged. Concurrent reservations against a 250 MB test plan: 4 × 100 MB at once → exactly 2; then 3 × 30 MB → exactly 1 (`scripts/check-quota-concurrency.mjs`). Settings explains being over the allowance. Flow S fills to whatever the plan says.

**Results:** unit 83/83, lint, typecheck; full hosted suite 19/19 + Flow S + Flow T, 0 stalls; Flow T in WebKit; iPhone suites 8/8.

## 2026-11-22 Phase 3 deployed; @sblift reserved (migration `…2100` applied with the owner's approval)

- **Deployed:** `phase-3-recordings` fast-forwarded into main with the SBLift rename (`c8f3c2e`); live ~60 s after push.
- **Production checks:** build serves the new code; signed-out redirects, real 404s, dark startup background and splash images intact. Signed in (owner's session, read-only): Settings → Video storage shows "0 KB / 500 MB" (so Vercel's `R2_*` config is valid), My Recordings on the exercise page, Training / Progress / Boards via the tab bar, no console errors. Real bucket: unsigned GET/PUT/DELETE refused, token can't list account buckets, CORS only for the site and localhost, bucket empty. Quota: rolled-back check on production refused a 6 MB upload at 495 MB used, allowed 5 MB, then refused 1 byte.
- **Rename:** user-facing text, docs, scripts, package name now say SBLift ("SBLift boards"). Kept: applied migrations, the `liftrank-roan.vercel.app` domain, the GitHub repo name, "liftrank" as a reserved username. The Vercel project stays `liftrank` for now (Vercel doesn't document that the `*.vercel.app` production domain survives a rename); a dedicated SBLift domain may come later.
- **`…2100_reserve_sblift_username.sql`:** adds "sblift" to `is_reserved_username` (same function, grants kept). Rolled-back test `tests/sql/2100_*`; applied after dry run; all 44 tables and function grants identical before/after; "sblift" refused in any case, near-misses allowed, no existing username affected. Client list and its parity test (now reads the latest migration) updated.

## 2026-11-22 Phase 3: My Recordings (branch `phase-3-recordings`; migration APPLIED; NOT merged, pushed or deployed)

Private personal set videos on Cloudflare R2. Full design, security model, R2 setup and test list: `docs/recordings-plan.md`.

**Built (hidden on any deployment without `R2_*` env vars):**
- Migration `20261011002000_personal_recordings.sql`: `personal_recordings`, `storage_plans` (free 500 MB, pro 5 GB), `video_storage_accounts`, `recording_object_deletions`; `begin_recording` (validates, locks, reserves, random key), `finalize_recording` (service_role only), `cancel_/delete_/update_recording`, `get_recording_usage`, `my_recording_keys`, cleanup RPCs; `finish_training_session` redefined to link a workout's recording to its saved set; triggers queue R2 deletions and release draft links when a workout ends.
- Server: `lib/recordings/r2.ts` (SigV4 presign via `aws4fetch`, HEAD/range/delete; `R2_ACCOUNT_ID` accepted as the bare ID or Cloudflare's endpoint URL, anything else → recordings off), `lib/recordings/video-probe.ts`, `app/(app)/recordings/actions.ts`.
- Client: `UploadProvider` (progress, cancel, retries, upload tray, leave warning), Add recording sheet (Record / Upload, optional set), My Recordings on the exercise page, "+ Recording" on completed sessions, ⋯ → "Add recording…" and row marks in the logger, keep-or-delete prompts, Settings → Video storage.
- Cron: R2 cleanup from the queue. Account deletion removes R2 files.

**Migration 0020 applied (owner-approved, 2026-11-22):**
- Review: the only change to `finish_training_session` vs the live definition is `returning id into v_set_id` + the guarded recording link. A rolled-back old-vs-new run of the same no-recording workouts (with and without the new `ref` field) gave identical sets, scores, PR results, session rows and idempotent replays; all 149 existing functions kept identical grants.
- Process: dry run (only 0020 pending) → row-count + content-hash fingerprint of all 44 existing tables (incl. `auth.users`) → `db push` → fingerprint again: **all 44 identical**. New tables have RLS; `authenticated` has no insert/update; `finalize_recording` is service_role only; all 155 SECURITY DEFINER functions have `search_path=""`.

**Fixes found by the new tests:**
- Upload tray kept its expanded state after emptying, so the next upload's details popped open unasked (first tap then hid them). Now starts collapsed.
- Set-choice rows in the Add recording sheet (42.5 px) and the tray pill (38 px) raised to 44 px.
- A "can't play" message appeared below the whole list (on iPhone, next to the tab bar); it now sits under the recording it belongs to.

**Verified (all on the final code):**
- Unit 76/76; typecheck, lint pass.
- Full hosted suite with recordings on (R2 stand-in): **19/19 incl. Flow S, 0 stalls**.
- iPhone (WebKit): **8/8** incl. new `recordings-ios` (SE 320 px + iPhone 15: sheet, tray while typing, row mark, list, player, edit dialog, Settings), 0 stalls.
- **Real bucket:** probe (credentials work; token can't list account buckets; unsigned GET/PUT/DELETE refused; CORS allows only the site and localhost, refuses other origins) and `r2-real-smoke` on a production build at `localhost:3000` (upload → server-verified → signed playback of the exact bytes → unsigned refused → another user sees nothing → delete frees usage and removes the R2 object). Bucket empty afterwards; no test rows left.

**Before deploying:** owner approval to merge `phase-3-recordings` into main and push (Vercel Production already has `R2_*`). After deploy: confirm the feature appears, and run one upload/play/delete on production with a real phone video.

## 2026-11-22 Phase 2 cleanup: real 404s for missing and hidden pages (no migration)

**Problem:** the dark startup screen (`app/loading.tsx`) streams the response before a page can call `notFound()`, so a missing page showed the not-found UI with HTTP 200 (plus `noindex`). Next 16's docs confirm a streamed response can't change status, and recommend deciding a request-time 404 in the proxy.

**Fix (`src/lib/route-guard.ts`, called from `src/proxy.ts`):**
- On a **full page load** of a detail route, the proxy checks first and answers a real **404** with the app's normal not-found page (a rewrite to an unmatched path with status 404, plus `X-Robots-Tag: noindex`).
- Routes: `/lifts/[id]`, `/lifts/[id]/edit`, `/lifts/exercise/[slug]`, `/training/exercise/[slug]`, `/training/sessions/[id]`, `/groups/[id]` (and `/manage`), `/u/[username]`, `/moderation`.
- Each check mirrors the page's own condition and runs **as the viewer** (RLS on `lifts` = `_can_view_lift`, or the same RPC the page uses: `get_group`, `get_profile`, `get_my_profile`). "Doesn't exist" and "you can't see it" give the identical 404, so nothing reveals whether someone's private record exists.
- Malformed ids return 404 without a database call. On a database error the page decides as before (fail open to the page's own `notFound()`).
- **Cost:** one small indexed query, only on full page loads of those routes. In-app navigations, prefetches and server actions (`RSC`, `Next-Router-Prefetch`, `Next-Action` headers, non-GET) skip it entirely. No change to the startup screen, tab caching or prefetching.
- Signed out: protected routes still redirect to sign-in (a 404 there would hint at what exists).

**Tests:**
- New Flow R: 11 missing/hidden paths return 404 with the not-found UI and `noindex`; real pages (own lift, edit, exercises, profile, Training, New group) return 200; signed-out visitors are sent to sign-in; the startup screen still streams on `/training`.
- Flow D now also asserts a friend's direct load of a private lift is a real 404, identical to a lift that never existed.
- Unit tests for route matching and the document-request check.

**Remaining limitation:** `/leaderboards/records` (a complex query string) and any route not listed above still use the streamed `notFound()` (200 + `noindex`). None of them reveals private data.

## 2026-11-22 Phase 2: exercise experience and loading screen (no migration; committed locally, not pushed)

**Illustrations removed from the UI:**
- Only two components ever drew them:
  - `ExercisePicker`: the trigger thumbnail and the list thumbnails, used by Training, swap/replace, the day editor, My Exercises, Progress, Leaderboards and Submit Lift.
  - The Submit Lift "About this exercise" picture.
- **Now:** rows show the name plus "Primary muscle · Equipment" (`lib/exercise-labels.ts`). "About this exercise" lists the muscles as text.
- **Not touched:** `public/exercises/img`, `src/lib/exercise-images.ts` and the mapping test. No image is requested anywhere (Flow Q asserts zero `/exercises/` requests).
- The old picture e2e specs were removed.

**Similar Exercises** (`lib/exercise-relations.ts`):
- Curated pairs, each listed once and applying both ways, marked **close** (a reasonable swap) or **related** (overlapping muscles, different mechanics), each with a short reason.
- 65 relationships (48 close, 17 related) across chest, back, shoulders, arms, legs and abs.
- Unit tests check that every slug exists, and that there are no self-pairs, duplicates, or empty reasons.
- Shown on the exercise page as Close alternatives / Related exercises, each linking to its own history, with "Each exercise keeps its own history and personal records".
- Shown at the top of the Swap and "Add alternative" pickers (then "Also works the same muscles", then the full library and search).
- In a session: Swap stays session-only. The new ⋯ → "Add alternative to routine…" asks first, then writes the saved routine through `saveDay` with an alternative group, and updates the session block to match (no banner, no numbers moved).
- The day editor's "Add alternative" uses the same suggestions.
- No migration, no AI.

**Technique reference** (`lib/technique-videos.ts`):
- Model: slug, original URL, creator, platform, title, optional description, verification. Several are allowed per exercise; the first is shown.
- Four linked, each title naming the exact variation, with title and channel confirmed through YouTube oEmbed on 2026-11-22. Not watched (`reviewed: false`):
  - Kelso Shrug: All Strength Training
  - Smith Machine JM Press: ATLASTHETICS
  - Keenan Flaps: Nui Brothers (cuffed cable frontal adduction)
  - Cable Lateral Raise: Jacob Garcia
- No verified links were found from TNF, Jeff Nippard, Toosa, Bigpro or YO Talks for these exercises.
- `scripts/check-technique-videos.mjs` re-checks every link.
- **Hidden until reviewed** (owner, 2026-11-22): users only see videos marked `reviewed: true`. All four are catalogued but unreviewed, so none are shown yet. To approve one, set `reviewed: true` after watching it.
- Exercises without a verified video show nothing. "Not affiliated with SBLift" is shown under the link.

**White screen at startup:**
- **Causes:**
  - The dark background lived only in `globals.css`, so anything painted before the stylesheet arrived was white.
  - iOS home-screen apps show a white launch screen unless `apple-touch-startup-image` is provided, and none was.
  - A fresh load waited for the signed-in shell's data (profile, notifications, freshness) before sending any page.
- **Fixes:**
  - Inline `background-color:#0F131D; color-scheme:dark` on `<html>` and `<body>`.
  - iPhone launch images for 12 device sizes (`/splash/<w>x<h>`, the existing wordmark on navy, prerendered at build).
  - A root `app/loading.tsx`: the wordmark and a small sweep bar, streamed immediately on a fresh load, with no timers or minimum duration. Tab navigation never shows it (asserted in Flow Q); cached pages render immediately; session drafts are unaffected.
- Manifest and theme colors were already dark.

**Deploy verification (2026-11-22):**
- Hosted 17/17 on clean data, iPhone 6/6, 0 stalls.
- Earlier failed runs had two causes: the Mac went into clamshell sleep mid-run, and a Flow Q test step tapped tabs while a field was focused.
- In production: inline dark `<html>`/`<body>`, 12 launch images (`/splash/*` → PNG), dark manifest, the image assets still hosted but unused.
- `/dev/*` is now a real 404 in production, returned by the proxy. Streaming the root loading screen had turned page-level `notFound()` responses into 200s with the 404 page. That still applies to other not-found pages (for example a private lift): they show the 404 page with `noindex` and status 200.

**Phase 3 decisions** recorded in `docs/recordings-plan.md` (R2, 500 MB, 90 s, 100 MB, private, block at limit, proof videos separate). Not implemented.

**Phase 3 prep:** the exercise page order is performance → Similar exercises → Technique reference → (My Recordings) → History. Plan in `docs/recordings-plan.md`.

## 2026-11-22 Phase 1: training-first redesign (no migration; committed locally, not pushed)

**Navigation and routing:**
- **Tabs:** Training | Progress | Boards | Friends on phone and desktop (Training far left, at the owner's request). Home and the Submit (+) tab are gone.
  - Training is emphasized with a soft pill behind its icon (bright when active), not an oversized button.
  - The bell and avatar stay in the header, and the bell shows as active on Activity and Notifications.
- **Training is the signed-in default:**
  - Login, `safeNext` fallback, email confirm, OAuth, onboarding ("Done, take me to Training"), already-signed-in visits to `/login` and `/signup`, the PWA `start_url`, the logo and the 404 page all go there.
  - `/home` redirects to Training (changed 2026-11-22: home-screen apps installed with `/home` as their start page opened on Progress), and a signed-in visit to `/` goes to Training too.
  - Inactive Training shows a faint pill and a grey label, so it never looks selected while another tab is active.
  - Deep links are unchanged: exercise history, sessions, leaderboards, profiles, `/lift/new` (the Submit route is kept, under Boards).

**Progress (`/progress`), from saved sets and completed sessions only; drafts never count:**
- **A. Overview (last 30 days):** workouts (completed sessions), sets, training days, PRs (session PRs).
- **B. Exercise progression:**
  - A searchable exercise picker (exercises you've logged, most recent first).
  - Metrics that fit the exercise: Top weight, Reps, Est. 1RM (1RM-ranked exercises only), Volume, and RIR (only if recorded; the average of recorded values).
  - Left/right shown separately; 1M / 3M / 6M / All.
  - Other exercises load on demand (`getProgressSets`), so the page never waits on them.
  - Single points and empty ranges get plain messages.
- **C. Recent improvements (`lib/progress.ts`, conservative):**
  - For each exercise and side trained in the last 30 days, the latest day is compared with the previous 180 days.
  - It reports, in order: more weight for the same reps and RIR; more reps at the same weight and RIR; or an est. 1RM rise of 2.5% or more (1RM-ranked exercises, ranked sets only).
  - Same RIR means both recorded and equal, or both blank. A blank is never treated as 0.
  - No comparisons across exercises or sides. Otherwise it shows a neutral message.
- **D. Recent workouts:** the last 5 sessions, plus links to All sessions and Exercises (history, editing and deleting live there).
- **E. Empty state:** an introduction and "Start training"; no sample numbers.

**Leaderboards (rankings first):**
- **New order:** heading with Submit lift and Groups → Friends / Groups / Gym / Nearby → a compact searchable exercise dropdown (no illustration) and All time / Month → Filters (distance for Nearby, Verified only, machine model; active ones are summarized on the Filters label) → rankings.
- **Removed:** the "Your best" card, the rival line and the champion card.
- **Kept:**
  - "Ranked by…" and "Mixed machines · informal" / "Same machine" stay visible.
  - Your row stays highlighted. If you're on another page of the list, a one-line "You're #N of M" links there.
  - Record history and both share-card buttons (small, under the list).
  - All scopes, privacy and eligibility unchanged. Rows are tighter.

**Social:**
- Behind the bell: **Activity | Notifications** tabs.
- Activity has the friends-and-groups feed (`get_feed`) and "Check a friend's lift" (`get_proofs_to_check`), both moved from Home.
- Notifications are unchanged (badge, read/unread, friend-request actions).
- Home's rankings, rival and summary cards were removed (`components/home/home-sections.tsx` deleted). No data or notifications were touched.

**Training:** unchanged.

**Competitive submission:**
- Boards → Submit lift.
- Training history keeps its per-set Submit and the saved-session "Add to board". Nothing is published automatically.

**Measured (local production build against the hosted DB; same harness as before):**
- Day switch 2–4 ms.
- Revisiting any tab or Training subpage 4–22 ms.
- First visits 0.3–0.66 s, with feedback under 25 ms.
- Progress cold: 0.52 s desktop, 0.66 s phone profile.
- No regressions.

## 2026-11-18 Fast main tabs (no migration; committed locally, not pushed)

**Cause:**
- Training's background `router.refresh()` ran after every instant navigation, and in Next 16 a refresh clears the whole client cache (and every prefetch).
- So only the tab just returned to was instant: Boards, Training and Profile reloaded on every return, taking 0.6–1.75 s.
- Profile also redirected (`/profile` → `/u/<name>`) on every visit.

**Changes:**
- **Refresh only when something changed** (`lib/freshness.ts`, `components/nav/nav-speed.tsx`):
  - The app layout renders a small fingerprint of what the person can see change: unread and latest notification, newest visible lift (RLS), own lift count, friendships, groups, achievements, training sessions, sets and routine, and settings.
  - When a cached page is shown, or the app returns to the foreground, a read-only server action (`checkFreshness`) compares it, at most every 5 s. Only a difference triggers `router.refresh()`.
  - Session drafts are excluded from the fingerprint (autosave would trigger constant refreshes; the session view syncs itself).
  - This is the closest Next 16 gets to per-page invalidation without Cache Components (a major migration). Server actions that change data still clear the cache as before.
- **Client cache 120 s** (`staleTimes`), up from 30 s.
- **Idle prefetch:** the other main tabs are prefetched once, 2 s after the app loads, 400 ms apart (skipped on Save-Data or 2G). Hover, touch or press still prefetches any link.
- **Profile tab links straight to `/u/<username>`.**
- **Accounts:**
  - Sign-out was already a full page load, which drops every cached page.
  - New: if the signed-in account changes without one (e.g. a session expired and someone else signed in in the same tab), the login page reloads once before sign-in, and the shell reloads if the user id changes.

**Measured, before → after (click → content, ms; local production build against the hosted DB):**

| | Desktop | Phone profile (+100 ms, 9 Mbps) |
|---|---|---|
| Returning to Home / Boards / Training / Friends / Profile | 4–1750 (Boards 615–969, Training 764–1434, Profile 1185–1750) → **8–16** | 15–1022 → **5–23** |
| Returning to Sessions / My Exercises / History | 268–1284 → **5–17** | 326–1285 → **4–20** |
| First visit to a tab, before idle prefetch lands | 320–1152 → 320–845 | 587–1560 → 316–825 |
| Visual feedback on any tab tap | 4–20 → 6–20 | 6–118 → 5–25 |

Background freshness checks were about 11 small requests each, not blocking, at most every 5 s.

**Regression:**
- New Flow O: the five tabs render; revisits under 150 ms with no page request; a friend request made elsewhere appears on a cached Friends tab; after a session expiry and sign-in as someone else in the same tab, none of the first account's pages show.

## 2026-11-18 Navigation speed (no migration; committed locally, not pushed; tests: unit 51/51, hosted 17/17, iPhone 7/7, 0 stalls)

Profiled first with `tests/e2e/perf-nav.spec.ts`.
- **How it measures:** `E2E_PERF=1`, a local production build with `LR_NET_TRACE=1` logging every server-side database request. Times are taken in the page, from the click to the next screen's real content.
- **Profiles:** desktop, and a phone profile (390 px, +100 ms latency, 9 Mbps).
- **Caveat:** the local server talks to the hosted database from this Mac (about 100–400 ms per request), so absolute server times are higher than production (iad1 → ca-central-1, about 20 ms). The before/after comparison uses the same setup.

**Findings:**
- **Routing:** client-side everywhere. No full reloads in any step.
- **Day switches were full server renders:** 14 database requests in about 5 sequential waves, with no loading state. 0.9–1.5 s.
- **Training render:**
  - Queries chained where they didn't need to.
  - `previousFor` ran its two queries one after the other.
  - Prev/next day data was fetched per day on demand.
- **No client cache:** Next 16 defaults dynamic pages to 0 s, so every return refetched everything.
- **Subpages under Training** (Sessions, My Exercises, History) had no loading state: nothing visible for 0.3–1 s.
- **Database execution is negligible:** 339 training sets, indexed. The cost is round trips and new connections after idle (a request can take 0.8–1.5 s locally when sockets are cold).
- **Production on a public page:** about 1.8 s TTFB on a cold Vercel function, 0.25–0.30 s warm. Requests go `sfo1` edge → `iad1` function. The function region is still the best choice for a database in ca-central-1, given 2+ query waves per page.

**Changes:**
- **Training loads in 2 parallel waves:**
  - Splits, days and exercises come in one embedded query, alongside everything else independent.
  - Previous sets for every day and the preferences come in the second wave.
  - `previousFor` runs its queries in parallel.
- **Day switching on the device:** all days' data arrives with the page, the selected day is client state, and the URL is updated in place (`?day=`), so reload and links still work.
- **`loading.tsx` for Training subpages:** immediate visual feedback.
- **Client cache 30 s (`staleTimes`), with background refresh (`components/nav/nav-speed.tsx`):**
  - A page shown complete from the cache refreshes in the background right away.
  - Server actions that change data, and `router.refresh`, clear the cache.
- **Session drafts:** this device's newer local copy wins over an older cached page (`local.base > version`), so a cached Training page can't roll back a session draft.
- **Prefetch on intent:** hover, touch or press on an in-app link prefetches it (at most once per 30 s per page).
- **TanStack Query: not adopted.** Data is loaded in server components. A client query layer would duplicate every read behind new API routes, and the router cache plus a background refresh covers the need.

**Measured, before → after (click → content, ms):**

| | Desktop | Phone profile |
|---|---|---|
| Switch day (cold / warm) | 1042–1298 / 939–1511 → **2–9** | 1090–1261 / 1061–1133 → **2–5** |
| Back to Training (within 30 s) | 994–2636 → **5–27** | 1007–1285 → **6–131** |
| Training, cache expired (>30 s idle) | ~1.0–1.3 s → 2.1 s* | ~1.0–1.2 s → 1.5 s* |
| Sessions / My Exercises / History | 268–1060 → 304–828 (feedback 4–27 ms, was 268–1060) | 382–513 → 347–929 (feedback 12–22 ms) |
| Home | 313–583 → 313–1375 | |

\* The expired-cache run hits cold database connections after 31 s idle (single requests up to 1.5–2.2 s locally). Earlier runs without the idle wait measured 0.5–0.75 s.

**Trade-offs and what's left:**
- **Background refreshes:** they clear Next's whole client cache, so only the page just returned to is instant; other pages show their loading state immediately and then load. They can also overlap the next navigation (Home was sometimes slower right after leaving Training).
- **Cold Vercel starts (~1.8 s) and cold database connections dominate the first navigation after idle.** Options (owner's call):
  - Vercel Fluid compute / a keep-warm ping.
  - A longer server keep-alive to Supabase (careful: stale sockets caused stalls before).
  - Cache Components / Partial Prefetching (a larger migration).

## 2026-11-17 SBLift rebrand and SBL training update (migration `…1900` applied with the owner's approval; not yet pushed)

- **Rebrand:**
  - "SBLift" in titles, metadata, the PWA manifest, the wordmark, auth, onboarding, invites, share cards and error copy. Tagline: "Built by lifters. Driven by science."
  - "LiftRank" stayed as the name of the leaderboard system ("LiftRank boards") until 2026-11-22, when the owner renamed it to "SBLift boards".
  - Unchanged: DB names, env vars, routes, the Vercel project/domain, storage keys (`lr.*`), and the icon.
  - Landing gains a short, factual SBL community line.
- **Routine persistence bug:**
  - **Cause:** an exercise added mid-session was session-only by design, but the only way to keep it was a disabled-looking item in the ⋯ menu. The start draft was also built from whatever the page last rendered, so a stale page could start an old routine.
  - **Fix:** Start now builds the session on the server from the routine as saved at that moment. Adding an exercise says "added to this session only", and a visible banner offers "Save to routine" whenever the session differs.
  - **Tests:** `routine persistence and alternative slots` (unit), Flow N (e2e).
- **Alternative slots (needs `…1900`):**
  - Editor: ⋯ → "Add alternative" groups exercises ("Choose one at session time"); "Not an alternative" ungroups them.
  - Session: one block with compact option chips, defaulting to the option you did most recently (never anything outside the slot).
  - Switching with numbers entered asks: keep them and do both, or clear and switch. You can also do both from ⋯ → "Also do X".
  - Each option logs under its own exercise and history. Doing both isn't a routine change.
- **My Exercises** (`/training/exercises`, linked from Training and the session):
  - Lists everything you've logged plus favorites, with search, star, and a history chevron.
  - "+" adds the exercise to the active session (session only), or starts a quick "Workout" session (needs `…1900`). Routines are never changed.
- **History discoverability:** a chevron by exercise names (day preview, session blocks, My Exercises), plus "View history" in the session ⋯ menu. These are separate tap targets from inputs and menus.
- **Catalog (`…1900`): 68 → 87.**
  - Added: Reverse Cable Curl, Machine Lateral Raise, Dumbbell Front Raise, Behind-the-Back Cable Lateral Raise, Smith Machine Decline Press, Low-to-High and High-to-Low Cable Fly, Chest-Supported Wide-Grip and Close-Grip Row, Close-Grip Lat Row, Back Extension, and Smith Machine RDL, Shoulder Press, Hip Thrust and Split Squat.
  - "Preacher Curl" is renamed "Barbell Preacher Curl" (same row, boards and lifts).
  - Already existed: Machine Preacher Curl, Smith flat (Smith Machine Bench Press), Smith incline (Incline Smith Press), Smith Squat, Keenan Flaps, Recline Curl, Kelso Shrug, Bicep Supination and Face Pull.
  - **Owner decisions (2026-11-17), all added:**
    - Cable Triceps Extension: the elbow stays fixed and the arm extends downward. It's distinct from Triceps Pushdown and Overhead Triceps Extension.
    - Close-grip lat row in two versions: Cable Close-Grip Lat Row and Machine Close-Grip Lat Row.
    - The wide-grip chest-supported row stays a plate-loaded machine.
    - Back Extension (bodyweight, reps) plus Weighted Back Extension (held plate or barbell, on the added load, like Weighted Pull-Up).
    - Preacher curls come in barbell, dumbbell (new) and machine versions.
- **Images:** 24 exercises have no approved illustration (icon fallback). See `docs/missing-exercise-images.md` and `.json`.
- **Navigation delay (~2 s), investigated:**
  - **Regions:** Vercel functions run in iad1 and the database is in ca-central-1, about 15–25 ms per round trip.
  - **Where the time goes:**
    - Each in-app navigation is a server render (dynamic, by design for freshness and privacy) behind auth.
    - Pages made several sequential round trips: the layout's profile then unread count; Training's catalog, then defaults, then session, then splits, then settings.
    - The likely rest is serverless cold starts and RSC payload time on phone networks.
  - **Done (safe):**
    - The layout fetches profile and unread count in parallel.
    - Training's independent reads run in one round trip.
    - The public catalog is read cookieless and shared per server instance for 60 s, removing two queries per page. Nothing private is cached.
  - **Not done (would need your call):**
    - Moving the Vercel function region next to the database (yul1/Montreal isn't a Vercel region; the nearest is iad1 already).
    - Prefetching the Training tab.
    - Partial prerendering / Cache Components, which would be a larger change.
- **Docs:** `docs/community-roadmap.md` (future community features, not built) and `docs/ios-packaging.md` (Capacitor, App Store notes, Live Activity plan).
- **Tests so far:**
  - Typecheck, lint and unit tests 51/51.
  - SQL `tests/sql/1900_*` passes in a rolled-back transaction on the hosted DB.
  - **E2E after applying:** hosted 17/17 (including Flow N), art 3/3, iPhone 7/7, 0 stalls, test accounts removed.
  - **`…1900` applied:**
    - Dry run showed only that file.
    - The permission diff adds only `authenticated` SELECT on `training_day_exercises.alt_group`, still behind owner-only RLS.
    - After applying: exercises 1–68, lifts, all 339 training sets, routines, sessions and profiles are identical to the baseline. All 218 old aliases are kept (279 now). 87 exercises; Preacher Curl only renamed.

## 2026-11-16 Training UX review fixes (no migration; committed locally, not yet pushed)

- **Start:** beside the day heading, and floating above the tab bar on phones.
- **Day editor:**
  - Full names on up to two lines, with 44 px controls (set stepper, and one ⋯ menu for Move, Replace and Remove, with Remove separated).
  - Add exercise at the top (and bottom for long days), and a sticky Save/Cancel footer.
- **Picker:**
  - When replacing: titled "Replace X", similar movements first (shared primary muscles, then category and equipment).
  - Marks "Current" and "In this day". When adding: "Add an exercise".
- **Units everywhere sets are summarized** ("240 lb × 6"), and per-dumbbell weights read "each".
- **History set editor:** visible Weight / Reps / RIR (optional) / Date labels, plus "RIR = reps left before failure".
- **"+" is now "Submit lift"** on desktop and phone (with a visible label), and the page is titled "Submit lift".
- **Sessions page:** explains that sets logged on their own live in exercise history, with links to each exercise.
- **Kept on purpose:** one note per exercise (owner's request, 2026-11-16).
- **Tests:** hosted 16/16, iPhone 7/7, unit tests 44/44, 0 stalls.

## 2026-11-15 Training sessions, RIR, notes, SBL exercises, Buddy (applied and deployed)

**Migration `…1800` was applied with the owner's approval.**
- **Before applying:** dry run (only `…1800`); permission diff reviewed (old `update_training_set` replaced, everything else additive).
- **After applying:** existing data identical to the baseline, including the 305 real training sets (none gained a session or RIR). 68 exercises.
- **Tests:** hosted 16/16 including Flow M and M2, iPhone 7/7, 0 stalls, no test accounts left.
- **Bugs the tests caught:**
  - Discard's confirmation was asked inside a React transition and never rendered. Fixed by asking first.
  - The RIR input was 15 px, which makes iPhone zoom. Now 16 px.
- **Security:** Next.js 16.4.0 has critical advisories (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr, GHSA-p3m5-59mp-jv5r), fixed in 16.4.6. `next build` now stops once with a security notice. Upgrade pending the owner's OK.

**Done:**
- **Migration `20261011001800_training_sessions.sql`** (not applied).
  - Sessions: one active per user, server draft with versioned autosave, atomic and idempotent `finish_training_session`, discard.
  - Sets: `rir` (null = not recorded) and `session_id`.
  - Notes: routine notes on `exercise_preferences.note`; session notes on the session.
  - Tips: `user_settings.training_tips` and tip dismissals.
  - Exercises: Keenan Flaps, Recline Curl, Kelso Shrug, Bicep Supination (training-only) and Face Pull, with aliases.
  - Rolled-back test `tests/sql/1800_training_sessions.test.sql` passes (11 groups, including atomicity, retries and privacy); canary checked.
- **App:**
  - Start/End session logger (`training/active-session.tsx`): localStorage plus server draft, End with validation and retry, Discard; add, swap, remove and reorder exercises in a session; Save to routine; ±Set; L/R; routine and session notes; optional RIR.
  - Idle day preview with Start; session history (`/training/sessions`); RIR in exercise history.
  - Training Buddy (rule-based, dismissible, can be turned off in Settings).
  - Training-only exercises hidden from competitive pickers.
- **Checks:** typecheck and lint clean, unit tests 40/40.

**Also done:**
- Unit tests for session drafts and tips (44/44).
- Browser tests: Flow M (sessions end to end: Start, RIR, notes, leaving and closing, quick changes, validation, failed save then Retry, PR suggestion, explicit submit, infinite rotation, history, RIR edit, Discard, privacy) and Flow M2 (left/right and ±Set in a session).
- The old checkmark flows (J, K1, K3, L, L2) were removed; K2 (search) is kept. The iPhone Training test starts a session first.
- Docs: `docs/adding-exercises.md`, `docs/ai-assistant-plan.md`.

- Recline Curl confirmed by the owner (2026-11-15): standing one-arm dumbbell curl, upper arm braced on an incline bench back.

## 2026-10-20 "− Set" on the training day (no migration)

- **Problem:** the training day had only "+ Set", so an extra row (or fewer sets than planned today) couldn't be removed. The − in Edit day, which changes the routine's set count, worked.
- **Fix:** "− Set" next to "+ Set" removes the last row for today only.
  - An empty row goes at once. Typed-but-unsaved numbers go through the "Unsaved changes" dialog.
  - A saved set is never removed. A note links to the exercise's history, where saved sets are deleted.
  - In L/R mode the Left and Right rows go together. It can't go below one row, and a reload shows the planned count again.
- **Tests:**
  - Flow K3 (add and remove, the unsaved dialog, saved sets kept, the minimum, today-only) and Flow L2 (L/R pair).
  - The test runner's admin client now has a 15 s timeout with one logged retry, after a K3 run hung 9 minutes on a silently dropped connection. The trace showed the browser idle after sign-up while the runner's lookup waited; the app server showed 0 stalls.
  - Results: hosted 19/19, iPhone 7/7, unit tests 39/39, 0 stalls.

## 2026-10-18 Unilateral (left/right) sets in My Training (applied and deployed)

**Migration `…1700` was applied on 2026-10-18 with the owner's approval.**
- **Before applying:**
  - Final review: the only destructive statements are the two replaced function signatures (same grants) and a dropped-and-recreated index.
  - The permission diff matched exactly. Dry run listed only `…1700`.
- **After applying:**
  - Baseline identical: lifts, exercises apart from the new flag, aliases, records, training sets apart from the new side, routines, notifications, files. The existing real training set stays unassigned. 28 exercises flagged.
  - Live checks 64/64. Hosted Playwright 17/17 including Flow L. Flow L's first run failed on a test selector ("Side" also matched "Both sides best"), was fixed, and passed. iPhone 7/7, 0 stalls, no test accounts left.
- **Unilateral competitive scoring:** still only the proposal below. Not built.

**Migration `20261011001700_unilateral_sets.sql` (NOT applied).** Additive for data: no row is changed or deleted. Leaderboards, lifts, scoring and `submit_lift` are untouched.
- **`exercises.supports_unilateral`:** a new column (default false), set true for 28 exercises:
  - Arms: dumbbell, hammer, incline, cable and machine preacher curls; cable wrist curl; triceps pushdown; overhead triceps extension.
  - Shoulders: lateral and cable lateral raises, rear delt fly, dumbbell and machine shoulder presses.
  - Chest: dumbbell and incline dumbbell presses, machine and incline machine chest presses, cable fly.
  - Back: lat pulldown, seated cable row, machine row, chest-supported row.
  - Legs: Bulgarian split squat, leg press, leg extension, both leg curls, calf raise.
  - Barbell, Smith, bodyweight and fixed-path movements stay bilateral. No other exercise column changes.
- **`training_sets.side`:** `left` / `right` / null. Null means both sides or unspecified, so every existing row stays valid and is never assigned a side.
  - The slot index is now `(user, exercise, date, set number, side) NULLS NOT DISTINCT`, so Left 1 and Right 1 coexist and a both-sides set 1 still can't be saved twice.
- **`exercise_preferences`:** owner-only (RLS select own, no direct writes), set through `set_unilateral_preference`, which refuses exercises that can't be done one side at a time.
- **Function changes:**
  - `log_training_set` and `update_training_set` are replaced by versions with an optional side; old-style calls behave exactly as before.
  - An edit keeps its side unless `p_side` is `left` / `right` / `none`.
  - One-side sets never trigger PR prompts (`_personal_best` counts both-sides sets only).
  - `submit_training_set` refuses them (`unilateral_not_on_boards`).
- **Rolled-back test (`tests/sql/1700_unilateral_sets.test.sql`)** passes. It covers:
  - existing sets untouched and lifts unchanged;
  - the 28 flags; preferences only where allowed;
  - left and right as separate slots, double taps, and old-style calls;
  - sides refused on barbell bench; edits keeping the side, the slot-taken check and clearing a side;
  - no PRs for one-side sets, and no submissions;
  - privacy: no reads or writes by another user.
  A deliberate canary failure was reported correctly.

**App:**
- **Training day:** exercises that support it get an "L/R" switch. The choice is remembered per exercise.
  - In L/R mode each set has a Left and a Right row, each with its own previous value, inputs and ✓. Enter moves Left → Right → next set.
  - Both-sides sets never stand in as a left or right "previous".
  - The unsaved-sets warning tracks each side row, and switching modes with unsaved numbers asks first.
- **History:** best set and trend per group (Both sides / Left / Right). Rows show L/R, and editing shows a Side picker that keeps the saved side unless changed.
- **From Training:** leaves out one-side sets; opening one directly says it stays in the training log.
- **Before the migration:** the code works either way. Catalog and set queries select `*`; the side is sent only when chosen; missing preferences mean "both sides".

**Proposed unilateral competitive scoring (not built; needs approval):**
- **Separate boards:** "single-arm/leg" boards per exercise, never mixed with both-sides boards.
- **A pair, not a side:** an entry is a left and a right set with the same set number on the same day, submitted together. One side alone can't be submitted.
- **Score:** the weaker side's estimated 1RM (existing Epley, both sides at 12 reps or fewer); ties go to the stronger side. Display both sides, e.g. "30×10 · 27.5×10".
  - Using the weaker side stops strong-side-only entries and rewards balance. An average would let one side carry the other.
- **Rules unchanged:** same weight conventions (per dumbbell, stack), verification and privacy. A proof video must show both sides.

**Tests:** typecheck and lint pass; unit tests 39/39 (new: the 28-exercise list is real slugs and never barbell, Smith or bodyweight). Against production, before the migration: hosted Playwright 16/16 and iPhone 7/7, 0 stalls; no test accounts left.
- New Flow L covers the L/R switch and its persistence, Enter order, left/right saves, both-sides bench unchanged, previous per side, unsaved warnings (leaving and switching mode), history groups, editing that keeps the side, one-side sets kept off boards, and privacy.

## 2026-10-16 13 new exercises with illustrations, muscle search, unsaved-set warnings (applied and deployed)

**Migration `…1600` was applied on 2026-10-16 with the owner's approval.**
- **Before applying:**
  - Only three statements; the one delete removes exactly the 2 moved alias rows.
  - Permission diff empty. Dry run listed only `…1600`.
  - Baseline taken of every lift, the 50 exercise rows, all other aliases, records, training data, notifications, achievements and files.
- **After applying:** identical to the baseline, 63 exercises, live checks 64/64.
- **Test run:**
  - A first full run was interrupted when the Mac slept, which left the test server's connections to Supabase stalling for minutes.
  - Diagnosis: `src/instrumentation.ts` with `src/lib/net-debug.ts`, opt-in through `LR_NET_DEBUG=1`, which `scripts/e2e-supabase.sh` sets. It prints server-side Supabase requests slower than 2 s and stalls over 5 s, with no headers or keys. Playwright now uses a 20 s action timeout and a 30 s navigation timeout.
  - Final run on a fresh server: hosted 16/16 (including all 63 illustrations, the unsaved warning and muscle search) and iPhone 7/7, with 0 stalls and no request slower than 2 s.
  - No test accounts remain.

**Migration `20261011001600_more_exercises.sql` (NOT applied).** It inserts 13 exercises (50 → 63) and their aliases, and moves the aliases `sldl` and `stiff leg deadlift` from Romanian Deadlift to the new Stiff-Leg Deadlift. It's additive otherwise: no existing exercise row, lift, score, ranking, function or permission changes.
- **Rolled-back test** (`tests/sql/1600_more_exercises.test.sql`, run after a snapshot) passes. It checks:
  - 63 active exercises; the 50 existing rows unchanged byte for byte; all lifts unchanged;
  - each new exercise's category, equipment and scoring; `sldl` pointing only to SLDL;
  - bodyweight raises scored by reps with weight refused; the sit-up scored on the held weight only; the 12-rep ranking rule;
  - SLDL and RDL on separate boards;
  - new exercises added to an existing customized day without changing its set counts; training sets kept off boards; submitting from training.
  A deliberate canary failure was reported correctly.

**New exercises** (all scored with existing conventions):
- **Abs/Core:**
  - Cable Crunch and Machine Ab Crunch: stack, est. 1RM, machine selectable.
  - Hanging Leg Raise and Hanging Knee Raise: bodyweight, ranked by reps.
  - Weighted Decline Sit-Up: the held weight only, est. 1RM on that added load, like Weighted Pull-Up.
- **Legs:** Stiff-Leg Deadlift (barbell); Hip Abduction and Hip Adduction (stack).
- **Arms:** Smith Machine JM Press (`jm-smith-press`, a Smith machine as the slug and pending illustration show), Incline Dumbbell Curl, Machine Preacher Curl, Cable Wrist Curl.
- **Back:** Close-Grip Lat Pulldown.

The "added weight" hint now mentions a held plate.

**Search** (`src/lib/exercise-search.ts`, one function behind every picker):
- **What it searches:** name, aliases, primary and secondary muscle (`src/lib/exercise-muscles.ts` tags all 63, kept in code so catalog rows don't change), equipment, category and muscle group. It handles plurals and slang (tris, quads, hams, lats, abs/core, db, bb…).
- **Ranking:** exact, then name prefix or whole word, then primary muscle (a name that names the muscle first), then secondary, then equipment/category/group, then typos.
- **Filters:** the picker has category chips: All, Chest, Back, Shoulders, Arms, Legs, Abs/Core. Each chip appears only when that category has exercises, so Abs/Core shows once the migration is applied.

**Unsaved sets** (`src/app/(app)/training/unsaved.tsx`):
- **What counts:** a row is unsaved when its numbers differ from what's saved, or from blank. Focusing an input never counts; copying previous values that change the inputs does.
- **Indicator:** an amber dot on the row and "N unsaved sets" by the day title.
- **When it warns,** only while something is unsaved:
  - refresh or close: the browser's beforeunload prompt;
  - in-app links (day chips, Change split, tab bar, header): a capture-phase click check on `window`, because Next mounts React on `document` and a listener there ran after `<Link>`;
  - browser Back: one extra same-URL history entry;
  - Edit day: the same dialog.
- **The dialog:** "Unsaved changes" with "Stay and save" (keeps everything as typed, saves nothing, scrolls to the first unsaved row) or "Discard changes".

**Tests:**
- Typecheck and lint pass. Unit tests 38/38 (new: the 63-exercise catalog parsed from the migrations, muscle and alias search, SLDL vs RDL, Abs/Core).
- Hosted Playwright 15/15, including new Flow K1 (unsaved: day switch, tab bar, Back, refresh, Edit day, editing a saved set, copying previous values, several unsaved rows, keyboard Enter) and K2 (search in the + and Training pickers, category chips). iPhone 7/7.
- Production data unchanged. The two training splits in production are the owner's own.

**Images:** all 13 new illustrations are integrated, with the owner's go-ahead (2026-10-16), from the Codex output folder `liftrank-additions`.
- `smith-machine-jm-press.png` was renamed to the slug `jm-smith-press`.
- They went through `scripts/optimize-exercise-images.py` (800 px panel and 112 px thumbnail WebP, transparency kept; 1.7 MB for the 13).
- All 63 were processed in a scratch folder and only the 26 new files were copied in. Re-encoding reproduced the existing 100 files byte for byte, so the original 50 are untouched.
- `exercise-images.ts` lists all 63, and a unit test checks that every catalog exercise has both files. The images appear once migration `…1600` adds the exercises.

**Scoring limitations:**
- Crunches, abduction, adduction and wrist curls rank by est. 1RM on the stack number, as every cable or machine exercise does. They're often done for more than 12 reps, and those sets save but don't rank.
- Weighted decline sit-ups depend on bench angle, and est. 1RM of a held plate isn't a tested max. The board is comparable only within the same setup.
- Hanging raises rank by reps, like pull-ups, with no tempo or range standard.

## 2026-10-16 My Training: personal tracker (applied and deployed)

**Migration `…1500` was applied on 2026-10-16 with the owner's approval.**
- **Before applying:**
  - Top-level statements: the only change to an existing table is the nullable `lifts.training_set_id`.
  - A full permission diff (function execute, table and column grants, RLS policies) showed nothing removed and only the expected additions.
  - All 10 callable functions are SECURITY DEFINER with `search_path ''` and use `auth.uid()`. The internal `_` helpers (two of which take a user id) aren't callable by `authenticated` or `anon`.
  - The rolled-back functional test passed, and the dry run listed only `…1500`.
- **After applying:**
  - A baseline of every lift's scoring fields, records, achievements, notifications and files was identical, and live permissions matched the review exactly.
  - Live checks 64/64. New: training sets never reach a board, the feed, notifications or the profile, and a friend can't read or change them; a submitted set's numbers match, are submitted once and survive a race; editing a linked set is refused, and deleting it leaves the board result unchanged.
  - Playwright 13/13 hosted, including Flow J. iPhone checks 7/7, including the 320 px Training test.
- **Bugs found by Flow J and fixed:**
  - Returning mid-workout opened the next day instead of the one in progress.
  - The result screen vanished after submitting from Training, because the refresh re-rendered the page into its "already on board" state.
- **Cleanup:** no test data remains. The one friend invite in production belongs to the real `babana` account.

**What the migration changes** (additive only: no existing row or function is modified):
- **New tables, private to the owner:** `training_splits`, `training_days`, `training_day_exercises` and `training_sets`.
  - RLS allows select by the owner only, and clients get no insert, update or delete grants; every write goes through the functions below.
  - Each set stores the exercise, the weight as typed, kg, reps, the score and whether it's ranked (same `compute_score` as lifts), the local date, the time, the set number and optional machine fields.
  - Unique indexes cover (user, exercise, local date, set number) and (user, client key), so a double tap can't create a duplicate.
- **`lifts.training_set_id`:** a new nullable column with a partial unique index on live lifts, so each set can have only one board entry.
- **New SECURITY DEFINER functions:** all use `search_path ''` and `auth.uid()`, and none takes a user id.
  - Routines: `import_training_split`, `set_active_training_split`, `save_training_day`, `add_training_day`, `delete_training_day`.
  - Sets: `log_training_set`, `update_training_set`, `delete_training_set`, `dismiss_training_pr`.
  - `submit_training_set`: locks the set row, refuses a second live submission, then calls the existing `submit_lift` and links the result. All board rules, notifications and rival logic apply only at that point.
- **Rule for sets on a board:** their numbers and date are locked (`training_set_submitted`); edit the board entry instead. Deleting such a set leaves the board entry as it is, just unlinked.
- **PR rule:** the set must be ranked (12 reps or fewer), there must be earlier history (a set from an earlier day or a counted lift), and it must beat every earlier counted performance. The UI prompts only for the featured exercises in `FEATURED_SLUGS`.

**App changes:**
- **Navigation:** the phone bar is Home | Boards | Training | + | Friends. A header with the logo, bell and avatar (to your profile) appears on every phone page. The desktop sidebar adds Training and keeps Profile.
- **`/training`:**
  - A split chooser with 7 templates and 1x / 2x / 3x / Rotate options, where frequency repeats the same days.
  - Day chips with a "Next" suggestion.
  - Spreadsheet rows: set, previous (tap to copy), weight, reps and ✓. Enter moves from weight to reps, then saves.
  - Saved rows turn green and can be corrected in place. Nothing is written until ✓.
  - An editor to rename, add, remove, replace, reorder and change set counts, plus add or remove days. Changing splits keeps every set, and older splits can be switched back to.
- **`/training/exercise/[slug]`:** your best set, a trend chart, and every set by day, each of which can be edited (including its date) or deleted. Each set shows "Submit" or "On board".
- **+ (`/lift/new`):** two tabs, "From Training" (best sets with featured exercises first, then recent ones) and "Enter a lift" (the existing form, which is still the default).
  - Choosing a set shows its numbers. You pick visibility and submit, and see the usual result screen.
  - A proof video can be added from the lift page afterwards.
- **Phones:** while typing, the tab bar hides and returns 0.35 s after the keyboard closes. That delay prevents the bar from covering a button mid-tap (Flow H caught this). Focused fields scroll clear of it.

**Tests:**
- typecheck and lint pass; unit tests 32/32 (template slugs exist, rotation text, next-day order, set formatting).
- `tests/sql/1500_training_tracker.test.sql` passes in a rolled-back transaction against the live schema, covering:
  - import, customize, log, double tap, slot duplicates, PR rules, edit, delete, submit, a second submission refused;
  - linked-set lock, deleting a linked set, privacy between friends (RLS as `authenticated` and RPC ownership), and switching splits keeping history;
  - existing lifts unchanged.
  A deliberate canary failure was reported correctly.
- Hosted Playwright: all existing flows pass, including A, H and I, plus the 6 iPhone checks.
- Waiting for the migration: `flow-j-training.spec.ts` (20 scenarios end to end) and `training-ios.spec.ts` (320 px). Both skip until `…1500` is applied.

**Not done yet:**
- New competitive notifications ("approaching a close rival") and giving featured exercises more weight in rival notifications. The existing pass and first-place notifications still apply to submitted lifts.
- Choosing a machine for training sets (the database supports it; the UI doesn't yet).

**Production note:** a real account, `babana`, signed up on 2026-10-16 at 06:36 UTC and logged 2 lifts. It's untouched.

## 2026-10-16 exercise illustrations (all 50, no migration)

- **Source:** the approved set of 50 transparent 1254px PNGs (blue wireframe, red/orange muscle highlights), one per catalog slug. None are missing or extra.
- **Optimization:** `scripts/optimize-exercise-images.py <folder>` trims the transparent margins, pads each image back to a square (no stretching), and writes WebP with transparency to `public/exercises/img/`:
  - `<slug>.webp` at 800 px, about 121 KB on average, for the panel;
  - `<slug>-thumb.webp` at 112 px, about 6.5 KB, for search results;
  - 6.4 MB in total, down from 77 MB.
  The script also generates `src/lib/exercise-images.ts`. The original PNGs stay outside the repo. Re-run the script if the set changes.
- **Display:**
  - `ExerciseThumb` and `ExerciseInfo` choose by slug: the WebP first, then the older SVG (`exercises.illustration`), then the dumbbell icon. A failed load moves to the next option.
  - "About this exercise" stays collapsed and loads the full picture only when opened. Its legend dots match the red/orange highlights.
  - `/exercises/*` is cached for a week, with background refresh.
- **No data changes:** exercise names, IDs, `illustration` values, lifts and rankings are untouched.
- **Tests:**
  - `exercise-art.spec.ts`: thumbnails load in search and across the full list; the panel is collapsed by default; the 800 px image loads square only on open; no sideways scroll; and the fallback chain works with the WebP files blocked.
  - `exercise-art-ios.spec.ts`: the same at 320 px in WebKit.
  - All 12 hosted flows and 6 iPhone checks pass.
- **Review notes:** all 50 images show the right exercise. The muscle highlights are stylized rather than clinical. Images worth a second look:
  - `chin-up` and `weighted-chin-up`: the underhand grip isn't clearly shown.
  - `front-squat`: obliques are highlighted, which is unusual for this lift.
  - `deadlift`: the bar reads as slightly behind the shins from this rear view.
- **Production data:** `tristanpham` verifying `tptest`'s proof in the live app (2026-10-16 06:19 UTC) changed that lift's status and added 2 notifications. That was real use, not the tests.

## 2026-10-15 polish pass (UI only, no migration)

- **Add Lift / Edit Lift on short phones:**
  - Only Submit floats now, on an opaque, fade-edged backdrop above the tab bar. The visibility row moved back into the normal flow, just above Submit, so it can no longer cover the machine fields.
  - Focused fields scroll clear of Submit (scroll margin), and opening "Change" scrolls the options into view.
  - While a text field has focus the tab bar hides. Submit deliberately stays put, because moving it on blur made taps miss: the iPhone SE audit caught this.
  - New WebKit test `tests/e2e/mobile-forms.spec.ts` (opt-in with `E2E_IOS_AUDIT=1`) checks 320×568 and 375×667 with a machine exercise, for Add and Edit, including taps with a field focused.
- **Leaderboards, more compact:**
  - Filters sit in one horizontally scrolling row.
  - The ranking explanation is one row of chips: "Ranked by est. 1RM ⓘ", the machine picker, and "Same machine" or "Mixed machines · informal". The ⓘ opens the formula, what the logged weight means, and the machine note.
  - Your-rank card is shorter. The "Of N ranked lifters…" line is gone (#N of N shows it), and "Est. 1RM 262 lb" no longer wraps.
- **Proof upload copy:** "Film the full set, showing the weight and every claimed rep. Record at 1080p, not 4K, so it fits."
  - The over-length message now says "Trim it to 30 seconds: just the set."
  - The limits are unchanged; see the evaluation below.
- **Consistency:**
  - Muted text is brighter (`--color-fg-2` #b4bac6, `--color-fg-3` #9ca3b3).
  - Verification wording now says verify and confirm everywhere. The button reads "Verify lift". The stale "A reviewer will check it" lines now refer to friends (moderators haven't verified since `…1200`). The verified-only empty state was updated to match.
- **Exercise history from Profile:** on your own profile, tapping a record opens that exercise's history, with a one-line hint. Home is unchanged.

**Video limit evaluation (no change made):** the current limits are 30 s, 25 MB, 3 uploads a day, a 750 MB storage budget and 3 GB of views a month.
- **Ranked sets:** at most 12 reps, about 2–3 s each, so 25–35 s with the unrack. 30 s covers most ranked sets. The longest 10–12-rep sets and bodyweight max-rep sets (e.g. 30+ push-ups) can run over.
- **Size is the tighter limit:**
  - iPhone 1080p30 HEVC is about 1 MB/s, so 30 s is about 30 MB, already over 25 MB; 4K is about 3 MB/s.
  - Verified videos are kept, so 750 MB holds about 30 full-size videos in total.
  - Raising the length to 60 s would need about 60 MB per file, above the Free plan's 50 MB per-file cap.
- **Recommendation:** keep the limits, and ask for 1080p (done in the copy). If longer sets matter, add in-browser compression to 720p (about 0.3 MB/s, so 60 s ≈ 18 MB) before raising `max_seconds`. Or move to Pro storage (100 GB) and raise the budget. Either is a product and cost decision.
- **Checks:** typecheck, lint, 28/28 unit tests; Playwright 10/10 against hosted Supabase; iPhone audit 3/3; small-phone forms 2/2. Production data was identical to the baseline before and after, and no test accounts remain.

## 2026-10-15 improvement pass (applied and pushed)

**Migration `…1400` was applied on 2026-10-15 with the owner's approval.**
- **Before applying:** I checked it for destructive statements (none outside the function bodies). The function grants before and after only add the 5 new functions. The dry run listed only `…1400`.
- **After applying:** row counts and a fingerprint of every lift were identical to the baseline.
- **Tests after applying:**
  - live checks 61/61 (8 new for editing and invites);
  - Playwright 10/10, adding **Flow I**: edit → rescored → visibility-only edit → exercise history → invite link → friend goes through signup, login and onboarding → deliberate add → ⋯ menu → private lift stays hidden.
- **Cleanup:** no test data is left. `cleanup-test-users.mjs` now also matches the `edna_` accounts and the numbered `lr-verify` tags.

- **Edit lifts:** an Edit lift button opens the Add Lift form prefilled (`/lifts/[id]/edit`), and `edit_lift` handles the save on the server, owner only, with the same validation as `submit_lift`, limited to 30 edits an hour.
  - Changing the exercise, weight, reps, date or machine clears the video and verification, withdraws open proof requests, and removes the feed items and passed / first place / gym record notifications that described the old numbers. Editing only notes or visibility clears nothing.
  - Group champions and gym records are recalculated; PRs and boards are computed live.
  - `lift_edits` keeps an audit row, readable by the owner. Nothing is re-notified or re-awarded on an edit.
- **Competitive targets:** `rivalComparison` (in `lib/rival.ts`) replaces the "lift X to pass" targets.
  - Within 10%, it gives the gap in estimated 1RM; further away, the rival's lift; between different machines, it says the comparison is informal and gives no exact gap.
  - With no rival, Home shows an invite card, and "on top" appears only when the board has more than one person.
- **Friend invites:** a personal link (`/f/[token]`: hashed, 30 days, 50 uses) with native share and a copy fallback. The link survives signup and login (`lr_friend` cookie), and accepting always needs a tap. Remove and Block moved into a ⋯ menu; Groups are linked from Friends.
- **Machine boards:** a context line shows "Same machine · model" or "Mixed machines · informal" with the machine filter, plus "Ranked by estimated 1RM ⓘ" (formula explained) and what the logged weight means.
- **Visibility:** "Visible to Public · Change" sits next to Submit. The wording in `lib/visibility.ts` matches RLS.
- **Exercise history:** `/lifts/exercise/[slug]` shows your best, a trend line once there are three or more days, and every set with its estimated 1RM, plus a Log again button (prefills from the last set). It's linked from your lift page.
- **Home:** Your rankings → Your next rival → Recent activity → Check a friend's lift (moved last).
- **Mobile:** muted text is brighter (`--color-fg-3` #8f97a8); Add Lift is compact and Submit stays above the tab bar.
- **Verification wording:** the states are now Self-reported / Video attached / Verified / Disputed. The check says "this weight and every rep", the lift page names who confirmed it, and the copy says "a friend's check, not an official judgment". Self-verification and second confirmations were already blocked in `…1200`.
- **Date bug (Oct 16 vs Oct 15):** stored times were right. Pages rendered on the server in UTC, so evening lifts in Pacific time showed the next day.
  - Fix: the browser sets a `tz` cookie, and every date goes through `formatDate(iso, tz)`; the fallback is `America/Los_Angeles`.
  - Add Lift computes "today" in the browser. No data changed.
- **Tests:**
  - typecheck, lint and 28/28 unit tests;
  - `tests/sql/1400_edit_lifts_friend_invites.test.sql` passes in a rolled-back transaction against the hosted schema (9 scenarios);
  - Playwright against hosted Supabase: all 9 flows pass (D, E and F were updated for the new visibility control and wording), plus the iPhone audit 3/3 (320, 393 and 430 px). Flow I covers the edit and invite screens.

## Status

Phases 1–7 are built and **verified against the hosted Supabase project** (`yfrwcjvrtcxzifhnppdj`) as of 2026-10-13. All 11 migrations (`…0100` to `…1100`) are applied, and the remote is up to date. Results: 53/53 live checks, 9/9 Playwright flows against real Supabase (plus the opt-in iPhone audit, 3/3 in WebKit), 28/28 unit tests, plus typecheck, lint and production build. **Nothing is deployed.** The folder is a local git repository (branch `main`) and isn't pushed anywhere yet.

Re-verify any time with `npm run verify:supabase` and `bash scripts/e2e-supabase.sh`. Neither ever resets anything; both delete their own test users, reports, groups, gyms, machine models, videos and pictures. `node --env-file=.env.local scripts/cleanup-test-users.mjs --delete` sweeps leftovers.

**Test port:** the e2e scripts use **3210**. Port 3100 is taken by another local project (AutoCommerce's `next dev`).

**Dev machine note:** the owner's Mac has no Homebrew or local Postgres, so `npm run test:db` and `npm run test:e2e:local` can't run there. Verify SQL changes with live checks in `scripts/verify-supabase.mjs` instead: add one per new behavior, using throwaway users, and clean up anything that outlives its user (Storage files do). Before pushing a migration, dry-run it against the live schema inside `begin; … rollback;` with `npx supabase db query --linked -f <file>`. That caught a real PL/pgSQL error in `…0800` before it was applied.

## Test results

| Suite | Result | Notes |
|---|---|---|
| `tsc --noEmit` | ✅ pass | strict |
| `eslint` | ✅ 0 errors, 0 warnings | |
| `next build` | ✅ pass | built by `e2e-supabase.sh` |
| Unit (`npm test`) | ✅ 28 / 28 | Phase 5: badge states (Unverified / Proof uploaded / Disputed / Not accepted / Verified), wording never implies cheating, file type/size/length checks, a friendly message for every error code in `…0800` |
| Database (`npm run test:db`) | ⚪ not run (no local Postgres) | 41 / 41 when last run, before Phase 5. `tests/db/shim.sql` now has a minimal `storage` schema so `…0800` applies there |
| Live check vs. hosted (`npm run verify:supabase`) | ✅ 53 / 53 | Phases 1–3: 19 · Phase 4: 10 · Phase 5: 13 · appeals: 1 · Phase 6: 5 · **Phase 7: 5** (pictures, reports, moderation, rate limits) |
| Playwright vs. hosted (`bash scripts/e2e-supabase.sh`) | ✅ 9 / 9 | adds **H (profile picture → report → moderator removes it → account deletion removes account, profile and files)**. |
| iPhone audit (`E2E_IOS_AUDIT=1 … playwright test ios-audit`) | ✅ 3 / 3 | WebKit at iPhone SE (320 px), iPhone 15 and iPhone 15 Pro Max, over 13 screens. No horizontal overflow, no form control under 16 px. Small tap targets are listed as notes. |
| Playwright, earlier flows | ✅ | A, PR in ≤5 taps, validation, B, D, E (gyms), F (request proof → upload → requester watches → review → verified), **G (title → achievements, profile, cards, record history → rejected: title lost → appeal to a different moderator → title back)** |
| Security | ✅ | Git secret scan of all 186 tracked files: no keys, tokens or DB URLs (`.env.local` ignored). Security headers are served. Secret key and secret env names absent from the client bundle. `supabase db advisors --type security`: no RLS gaps, and no anon-callable function besides the invite preview. The remaining warnings predate Phase 5 (see Known limitations). `/api/cron/daily` returns 404 without `CRON_SECRET`, and card routes return 404 when signed out |

**Phase 5 live checks:**
- The bucket is private, its size cap equals `proof_settings.max_bytes`, and it accepts only MP4/MOV/WebM. Budgets are within the Free plan.
- Signed-out users can't upload, nobody can upload without a reserved slot or into someone else's folder, and nobody can list another user's folder.
- Only friends can request proof, once per lift; the owner is notified.
- Upload validation: only the owner may reserve a slot, and type, size and length limits are enforced.
- An upload marks the lift "proof uploaded", never verified. The requester is notified. Stored files can't be overwritten, and the bucket rejects non-video types.
- Only the owner and moderators can watch, through a 2-minute grant. A friend can't sign a URL, and the public URL is refused.
- A file under review can't be deleted, even by its owner.
- Only moderators review, never their own lifts; the queue works.
- Verification shows on the verified-only board (no champion there) and notifies both people. A verified lift accepts no new proof.
- "Insufficient" and "rejected" remove the video. Others see "disputed", never "rejected", and never the reviewer's note. The upload limit is 3 a day.
- Declining changes nothing about the lift, can't be asked again, and notifies the requester.
- Proof requests are limited per day, and deleting a lift withdraws its open request.
- A deleted lift's video and abandoned uploads can be removed by their owner. The cleanup job is service-role only.

### Phase 4 verification tooling (earlier session, Oct 11)
- `scripts/verify-supabase.mjs`: added the 10 Phase 4 live checks. It adds a fourth test user, made a moderator through the secret key. Test gyms are placed at Point Nemo (-48.88, -123.39) so they can't appear on any real user's nearby board, and test gyms and models are deleted by id at the end.
- `tests/e2e/flow-e-gyms.spec.ts`: runs against hosted Supabase as well. The test gym uses a made-up city ("Testville") and Point Nemo coordinates.
- `scripts/cleanup-test-users.mjs`: also matches the `lr-verify-…-m` moderator, and deletes orphaned test gyms (`E2E Iron ……`, `LR verify …`) and machine models (`Iso Press ……`, `LR verify … Press`). It now runs cleanup even when no test users remain.

## Built

**Phase 1, foundation:** Next.js 16 + strict TS + Tailwind 4 design tokens (brief palette, Geist, tabular heavy numerals); hand-rolled shadcn-style primitives; Supabase SSR clients and `proxy.ts` session refresh and route guard; email signup/login, password reset, sign-out, Google sign-in behind a flag; protected routes; onboarding (username → first lift → invite); bottom tab bar on mobile and sidebar on desktop; landing page with a labeled example board; full schema with RLS on every table, including Phase 4–5 tables.

**Phase 2, core lifting:** 50-exercise catalog with 152 aliases; instant typo-tolerant search with recent and favorite exercises; Add Lift with remembered exercise, weight, reps and unit, per-exercise weight-convention hint, live e1RM preview, the >12-rep warning, date, visibility, group sharing and notes; `submit_lift` RPC (validation, dedupe, scoring, PRs, ranks before/after); result screen (PR celebration, rank moves, people passed, new titles); lift history; lift detail with sharing/notes edits and delete; Friends and Group leaderboards (all time / this month, pagination, sticky "your rank" card with next rival and gap text, champion banner).

**Phase 3, social:** friends (search, request, accept/decline/cancel, remove), blocks; private groups (create, edit, delete, roles, transfer ownership, remove members, leave); hashed, expiring, revocable, use-limited invite links that survive signup; group boards with automatic champions and record history; rivals on Home; activity feed with reactions; notifications (friend request/accepted, passed, first place, member joined) with unread badge, per-type settings, and read-time visibility checks; profiles (PRs, featured lifts, ranking highlights, activity, privacy levels); settings (units, default visibility, notifications, account deletion); server-side analytics events; PWA manifest, icons, offline banner that disables Submit.

## Incomplete or deferred within Phases 1–3

- **Avatar and group image upload.** Initials avatars only. Needs a Storage bucket and policies.
- **Email templates and SMTP.** Defaults work for development; custom SMTP is required before launch (SUPABASE_SETUP.md §4).
- **Gym step in onboarding.** Shown as a "coming soon" note (Phase 4).
- **Local dev seed (`seed.sql`).** Intentionally skipped for a hosted-only setup (PLAN.md).
- **Service worker.** None yet. The app installs from the manifest, and the offline banner is driven by `navigator.onLine`. No data is cached offline, by design.

## Known limitations

- `get_home` computes ranks per exercise × board in a loop. It's fine for MVP-size data; move to materialized per-board ranks once groups grow past a few hundred members or users log dozens of exercises.
- Exercise search runs client-side over the full catalog. Revisit past a few hundred exercises.
- The local E2E stand-in implements only what the app calls. If you add PostgREST features (embedded selects, `or=` filters), extend it or test against Supabase.
- Monthly boards use `public.app_timezone()` (America/Los_Angeles). Change it with a migration.
- Free Supabase projects pause after about a week of inactivity.
- Supabase security advisor warnings that predate Phase 5:
  - `app_timezone`, `compute_score` and `is_reserved_username` have no fixed `search_path`. They're immutable, not SECURITY DEFINER, so the risk is low; set it in a future migration.
  - Leaked-password protection is off. It's an Auth dashboard setting.
  - "Authenticated can execute SECURITY DEFINER" warnings are by design: the explicit RPC grant list.
- Proof video length is checked in the browser, and only the declared length is re-checked on the server; there's no server-side video processing. Supported playback depends on the reviewer's browser (iPhone HEVC `.mov` may not play in desktop Chrome); reviewers can choose "Not enough to tell".

## Required configuration

See `.env.example` and SUPABASE_SETUP.md: Supabase URL, publishable key, secret key (server only), site URL. Auth URL configuration. Confirm-email off for development and tests, on with SMTP for launch.

## Deployment status (Oct 15, 2026)

- **GitHub:** private repo `tristanpham03-jpg/liftrank`; `main` pushed. A secret scan of the full history before the push found nothing.
- **Vercel:** project `liftrank` (Hobby) at **https://liftrank-roan.vercel.app**. Production on Hobby is reachable by URL; Deployment Protection covers previews only. Env vars are set; `NEXT_PUBLIC_SITE_URL` was corrected to the real URL and the app redeployed.
- **Verified from outside, no sign-in:**
  - public pages load, and app pages redirect signed-out visitors to login;
  - `/api/cron/daily` and the card routes return 404 without auth;
  - security headers and HSTS are served;
  - no secrets are in the live JS;
  - the invite cookie is `Secure`, so the site URL is https.
- **Email:** custom SMTP through Gmail (app password) works.
- **Found and fixed (Oct 15):** `NEXT_PUBLIC_SUPABASE_URL` in Vercel was wrong, so the live site couldn't reach Supabase. Public pages hid it because they don't call Supabase, and the reset page shows the same message either way. The owner corrected it and redeployed; a reset email from the site then arrived.
- **Still open:** reset links land on `/?code=…` instead of `/auth/confirm`, meaning `https://liftrank-roan.vercel.app/**` isn't yet in Supabase → Authentication → URL Configuration → Redirect URLs, so Supabase falls back to the Site URL. Add it and retest.
- **Added:** server-side logging of auth failures (`logAuthError` in `src/app/(auth)/actions.ts`): reset-request errors always, and sign-up, sign-in or Google errors the app doesn't recognize. It logs step, status, code and message, never the email; the user-facing messages are unchanged. Look for these lines in Vercel → Logs.
- **Smoke test in progress:** `tptest` (second account) exists, with a pending gym "Equinox" and a proof video waiting for a friend to check it. Delete `tptest` from its Settings when done.
- **Pending (owner):**
  - turn on Confirm email;
  - Supabase URL Configuration (Site URL, plus redirect `https://liftrank-roan.vercel.app/**`), if not done;
  - make `tristanpham` a moderator;
  - run the cron once from Vercel;
  - smoke test with a second account.
- **Testing note:** `scripts/e2e-supabase.sh` signs up through the UI, so it needs Confirm email **off**. Switch it off briefly to run it, or use a separate test project.

## Friend verification and UI changes (Oct 15, 2026; owner's request during the smoke test)

- **Migration `…1200_friend_verification`** (dry-run, then applied):
  - **Who verifies:** any friend or groupmate who can see the lift (`_can_verify`: visibility and blocks apply, never the owner) can watch its proof video and confirm it with `verify_proof`. One confirmation → Verified. They must have opened the video first (`watch_first`).
  - **"Not enough to tell":** → Disputed, the lift still counts, the video is removed, and the owner may add a clearer one. The first decision settles it.
  - **No rejections:** nobody can mark a lift "Not accepted" any more. Moderators no longer review videos (`mod_review_proof`, `mod_proof_queue` and `appeal_proof` are no longer granted). They keep reports, gyms and machine models. The invalid-lift and appeal tables stay, unused, so history is kept.
  - **Notifications:** the owner hears who checked their lift; the person who asked for proof hears the outcome.
  - **Home:** `get_proofs_to_check` feeds a "Check a friend's lift" section that appears only when videos are waiting.
- **Lift page:**
  - New order: the lift card, then Share and the leaderboard link, then a titled "Proof video" section with "Verified by …" and the verify box (watch first, then "Looks legit: verify" or "Not enough to tell").
  - "Sharing and notes" became **"Who can see this lift"**, a separate panel where each option has a one-line description, an optional note with a hint, and "Save changes".
  - **Delete lift** is its own section at the bottom.
- **Navigation:** Friends is a tab in the desktop sidebar and in the phone bar (Home · Boards · + · Friends · Profile). It fits at 320 px (iPhone audit passes).
- **Tests:**
  - Live checks rewritten for the friend rules: 53/53.
  - Browser flows F and G now verify through a friend or groupmate: 9/9.
  - **E2E accounts:** created pre-confirmed with the secret key and signed in through the login page, so tests run with Confirm email on and send no emails. Set `E2E_UI_SIGNUP=1` (with Confirm email off) to exercise the signup form itself.
  - One earlier run, before that change, triggered about 9 confirmation emails to fake `@example.com` addresses. Expect a few harmless bounce notices in the Gmail inbox.

## Exercise illustrations: first five (Oct 15, 2026; awaiting the owner's review before expanding)

- **Migration `…1300_exercise_illustrations`** (applied): optional `exercises.illustration`, `primary_muscles` and `secondary_muscles`, filled for Barbell Bench Press, Lat Pulldown, Barbell Back Squat, Deadlift and Incline Smith Press. Catalog data only.
- **Art:** original SVGs generated by `scripts/exercise-art.py` (owned by the project; the owner's reference image was not used as an asset) into `public/exercises/<slug>.svg` (scene, ~2–3 KB) and `<slug>-thumb.svg` (square crop). Style: side view, silver figure, muted equipment, primary muscles in peach and secondary in lavender, transparent background. Muscles follow standard descriptions; highlights were checked against the anatomy (e.g. triceps toward the feet when pressing lying down, lats on the back).
- **UI:**
  - Thumbnails (lazy-loaded) in every exercise-picker row and on the picker button, with a dumbbell fallback.
  - On Add Lift, a collapsed "About this exercise" panel shows the large illustration (loaded only when opened) and the primary and secondary muscles.
  - Nothing added to Home, Profile or leaderboard rows.
- **To add more:** add a pose to `scripts/exercise-art.py` and run `python3 scripts/exercise-art.py`, then set the exercise's `illustration` and muscles in a new migration.
- **Tests:** typecheck, lint, unit 28/28, Playwright 9/9 against hosted Supabase.

## Launch checklist (private beta)

Done and verified:
- [x] Profile pictures with own-folder Storage writes, size and type caps, moderation removal, and deletion with the account
- [x] Reports (profile, lift, group) with categories, limits, and a moderation queue with content-removal actions
- [x] Rate limits: lifts (60/h), reports (10/day), proof requests (3/day), uploads (3/day), video views (20/day), picture changes (10/day), friend requests, invites
- [x] Privacy and access verified live: lift visibility, blocks, video grants, group-only titles, record history, reports
- [x] Account deletion removes the auth user, the profile, lifts, proof videos and pictures (Flow H)
- [x] iPhone layouts (WebKit, 320–430 px) for signup, onboarding, Add Lift, result, leaderboards, lift, profile, settings, notifications, friends, groups, home
- [x] Security headers (`nosniff`, `X-Frame-Options: DENY`, referrer policy, permissions policy)
- [x] Local git repository with secrets excluded; deploy guide (SUPABASE_SETUP.md §7); `vercel.json` daily cron

**For the owner** (needs your accounts; see SUPABASE_SETUP.md §7):
1. [x] Create a **private** GitHub repo and push.
2. [x] Import into Vercel and add the env vars (`NEXT_PUBLIC_SITE_URL` = https://liftrank-roan.vercel.app, `CRON_SECRET`). Production is reachable by URL on Hobby.
3. [~] Supabase Auth: custom **SMTP** done (Gmail). Still to do: **Confirm email on**, and confirm the Site URL and redirect URLs; optionally leaked-password protection.
4. [ ] Make yourself (and ideally a second person, for appeals) a moderator.
5. [ ] Smoke test on the deployed URL with a real email (SUPABASE_SETUP.md §7f).
6. [ ] Optional: a privacy note and terms page, and a support email, before inviting people outside your circle.

## Remaining issues and limitations (none block a private beta)

- **Verify the cron after the first deploy.** On Vercel, cron jobs only run in production; check **Cron Jobs** after deploying.
- **Free-tier limits.** Supabase Free pauses after about a week idle, and the Vercel Hobby plan is for non-commercial use. Upgrade both before monetizing.
- **No Content-Security-Policy.** It would need per-request nonces; the other headers are set.
- **Inline text-link tap targets.** Key links now have a 44 px hit area; a few small secondary text links remain (the iPhone audit lists them).
- **Database advisor warnings that predate this phase.** 3 immutable helpers without `search_path`, and "authenticated can execute" on the intended RPC list.
- **Offline DB suite not run on this Mac.** `npm run test:db` needs a local Postgres; live checks cover the same behavior against the real project.
- **Avatar format support.** HEIC photos work where the browser can decode them (Safari); elsewhere the iOS photo picker hands over JPEG.

## Ambient glass redesign (Oct 11, 2026)
- Neon lime removed. Midnight slate base, pearl as the only solid accent; lavender, peach, pink and ice only as low-opacity ambient light.
- Shared system: `AmbientBackground`, `GlassCard`/`GlassPanel` (src/components/ui/glass.tsx), `glass`, `glass-flat`, `pearl`, `pearl-text` utilities in globals.css.
- Frosted 4-tab navigation (Home, Leaderboards, Add Lift, Profile); Groups via Leaderboards, notifications via the bell.
- Home: three sections (Your rankings, Next target, Recent activity); full feed at /activity.
- Restyled: landing, sign-in/sign-up/password reset, onboarding, leaderboards, Add Lift + result, groups, invite page, profile (featured record card), notifications (New / Earlier), friends, history, settings.
- No database, auth, scoring or privacy changes. Rank-change arrows on boards were not added: the data has no previous-rank field, so it would need new data.
- Tests: unit 21, db 32, Playwright 5/5 (stand-in).

## UX refinement pass (Oct 11, 2026)
- Tab bar: measured at 320×568, 375×667 and 390×844 on 12 screens; every page's last content clears the floating bar by 30px or more. The overlap in earlier screenshots was a full-page-screenshot artifact.
- Groups: the group page leads with each board's current leader, then members and a one-tap "Invite friends" (7-day link). Invite limits, active links, member roles, edit, delete and leave moved to /groups/[id]/manage.
- PR sharing: /lifts/[id]/share-image renders a 1080×1920 card (owner only, read through RLS; anyone else gets 404, covered in flow D). "Share PR" is the primary action after a PR (Web Share with the image, or a download where files can't be shared). Also on your own lift pages.
- Profile: header (share + settings icons, friends count links to Friends), then Records (featured card + rows, "All lifts" link), Rankings, and 3 recent activities.
- Rival messages now name the smallest lift at your own rep count that outranks the person above, checked with the board's own score (ties go to whoever lifted first). Solo boards say "Just you so far" instead of "#1 of 1".
- Landing: three steps, quieter notes, and the example board plays one overtake when it scrolls into view (skipped with reduced motion).
- Tests: unit 21, db 32, Playwright 5/5.

## Phase 4: gyms and machines (Oct 11, 2026)
- Migration `20261011000700_gyms_and_machines.sql` (additive). **Applied to the hosted project and verified live on 2026-10-11** (see Status). Its one data change: open group champion records on machine exercises are closed (history kept), because machine exercises have no champion on the combined board.
- Gyms: user-submitted (name, address, city, region, country), usable by the submitter right away, hidden from search and boards until a moderator approves it with coordinates. Onboarding has a skippable gym step; Settings has the same picker. Self-reported only.
- Gym and nearby boards (5/10/25 mi from your primary gym's coordinates): opt-in only, Public lifts only, rows never show a gym, distance or coordinates. "Top X%" from 20 lifters, otherwise "#3 of 12". Gym boards have a record holder at 3+ lifters.
- Machines: seeded manufacturers only; models are user-submitted and moderated (shown on boards only once approved). Add Lift has an optional maker/model field for machine exercises, remembered per exercise. Boards show the machine on each row with a "machines differ" note and an exact-model filter. Champions on machine exercises only for an exact model.
- Moderation at /moderation for `profiles.is_moderator` (set manually in SQL). Coordinates are pasted by the moderator after checking the gym on OpenStreetMap; no automatic geocoding.
- Profiles show your gym (name and city) behind profile visibility; a pending gym only to you.
- Tests: unit 23, db 41, Playwright 6 (Flow E covers the whole gym and machine flow; it now runs against hosted Supabase too).

## Phase 5: proof videos and verification (Oct 11, 2026)
- Migration `20261011000800_verification.sql`. It's additive: no existing rows were changed. Before pushing, I dry-ran it against the live schema in a rolled-back transaction, then applied it with `supabase db push`.
- **Flow:** a friend taps "Request proof" on a lift (optional note), and the owner gets a notification. The owner can add a video from the lift page (progress bar, automatic retries, "Try again") or decline with an optional reply. A moderator then reviews it at `/moderation`, choosing Verify, Not enough to tell, or Reject; the decision buttons unlock only after the video is loaded. The owner and requester are notified. Uploading alone never verifies anything.
- **Badges:**
  - The lift page shows Unverified / Proof uploaded / Disputed / Verified.
  - Board rows show an icon for the last three only.
  - "Rejected" appears as "Disputed" to everyone except the owner, who also sees the reviewer's note.
  - Declining never changes the badge.
- **Verified only:** a single chip on Leaderboards (`verified=1`) that filters any board to moderator-verified lifts. Those boards have no champion.
- **Storage and cost (Supabase Free: 1 GB storage, 50 MB per file, 5 GB egress a month):**
  - Private bucket `lift-proofs`, MP4/MOV/WebM only.
  - Every limit lives in the one-row `public.proof_settings` table, editable in the SQL editor: 25 MB and 30 s per video, a 750 MB storage budget (uploads pause beyond it), a 3 GB monthly playback budget, 3 uploads a day, 20 views a day (moderators 300), and 3 proof requests a day. The bucket's size cap follows `max_bytes` automatically.
  - Video length is checked in the browser, and the declared length is checked again on the server.
- **Access control:**
  - Uploads go straight from the browser to Storage. A policy allows only the exact path of a slot reserved by `begin_proof_upload` within the last hour. Files are never overwritten.
  - Playback goes through `request_proof_view`: owner or moderator only, rate-limited, opening a 2-minute grant. Storage signs a 10-minute URL only while that grant is live. Friends never download videos.
  - A file in use can't be deleted.
  - User flows never use the secret key.
- **Cleanup:**
  - Rejected and insufficient videos, deleted lifts' videos, superseded uploads, and a deleting account's files are removed immediately through the Storage API (SQL can't delete files).
  - The daily `/api/cron/daily` (Vercel Cron, guarded by `CRON_SECRET`) and `npm run cleanup:proofs` sweep anything left behind, using `proof_orphans()` (service role only).
- **Not done:** reports, and playback for the requester (both intentionally left out of this version).

## Proof refinements + Phase 6: achievements, champions, cards (Oct 11–12, 2026)

**Migrations** (applied after rolled-back dry runs against the live schema):
- `…0900_proof_refinements`:
  - The person who asked for proof may watch the video (same 2-minute grant and limits).
  - Two outcomes now differ:
    - **insufficient evidence** → "Disputed"; the lift still competes;
    - **rejected (confirmed invalid)** → `lifts.invalidated_at` is set, and the lift is shown as "Not accepted".
  - A confirmed-invalid lift leaves every board, champion title, PR and feed item, and "passed" comparisons. It stays in its owner's history.
  - One appeal per lift, with a note and a new video. The appeal is hidden from, and refused to, the moderator who rejected it. Overturning it restores the lift and its titles.
- `…1000_achievements_and_champions`:
  - **Achievements:** awarded once each, server-side: First Lift, First PR, Top Three, Group Champion, Gym Champion, Rival Overtaken, Verified Lifter, Five Records, and Monthly Champion. Each sends a notification, except First Lift.
  - **Gym record holders:** kept in `record_history` with history. The dethroned holder is notified.
  - **Monthly champions:** `close_monthly_records()` freezes a month once its 3-day late window closes (needs ≥3 lifters) and notifies the winner.
  - **New read functions:** `get_record_history`, `get_champion_card`, and `get_profile` with titles and achievements.
  - **Backfill:** existing data was backfilled without notifications. Your account got First Lift.

**App:**
- **Lift page:** the "Not accepted" badge and explainer. An Appeal button and form appear when eligible, with the appeal status, then the uploader for the new video.
- **Moderation:** the queue shows the appeal note. The challenger gets "Watch video" (the existing tap-to-load player).
- **Result screen:** new gym records and new achievements, as quiet chips; First Lift is skipped because it's already celebrated.
- **Profile:** "Titles" (only when held; group titles only to fellow members; a share icon on your own) and an "Achievements" chip row (earned only, no locked badges, no XP or levels).
- **Leaderboards:** a "Record history" text link under group and gym boards, a share icon in the champion banner when it's you, and one share icon in the "your rank" card. No verification controls on boards.
- **Record history page:** `/leaderboards/records` shows the current holder, past holders, and monthly champions. A lift's numbers appear only while the viewer can still see that lift; reigns of confirmed-invalid lifts are hidden.
- **Cards** (shared shell in `src/lib/cards.tsx`, the existing ambient-glass look, rendered only on tap, never cached):
  - PR card (`/lifts/[id]/share-image`): adds the public profile link (`<site>/u/<username>`), a "Verified" pill, and the title the lift holds.
  - Champion card (`/cards/champion?board=`): only for the current holder.
  - Leaderboard card (`/cards/leaderboard?…same params as /leaderboards`): your view of the top 5 plus you. Other people's non-public lifts are drawn anonymously ("Lifter —").
  - `ShareImageButton` replaces the old preloading PR button. If Safari needs a fresh tap after the image renders, the button says "Tap again to share".
- **Cron:** `/api/cron/daily` (`vercel.json`) runs `close_monthly_records`, then the proof-video sweep. It replaced `/api/cron/proof-cleanup`. Running it against production already marked July–September 2026 closed (no champions; nothing was logged then).

**New live checks:**
- requester can watch, a non-requester can't;
- insufficient lifts still compete, invalid lifts leave boards and PRs but stay in history;
- the full appeal cycle, including "different moderator" and "once only";
- achievements earned once and announced, with no client writes;
- group titles hidden from non-members, champion card holder-only;
- record history members-only;
- gym record taken by a new lift, with the result payload and the dethroned holder notified;
- monthly close is service-role only and idempotent.

**Notes:**
- Cards show the host from `NEXT_PUBLIC_SITE_URL`. Set it to the production domain before launch, otherwise cards say `localhost`.
- Leaderboard card privacy rule: anything not public is anonymized, even when the viewer can see it, because an image can travel further than the lift's audience.

## Phase 7: launch readiness (Oct 13, 2026)
- **Migration `…1100_avatars_reports`** (dry-run first, additive):
  - Public-read `avatars` bucket: own-folder writes, images only, 512 KB cap, at most 3 files per person.
  - `set_avatar` checks the file is yours and limits changes (10/day); `avatar_orphans` feeds the daily sweep.
  - `submit_report` checks the target is visible to you, allows one open report per target and 10 a day. Direct inserts are revoked.
  - Moderation: `mod_reports` and `mod_resolve_reports` (remove picture, clear name and bio, clear lift note, clear group description, or dismiss).
  - A trigger caps lift submissions at 60 per hour.
- **App:**
  - Profile picture in Settings: cropped to 256 px WebP in the browser, which also strips location and camera metadata.
  - `Avatar` shows pictures everywhere names appear.
  - Quiet "Report" links on others' profiles and lifts, and on groups for non-owners.
  - A "Reports" section in `/moderation`.
  - Account deletion also removes pictures; the daily cron also sweeps orphaned pictures.
- **iPhone audit** (`tests/e2e/ios-audit.spec.ts`, WebKit) fixes:
  - landing header overflow at 320 px (the button says "Join" below 360 px);
  - 44 px hit areas for small inline links (`.tap` utility);
  - the Settings picture row on narrow screens;
  - the rank card's padding when there's no share icon.
- **Security headers** in `next.config.ts`. Test port moved to 3210.
- **Test-data incident:** a live-check run filed a test report against the owner's real public lift. Found in the leftover check and deleted, along with 21 other test reports. The live check now reports only its own test users' lifts and deletes its reports, and the cleanup script removes test reports.
- **Git:** initialized on `main`; `.gitignore` covers `.env*` (except `.env.example`), builds, test output, logs and `supabase/.temp`.
- **README:** added the live link, beta status and a feature summary at the top, ahead of making the repository public.
- **Repo cleanup:** removed the agent instruction files and the original build brief from the repository; they are now ignored by git.
